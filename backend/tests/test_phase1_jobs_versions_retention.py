"""Phase 1 production-foundation tests.

Covers the three items this phase added: background document processing with
progress reporting, document version history, and the retention sweep.

Run from the repository root:
    PYTHONPATH=backend python -m pytest backend/tests -q
"""

import os
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.auth import ROLE_ADMIN, hash_password, new_uuid
from app.core.retention import PURGE_PLACEHOLDER, run_retention_sweep
from app.db.database import Base, SessionLocal, engine
from app.db.models import DocumentORM, LandCaseORM, UserORM
from app.db.repository import current_documents, seed_demo_cases
from app.main import app

RTC = os.path.join("backend", "data", "documents", "RTC_Form16_2023.pdf")
DEED = os.path.join("backend", "data", "documents", "Partition_Deed_2011_Registered.pdf")

ADMIN_EMAIL = f"phase1admin_{os.getpid()}@bhoomiai.test"
ADMIN_PASSWORD = "phase1-admin-password"


def _setup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_cases(db, force_reset=False)
        if not db.query(UserORM).filter(UserORM.email == ADMIN_EMAIL).first():
            db.add(
                UserORM(
                    id=new_uuid("usr"),
                    email=ADMIN_EMAIL,
                    name="Phase 1 Admin",
                    password_hash=hash_password(ADMIN_PASSWORD),
                    role=ROLE_ADMIN,
                )
            )
            db.commit()
    finally:
        db.close()


_setup()
client = TestClient(app)

# Case creation requires authentication (deliberately tightened), so the suite
# owns its fixtures through a registered account rather than creating them
# anonymously. The owner's token is reused across the module.
_OWNER_EMAIL = f"fixture_owner_{os.getpid()}@bhoomiai.test"
_OWNER_PASSWORD = "fixture-owner-password"
_owner_token: str = ""


def _owner_headers() -> dict:
    """Registers the fixture owner once and returns its bearer header."""
    global _owner_token
    if not _owner_token:
        res = client.post(
            "/api/auth/register",
            json={
                "name": "Fixture Owner",
                "email": _OWNER_EMAIL,
                "password": _OWNER_PASSWORD,
            },
        )
        if res.status_code != 200:
            res = client.post(
                "/api/auth/login",
                json={"email": _OWNER_EMAIL, "password": _OWNER_PASSWORD},
            )
        assert res.status_code == 200, res.text
        _owner_token = res.json()["access_token"]
    return {"Authorization": f"Bearer {_owner_token}"}



def _admin_headers() -> dict:
    res = client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _new_case(name: str, survey: str = "84/1") -> str:
    res = client.post(
        "/api/cases",
        json={"case_name": name, "survey_number": survey},
        headers=_owner_headers(),
    )
    assert res.status_code == 200, res.text
    return res.json()["case_id"]


def _upload(cid: str, path: str, display_name: str, wait: bool = False):
    qs = "?wait=true" if wait else ""
    with open(path, "rb") as f:
        return client.post(
            f"/api/cases/{cid}/documents/upload{qs}",
            files={"file": (display_name, f, "application/pdf")},
            headers=_owner_headers(),
        )


# ---------------------------------------------------------------------------
# Background processing
# ---------------------------------------------------------------------------


def test_upload_returns_immediately_with_a_job():
    """The upload response must not wait for OCR."""
    cid = _new_case("Async Upload Test")
    try:
        res = _upload(cid, RTC, "RTC_Form16_2023.pdf")
        assert res.status_code == 202, res.text
        body = res.json()
        assert body["job_id"]
        assert body["poll_url"] == f"/api/jobs/{body['job_id']}"
        # No extracted document in the response: that is the point.
        assert "document" not in body
        assert body["progress_pct"] == 0
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_job_reaches_completion_and_reports_stages():
    cid = _new_case("Job Progress Test")
    try:
        job_id = _upload(cid, RTC, "RTC_Form16_2023.pdf").json()["job_id"]
        job = client.get(f"/api/jobs/{job_id}", headers=_owner_headers())
        assert job.status_code == 200, job.text
        body = job.json()
        assert body["status"] == "completed", body
        assert body["progress_pct"] == 100
        assert body["document_id"]
        assert body["stage_label"]
        assert body["error"] is None
        # The extracted document is now on the case.
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert any(d["id"] == body["document_id"] for d in case["documents"])
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_case_jobs_listing_reports_completion():
    cid = _new_case("Job Listing Test")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        _upload(cid, DEED, "Partition_Deed_2011_Registered.pdf")
        listing = client.get(f"/api/cases/{cid}/jobs", headers=_owner_headers()).json()
        assert len(listing["jobs"]) == 2
        assert listing["active_count"] == 0
        assert listing["all_complete"] is True
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_validation_errors_are_still_synchronous():
    """A malformed file must fail with 400 before any job is created."""
    cid = _new_case("Sync Validation Test")
    try:
        res = client.post(
            f"/api/cases/{cid}/documents/upload",
            files={"file": ("fake.pdf", b"not a pdf at all", "application/pdf")},
         headers=_owner_headers())
        assert res.status_code == 400
        assert "magic bytes" in res.json()["detail"].lower()
        assert client.get(f"/api/cases/{cid}/jobs", headers=_owner_headers()).json()["jobs"] == []
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_job_is_not_readable_across_cases():
    """A job id alone must not disclose another user's case."""
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Job Owner",
            "email": f"jobowner_{os.getpid()}@example.com",
            "password": "password-123",
        },
    )
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    cid = client.post(
        "/api/cases",
        json={"case_name": "Private Job Case", "survey_number": "84/1"},
        headers=headers,
    ).json()["case_id"]
    try:
        with open(RTC, "rb") as f:
            up = client.post(
                f"/api/cases/{cid}/documents/upload",
                files={"file": ("RTC_Form16_2023.pdf", f, "application/pdf")},
                headers=headers,
            )
        job_id = up.json()["job_id"]
        assert client.get(f"/api/jobs/{job_id}").status_code == 401
        assert client.get(f"/api/jobs/{job_id}", headers=headers).status_code == 200
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


# ---------------------------------------------------------------------------
# Version history
# ---------------------------------------------------------------------------


def test_reupload_supersedes_instead_of_deleting():
    """The earlier version must survive a re-upload under the same name."""
    cid = _new_case("Version History Test")
    try:
        first = _upload(cid, RTC, "RTC.pdf", wait=True).json()["document"]["id"]
        second = _upload(cid, DEED, "RTC.pdf", wait=True).json()["document"]["id"]
        assert first != second

        db = SessionLocal()
        try:
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            rows = {d.id: d for d in case.documents}
            assert first in rows, "earlier version was deleted"
            assert rows[first].is_current is False
            assert rows[first].superseded_by_id == second
            assert rows[first].superseded_at is not None
            assert rows[first].version == 1
            assert rows[second].is_current is True
            assert rows[second].version == 2
            # The superseded file is still on disk for the evidence trail.
            assert os.path.exists(rows[first].stored_path)
            # Analysis sees only the current version.
            assert [d.id for d in current_documents(case)] == [second]
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_supersession_is_recorded_in_the_audit_log():
    cid = _new_case("Version Audit Test")
    try:
        _upload(cid, RTC, "RTC.pdf", wait=True)
        _upload(cid, DEED, "RTC.pdf", wait=True)
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        actions = [a["action"] for a in case["audit_logs"]]
        assert "DOCUMENT_SUPERSEDED" in actions
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_superseded_version_does_not_double_count_findings():
    """Re-uploading must not produce findings against both versions."""
    cid = _new_case("No Double Finding Test")
    try:
        one = _upload(cid, RTC, "RTC_Form16_2023.pdf", wait=True).json()["case"]
        before = len(one["discrepancies"])
        two = _upload(cid, RTC, "RTC_Form16_2023.pdf", wait=True).json()["case"]
        assert len(two["documents"]) == 1, "superseded version leaked into analysis"
        assert len(two["discrepancies"]) == before
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


# ---------------------------------------------------------------------------
# Retention
# ---------------------------------------------------------------------------


def _age_case(cid: str, days: int) -> None:
    """Backdates a case's retention clock."""
    db = SessionLocal()
    try:
        case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
        old = datetime.now(timezone.utc) - timedelta(days=days)
        case.created_at = old
        case.last_activity_at = old
        # Audit rows and uploads also feed the clock.
        for d in case.documents:
            d.uploaded_at = old
        for log in case.audit_logs:
            log.created_at = old
        db.commit()
    finally:
        db.close()


def _register_and_create(label: str) -> tuple[str, dict]:
    reg = client.post(
        "/api/auth/register",
        json={"name": label, "email": f"{label}_{os.getpid()}@example.com", "password": "password-123"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    cid = client.post(
        "/api/cases",
        json={"case_name": f"{label} case", "survey_number": "84/1"},
        headers=headers,
    ).json()["case_id"]
    with open(RTC, "rb") as f:
        up = client.post(
            f"/api/cases/{cid}/documents/upload?wait=true",
            files={"file": ("RTC_Form16_2023.pdf", f, "application/pdf")},
            headers=headers,
        )
    assert up.status_code == 200, up.text
    return cid, headers


def test_dry_run_reports_without_changing_anything():
    cid, headers = _register_and_create("retdry")
    try:
        _age_case(cid, 200)
        db = SessionLocal()
        try:
            result = run_retention_sweep(db, dry_run=True, days=90, triggered_by="test")
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            doc = case.documents[0]
            assert any(c["case_id"] == cid for c in result["cases"])
            assert result["documents_purged"] >= 1
            # Nothing actually changed.
            assert doc.payload_purged_at is None
            assert os.path.exists(doc.stored_path)
            assert case.purged_at is None
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_sweep_purges_payload_and_keeps_the_record():
    cid, headers = _register_and_create("retexec")
    try:
        _age_case(cid, 120)
        db = SessionLocal()
        try:
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            path = case.documents[0].stored_path
            findings_before = len(case.discrepancies)
            assert os.path.exists(path)

            result = run_retention_sweep(db, dry_run=False, days=90, triggered_by="test")
            assert result["documents_purged"] >= 1
            assert result["files_deleted"] >= 1

            db.expire_all()
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            doc = case.documents[0]
            # Payload gone from disk and from the database.
            assert not os.path.exists(path)
            assert doc.raw_text == ""
            assert doc.payload_purged_at is not None
            assert doc.status == "purged"
            assert all(f.original_text == PURGE_PLACEHOLDER for f in doc.extracted_fields)
            # The document row survives as an audit record of what was held.
            assert doc.doc_type
            assert doc.file_hash
            # Findings are erased with the payload. They quote owner names and
            # extents, so keeping them past the retention window would retain
            # the personal data the sweep exists to remove. The trade-off is
            # deliberate: a report issued before the purge can no longer be
            # reconstructed from the system.
            assert case.discrepancies == []
            assert findings_before >= 0
            # The audit trail of the purge itself is kept, with details redacted.
            assert "RETENTION_PURGE" in [a.action for a in case.audit_logs]
            assert case.status == "retention_purged"
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_recent_cases_are_not_purged():
    cid, headers = _register_and_create("retrecent")
    try:
        db = SessionLocal()
        try:
            run_retention_sweep(db, dry_run=False, days=90, triggered_by="test")
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            assert case.documents[0].payload_purged_at is None
            assert os.path.exists(case.documents[0].stored_path)
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_retention_hold_blocks_the_purge():
    cid, headers = _register_and_create("rethold")
    try:
        _age_case(cid, 400)
        db = SessionLocal()
        try:
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            case.retention_hold = True
            db.commit()
            result = run_retention_sweep(db, dry_run=False, days=90, triggered_by="test")
            assert result["skipped_held"] >= 1
            db.expire_all()
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            assert case.documents[0].payload_purged_at is None
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_demo_cases_are_never_purged():
    db = SessionLocal()
    try:
        demo = db.query(LandCaseORM).filter(LandCaseORM.case_code == "BHOOMI-DEMO-001").first()
        old = datetime.now(timezone.utc) - timedelta(days=5000)
        demo.last_activity_at = old
        demo.created_at = old
        db.commit()
        run_retention_sweep(db, dry_run=False, days=90, triggered_by="test")
        db.expire_all()
        demo = db.query(LandCaseORM).filter(LandCaseORM.case_code == "BHOOMI-DEMO-001").first()
        assert demo.purged_at is None
        assert all(d.payload_purged_at is None for d in demo.documents)
    finally:
        db.close()


def test_retention_can_be_disabled():
    db = SessionLocal()
    try:
        result = run_retention_sweep(db, dry_run=False, days=0, triggered_by="test")
        assert result["enabled"] is False
        assert result["documents_purged"] == 0
    finally:
        db.close()


def test_retention_endpoints_require_admin():
    headers = _admin_headers()
    assert client.get("/api/admin/retention/policy").status_code == 401
    assert client.get("/api/admin/retention/preview").status_code == 401
    assert client.post("/api/admin/retention/run?confirm=true").status_code == 401

    policy = client.get("/api/admin/retention/policy", headers=headers)
    assert policy.status_code == 200
    assert policy.json()["retention_days"] == 90

    # Without confirm=true the endpoint previews instead of purging.
    res = client.post("/api/admin/retention/run", headers=headers)
    assert res.status_code == 200
    assert res.json()["executed"] is False
    assert "would_purge" in res.json()

    runs = client.get("/api/admin/retention/runs", headers=headers)
    assert runs.status_code == 200
    assert isinstance(runs.json(), list)


def test_farmer_cannot_trigger_retention():
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Not Admin",
            "email": f"notadmin_{os.getpid()}@example.com",
            "password": "password-123",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    assert client.post("/api/admin/retention/run?confirm=true", headers=headers).status_code == 403
    assert client.get("/api/admin/retention/preview", headers=headers).status_code == 403
