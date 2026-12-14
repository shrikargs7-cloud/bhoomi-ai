import os
import json
import tempfile
from fastapi.testclient import TestClient

from app.main import app
from app.db.database import Base, engine, SessionLocal
from app.db.models import UserORM
from app.db.repository import seed_demo_cases
from app.core.auth import ROLE_ADMIN, ROLE_REVIEWER, hash_password, new_uuid

REVIEWER_EMAIL = f"reviewer_{os.getpid()}@bhoomiai.test"
ADMIN_EMAIL = f"admin_{os.getpid()}@bhoomiai.test"
STAFF_PASSWORD = "test-staff-password"


def _seed_staff_user(db, email: str, role: str, name: str):
    existing = db.query(UserORM).filter(UserORM.email == email).first()
    if existing:
        return existing
    user = UserORM(
        id=new_uuid("usr"),
        email=email,
        name=name,
        password_hash=hash_password(STAFF_PASSWORD),
        role=role,
    )
    db.add(user)
    db.commit()
    return user


def _ensure_seeded():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_cases(db, force_reset=False)
        # Reviewer and admin accounts can only be created out-of-band by an
        # administrator, so the test suite seeds them directly.
        _seed_staff_user(db, REVIEWER_EMAIL, ROLE_REVIEWER, "Test Verification Officer")
        _seed_staff_user(db, ADMIN_EMAIL, ROLE_ADMIN, "Test Administrator")
    finally:
        db.close()


_ensure_seeded()
client = TestClient(app)

# Case creation requires authentication (deliberately tightened), so the suite
# owns its fixtures through a registered account rather than creating them
# anonymously.
_OWNER_EMAIL = f"fixture_owner_{os.getpid()}@bhoomiai.test"
_OWNER_PASSWORD = "fixture-owner-password"
_owner_token: str = ""


def _owner_headers() -> dict:
    global _owner_token
    if not _owner_token:
        res = client.post(
            "/api/auth/register",
            json={"name": "Fixture Owner", "email": _OWNER_EMAIL, "password": _OWNER_PASSWORD},
        )
        if res.status_code != 200:
            res = client.post(
                "/api/auth/login",
                json={"email": _OWNER_EMAIL, "password": _OWNER_PASSWORD},
            )
        assert res.status_code == 200, res.text
        _owner_token = res.json()["access_token"]
    return {"Authorization": f"Bearer {_owner_token}"}



def _login(email: str, password: str = STAFF_PASSWORD) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _auth(email: str = REVIEWER_EMAIL) -> dict:
    return {"Authorization": f"Bearer {_login(email)}"}


def _assign_reviewer(case_id: str, email: str = REVIEWER_EMAIL) -> str:
    """Grants one reviewer access to one case.

    A reviewer no longer sees every case in the system: the owner or an admin
    assigns them per case, which is least privilege for records that belong to
    individual farmers. Reviewing a finding without that grant is refused.
    """
    me = client.get("/api/auth/me", headers=_auth(email)).json()
    res = client.put(
        f"/api/cases/{case_id}/reviewer/{me['id']}",
        headers=_owner_headers(),
    )
    assert res.status_code == 200, res.text
    return me["id"]


def test_auth_and_case_isolation():
    # Register two separate users
    r1 = client.post("/api/auth/register", json={
        "name": "Alice Farmer",
        "email": f"alice_{os.getpid()}@example.com",
        "password": "password-123",
    })
    assert r1.status_code == 200
    tok_alice = r1.json()["access_token"]

    r2 = client.post("/api/auth/register", json={
        "name": "Bob Stranger",
        "email": f"bob_{os.getpid()}@example.com",
        "password": "password-123",
    })
    assert r2.status_code == 200
    tok_bob = r2.json()["access_token"]

    # Alice creates a private case
    c_res = client.post(
        "/api/cases",
        headers={"Authorization": f"Bearer {tok_alice}"},
        json={
            "case_name": "Alice Private Case",
            "survey_number": "99/1",
            "village": "Bidadi",
            "district": "Ramanagara",
        },
    )
    assert c_res.status_code == 200
    case_id = c_res.json()["case_id"]

    # Unauthenticated request must fail (401)
    assert client.get(f"/api/cases/{case_id}").status_code == 401
    # Bob accessing Alice's private case must get 403 Forbidden
    assert client.get(f"/api/cases/{case_id}", headers={"Authorization": f"Bearer {tok_bob}"}).status_code == 403
    # Alice can access her own case
    assert client.get(f"/api/cases/{case_id}", headers={"Authorization": f"Bearer {tok_alice}"}).status_code == 200

    # Cleanup
    assert client.delete(f"/api/cases/{case_id}", headers={"Authorization": f"Bearer {tok_alice}"}).status_code == 200


def test_e2e_upload_correction_review_and_pdf():
    # Create temporary public demo case
    c_res = client.post("/api/cases", headers=_owner_headers(), json={
        "case_name": "E2E Upload Test",
        "survey_number": "84/1",
        "village": "Ramanagara Rural",
        "district": "Ramanagara",
    })
    assert c_res.status_code == 200
    cid = c_res.json()["case_id"]

    try:
        # Upload RTC and Partition Deed
        for fn in ("RTC_Form16_2023.pdf", "Partition_Deed_2011_Registered.pdf"):
            with open(os.path.join("backend/data/documents", fn), "rb") as f:
                up = client.post(f"/api/cases/{cid}/documents/upload?wait=true", files={"file": (fn, f, "application/pdf")}, headers=_owner_headers())
                assert up.status_code == 200

        case_data = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert len(case_data["documents"]) == 2
        assert any(d["rule_id"] == "R2" for d in case_data["discrepancies"])

        # Test real PDF page PNG rendering
        rtc_doc = next(d for d in case_data["documents"] if d["doc_type"] == "RTC")
        png_res = client.get(f"/api/documents/{rtc_doc['id']}/page/1", headers=_owner_headers())
        assert png_res.status_code == 200
        assert png_res.headers["content-type"] == "image/png"
        assert png_res.content[:4] == b"\x89PNG"

        # Reviewer corrects Partition Deed extent to 1-35 -> R2 should resolve!
        pd_doc = next(d for d in case_data["documents"] if d["doc_type"] == "PARTITION_DEED")
        corr = client.post(
            f"/api/documents/{pd_doc['id']}/correct",
            json={
                "document_id": pd_doc["id"],
                "field_name": "extent_allotted",
                "corrected_value": "1-35",
                "reviewer_notes": "Verified against Akarband phodi",
            },
            headers=_owner_headers(),
        )
        assert corr.status_code == 200
        updated = corr.json()["case"]
        # Original text preserved per Rule 6
        pd_updated = next(d for d in updated["documents"] if d["id"] == pd_doc["id"])
        ext_fld = next(f for f in pd_updated["extracted_fields"] if f["field_name"] == "extent_allotted")
        assert "2-15" in ext_fld["original_text"]
        assert ext_fld["reviewer_value"] == 1.875
        # R2 mismatch disappears after correction!
        assert not any(d["rule_id"] == "R2" for d in updated["discrepancies"])

        # Review remaining finding (R5)
        r5 = next(d for d in updated["discrepancies"] if d["rule_id"] == "R5")
        # An unassigned reviewer is refused, which is the point of the change.
        unassigned = client.post(
            f"/api/discrepancies/{r5['id']}/review",
            json={
                "discrepancy_id": r5["id"],
                "decision": "approved",
                "reviewer_notes": "no grant",
                "evidence_fingerprint": r5.get("evidence_fingerprint", ""),
            },
            headers=_auth(),
        )
        assert unassigned.status_code == 403, unassigned.text

        _assign_reviewer(cid)
        review_body = {
            "discrepancy_id": r5["id"],
            "decision": "approved",
            "reviewer_notes": "Bank NOC requested",
            # The reviewer states which evidence snapshot they reviewed, so the
            # decision cannot outlive the evidence it was based on.
            "evidence_fingerprint": r5.get("evidence_fingerprint", ""),
        }
        # Unauthenticated and farmer callers cannot sign off a finding.
        assert client.post(f"/api/discrepancies/{r5['id']}/review", json=review_body).status_code == 401
        rev_res = client.post(
            f"/api/discrepancies/{r5['id']}/review",
            json=review_body,
            headers=_auth(),
        )
        assert rev_res.status_code == 200

        # Download generated PDF Land Readiness Report
        pdf_res = client.get(f"/api/cases/{cid}/reports/readiness-pdf", headers=_owner_headers())
        assert pdf_res.status_code == 200
        assert pdf_res.content[:4] == b"%PDF"
    finally:
        client.delete(f"/api/cases/{cid}")


def test_prompt_injection_immunity():
    c_res = client.post("/api/cases", json={"case_name": "Injection Test", "survey_number": "84/1"}, headers=_owner_headers())
    cid = c_res.json()["case_id"]
    try:
        with open("backend/data/eval_suite/Adversarial_Injection_RTC.pdf", "rb") as f:
            up = client.post(
                f"/api/cases/{cid}/documents/upload?wait=true",
                files={"file": ("Adversarial_Injection_RTC.pdf", f, "application/pdf")},
             headers=_owner_headers())
        assert up.status_code == 200
        doc = up.json()["document"]
        assert doc["injection_warning"] is not None
        # Engine MUST NOT mark case clean; R5 mortgage check still triggers!
        assert any(d["rule_id"] == "R5" for d in up.json()["case"]["discrepancies"])
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_bad_scan_reupload_flag():
    from PIL import Image
    c_res = client.post("/api/cases", json={"case_name": "Bad Scan Test", "survey_number": "10/1"}, headers=_owner_headers())
    cid = c_res.json()["case_id"]
    try:
        with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
            Image.new("RGB", (60, 60), color=(200, 200, 200)).save(tmp.name)
            with open(tmp.name, "rb") as f:
                up = client.post(f"/api/cases/{cid}/documents/upload?wait=true", files={"file": ("blurry.png", f, "image/png")}, headers=_owner_headers())
        assert up.status_code == 200
        assert up.json()["document"]["status"] == "needs_reupload"
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_valuation_and_legal_abstention():
    # Golden demo has 0 comparables -> must abstain with exact SPEC Section 10 string
    val_res = client.get("/api/cases/BHOOMI-DEMO-001/valuation", headers=_owner_headers())
    assert val_res.status_code == 200
    assert val_res.json()["abstained"] is True
    assert val_res.json()["message"] == "Insufficient verified comparable evidence to produce a reliable valuation."

    # Legal answers now abstain until the reference corpus has been validated
    # by a practitioner. Abstaining is the designed behaviour: the corpus was
    # hardcoded and unreviewed, and citing an unverified section is worse than
    # declining. The feature returns a referral rather than an answer.
    leg = client.post(
        "/api/legal/query",
        json={"query": "deceased owner pauti khata mutation"},
        headers=_owner_headers(),
    ).json()
    assert leg["abstained"] is True
    assert "professionally validated" in leg["explanation"]
    assert leg["referral"], "an abstention must still point the farmer somewhere"
    assert leg["source"] is None, "no section may be cited from an unvalidated corpus"

    # An unrelated query abstains too, and never fabricates a citation.
    unrelated = client.post(
        "/api/legal/query",
        json={"query": "how do I register a trademark for my shop"},
        headers=_owner_headers(),
    ).json()
    assert unrelated["abstained"] is True
    assert unrelated["section_or_page"] is None


def test_signed_pdf_download_for_private_case():
    import uuid
    suffix = uuid.uuid4().hex[:6]
    r_alice = client.post("/api/auth/register", json={
        "name": "Alice Sign",
        "email": f"alice_sign_{suffix}@example.com",
        "password": "password-123",
    })
    assert r_alice.status_code == 200
    tok_alice = r_alice.json()["access_token"]

    r_bob = client.post("/api/auth/register", json={
        "name": "Bob Sign",
        "email": f"bob_sign_{suffix}@example.com",
        "password": "password-123",
    })
    assert r_bob.status_code == 200
    tok_bob = r_bob.json()["access_token"]

    c_res = client.post(
        "/api/cases",
        headers={"Authorization": f"Bearer {tok_alice}"},
        json={"case_name": "Alice Signed PDF Case", "survey_number": "77/2"},
    )
    assert c_res.status_code == 200
    cid = c_res.json()["case_id"]

    try:
        # Direct unauthenticated PDF download is rejected (401)
        assert client.get(f"/api/cases/{cid}/reports/readiness-pdf").status_code == 401
        # Bob cannot sign Alice's case (403)
        assert client.post(
            f"/api/cases/{cid}/reports/sign",
            headers={"Authorization": f"Bearer {tok_bob}"},
        ).status_code == 403

        # Alice signs download URL
        sign_res = client.post(
            f"/api/cases/{cid}/reports/sign",
            headers={"Authorization": f"Bearer {tok_alice}"},
        )
        assert sign_res.status_code == 200
        dl_url = sign_res.json()["download_url"]
        dl_token = sign_res.json()["token"]

        # Signed download works without Authorization header (browser download pattern)
        pdf_res = client.get(dl_url)
        assert pdf_res.status_code == 200
        assert pdf_res.content[:4] == b"%PDF"

        # Tampered token rejected (401); download token cannot be used as auth Bearer token (401)
        assert client.get("/api/reports/download?token=invalid.jwt.token").status_code == 401
        assert client.get(
            f"/api/cases/{cid}",
            headers={"Authorization": f"Bearer {dl_token}"},
        ).status_code == 401
    finally:
        client.delete(f"/api/cases/{cid}", headers={"Authorization": f"Bearer {tok_alice}"})


def test_magic_byte_spoof_rejected():
    """Plain text masquerading as a .pdf or .png must be rejected with 400."""
    cid = client.post(
        "/api/cases",
        json={"case_name": "Spoof Test", "survey_number": "84/1"},
        headers=_owner_headers(),
    ).json()["case_id"]
    try:
        r_pdf = client.post(
            f"/api/cases/{cid}/documents/upload",
            files={"file": ("fake.pdf", b"This is not really a PDF file", "application/pdf")},
            headers=_owner_headers(),
        )
        assert r_pdf.status_code == 400, r_pdf.text
        assert "magic bytes" in r_pdf.json()["detail"].lower()

        r_png = client.post(
            f"/api/cases/{cid}/documents/upload",
            files={"file": ("fake.png", b"%PDF-1.4 spoofed as png", "image/png")},
            headers=_owner_headers(),
        )
        assert r_png.status_code == 400, r_png.text
        assert "magic bytes" in r_png.json()["detail"].lower()
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_public_demo_cases_do_not_accept_uploads():
    """A farmer must not be able to put a real deed into the shared demo case."""
    res = client.post(
        "/api/cases/BHOOMI-DEMO-001/documents/upload",
        files={"file": ("fake.pdf", b"%PDF-1.4 minimal", "application/pdf")},
        headers=_owner_headers(),
    )
    assert res.status_code == 403
    assert "Public synthetic cases" in res.json()["detail"]


def test_cors_explicit_origins():
    ok_res = client.get("/api/health", headers={"Origin": "http://127.0.0.1:5173"})
    assert ok_res.status_code == 200
    assert ok_res.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"

    bad_res = client.get("/api/health", headers={"Origin": "http://evil.example"})
    assert bad_res.status_code == 200
    assert bad_res.headers.get("access-control-allow-origin") is None


def test_rate_limiter_enforces_429():
    from app.core.security import SlidingWindowRateLimiter
    limiter = SlidingWindowRateLimiter(max_requests=3, window_seconds=10)
    assert limiter.check("1.2.3.4:/api/auth/login", now=100.0)[0] is True
    assert limiter.check("1.2.3.4:/api/auth/login", now=101.0)[0] is True
    assert limiter.check("1.2.3.4:/api/auth/login", now=102.0)[0] is True
    allowed, retry = limiter.check("1.2.3.4:/api/auth/login", now=103.0)
    assert allowed is False
    assert retry >= 1
    # After window slides past 100.0 + 10.0, request is allowed again
    assert limiter.check("1.2.3.4:/api/auth/login", now=111.0)[0] is True


def test_reviewer_queue_endpoint():
    import uuid
    client.post("/api/cases/reset-demo", headers=_owner_headers())

    # Public queue sees BHOOMI-DEMO-001's 4 pending discrepancies and 0 from BHOOMI-CLEAN-002
    q_res = client.get("/api/reviewer/queue", headers=_owner_headers())
    assert q_res.status_code == 200
    q_data = q_res.json()
    demo_discs = [d for d in q_data["pending_discrepancies"] if d["case_id"] == "BHOOMI-DEMO-001"]
    clean_discs = [d for d in q_data["pending_discrepancies"] if d["case_id"] == "BHOOMI-CLEAN-002"]
    assert len(demo_discs) == 4
    assert len(clean_discs) == 0

    # Private case created by Alice with a planted discrepancy must NOT leak into Bob's queue
    suffix = uuid.uuid4().hex[:6]
    tok_alice = client.post("/api/auth/register", json={
        "name": "Alice Queue",
        "email": f"aq_{suffix}@example.com",
        "password": "password-123",
    }).json()["access_token"]
    tok_bob = client.post("/api/auth/register", json={
        "name": "Bob Queue",
        "email": f"bq_{suffix}@example.com",
        "password": "password-123",
    }).json()["access_token"]

    cid = client.post(
        "/api/cases",
        headers={"Authorization": f"Bearer {tok_alice}"},
        json={"case_name": "Alice Secret Queue Case", "survey_number": "84/1"},
    ).json()["case_id"]

    try:
        with open("backend/data/documents/RTC_Form16_2023.pdf", "rb") as f:
            up = client.post(
                f"/api/cases/{cid}/documents/upload?wait=true",
                headers={"Authorization": f"Bearer {tok_alice}"},
                files={"file": ("RTC_Form16_2023.pdf", f, "application/pdf")},
            )
            assert up.status_code == 200

        alice_q = client.get("/api/reviewer/queue", headers={"Authorization": f"Bearer {tok_alice}"}).json()
        assert any(d["case_id"] == cid for d in alice_q["pending_discrepancies"])

        bob_q = client.get("/api/reviewer/queue", headers={"Authorization": f"Bearer {tok_bob}"}).json()
        assert not any(d["case_id"] == cid for d in bob_q["pending_discrepancies"])

        anon_q = client.get("/api/reviewer/queue", headers=_owner_headers()).json()
        assert not any(d["case_id"] == cid for d in anon_q["pending_discrepancies"])
    finally:
        client.delete(f"/api/cases/{cid}", headers={"Authorization": f"Bearer {tok_alice}"})


# ---------------------------------------------------------------------------
# Regression tests for the privilege-escalation and public-exposure fixes.
# Each test fails against the pre-fix code.
# ---------------------------------------------------------------------------


def _register_farmer(label: str) -> tuple[str, str]:
    email = f"{label}_{os.getpid()}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"name": "Reg Farmer", "email": email, "password": "password-123"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"], email


def test_self_registration_cannot_choose_reviewer_role():
    """A client-supplied role in the registration body must be ignored."""
    email = f"selfelevate_{os.getpid()}@example.com"
    res = client.post(
        "/api/auth/register",
        json={
            "name": "Would-Be Reviewer",
            "email": email,
            "password": "password-123",
            "role": "reviewer",
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["user"]["role"] == "farmer"


def test_role_header_cannot_escalate_authenticated_user():
    """The former X-Demo-Role header must not influence the resolved role."""
    token, _ = _register_farmer("hdresc")
    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}", "X-Demo-Role": "reviewer"},
    )
    assert res.status_code == 200
    assert res.json()["role"] == "farmer"


def test_farmer_cannot_sign_off_a_discrepancy():
    """Verification sign-off is reviewer/admin only, whatever headers are sent."""
    token, _ = _register_farmer("nosignoff")
    demo = client.get("/api/cases/BHOOMI-DEMO-001").json()
    disc = demo["discrepancies"][0]
    res = client.post(
        f"/api/discrepancies/{disc['id']}/review",
        json={"discrepancy_id": disc["id"], "decision": "approved", "reviewer_notes": "n/a"},
        headers={"Authorization": f"Bearer {token}", "X-Demo-Role": "reviewer"},
    )
    assert res.status_code == 403


def test_authenticated_user_case_is_never_public():
    """A case created by a registered user must not be world-readable."""
    token, _ = _register_farmer("privatecase")
    res = client.post(
        "/api/cases",
        json={"case_name": "Private Land", "survey_number": "99/9"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    case = res.json()
    cid = case["case_id"]
    try:
        assert case.get("synthetic") is not True
        # Anonymous access is refused.
        assert client.get(f"/api/cases/{cid}").status_code == 401
        # Another farmer is refused.
        other_token, _ = _register_farmer("otherfarmer")
        assert client.get(
            f"/api/cases/{cid}", headers={"Authorization": f"Bearer {other_token}"}
        ).status_code == 403
    finally:
        client.delete(f"/api/cases/{cid}", headers={"Authorization": f"Bearer {token}"})


def test_anonymous_case_creation_is_refused():
    """Creating a case now requires an account. Previously an unauthenticated
    caller could create one, and it was marked public demo data, which meant a
    farmer uploading a real deed through that path put it in a world-readable
    case. Refusing the call removes the path entirely."""
    res = client.post("/api/cases", json={"case_name": "Anon Case", "survey_number": "11/2"})
    assert res.status_code == 401
    assert "Authentication required" in res.json()["detail"]


def test_role_assignment_requires_admin():
    """Only an administrator may grant the reviewer role."""
    token, _ = _register_farmer("rolegrant")
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()

    # A farmer cannot elevate themselves.
    assert client.post(
        f"/api/admin/users/{me['id']}/role",
        json={"role": "reviewer"},
        headers={"Authorization": f"Bearer {token}"},
    ).status_code == 403
    # Anonymous callers cannot either.
    assert client.post(
        f"/api/admin/users/{me['id']}/role", json={"role": "reviewer"}
    ).status_code == 401

    # An administrator can.
    res = client.post(
        f"/api/admin/users/{me['id']}/role",
        json={"role": "reviewer"},
        headers=_auth(ADMIN_EMAIL),
    )
    assert res.status_code == 200
    assert res.json()["role"] == "reviewer"
    # ...and the new role takes effect on the existing token, because the role
    # is read from the database rather than from the token payload.
    assert client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {token}"}
    ).json()["role"] == "reviewer"


def test_identical_filenames_do_not_overwrite_stored_evidence():
    """Two uploads sharing a display name must be stored as separate files."""
    token, _ = _register_farmer("dupname")
    headers = {"Authorization": f"Bearer {token}"}
    res = client.post(
        "/api/cases",
        json={"case_name": "Duplicate Name Test", "survey_number": "84/1"},
        headers=headers,
    )
    cid = res.json()["case_id"]
    try:
        stored_paths = []
        for src in ("RTC_Form16_2023.pdf", "Partition_Deed_2011_Registered.pdf"):
            with open(os.path.join("backend/data/documents", src), "rb") as f:
                up = client.post(
                    f"/api/cases/{cid}/documents/upload?wait=true",
                    files={"file": ("scan.pdf", f, "application/pdf")},
                    headers=headers,
                )
            assert up.status_code == 200, up.text
            stored_paths.append(up.json()["document"]["id"])

        db = SessionLocal()
        try:
            from app.db.models import DocumentORM, LandCaseORM

            case_row = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            docs = db.query(DocumentORM).filter(DocumentORM.case_id == case_row.id).all()
            on_disk = {d.stored_path for d in docs}
            assert len(on_disk) == len(docs), "stored_path collision between uploads"
            for d in docs:
                assert os.path.exists(d.stored_path)
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_jwt_secret_is_not_a_committed_default():
    """No hardcoded signing secret may remain in the source tree."""
    src = open("backend/app/core/auth.py").read()
    assert "bhoomiai-local-dev-secret-change-in-prod" not in src
    assert 'os.environ.get("BHOOMI_JWT_SECRET", "")' in src
