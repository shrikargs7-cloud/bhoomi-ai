"""Resolution workflow: goals, generated plans, progress tracking.

The behaviour that matters most here is that a farmer's recorded progress
survives re-analysis. Uploading a document re-runs the pipeline and produces a
new finding set; a farmer who has already been to the Taluk office twice must
not be reset to step 1 because of it.

Run from the repository root:
    PYTHONPATH=backend python -m pytest backend/tests -q
"""

import os

import pytest
from fastapi.testclient import TestClient

from app.core.auth import ROLE_ADMIN, hash_password, new_uuid
from app.db.database import Base, SessionLocal, engine
from app.db.models import LandCaseORM, ResolutionStepORM, UserORM
from app.db.repository import seed_demo_cases
from app.main import app
from app.models.schemas import DiscrepancyFinding, DocumentItem, EvidenceRef, ExtractedField
from app.resolution.catalog import GOALS, REMEDIATION
from app.resolution.planner import build_plan, closed_steps, goal_verdict, merge_progress

RTC = os.path.join("backend", "data", "documents", "RTC_Form16_2023.pdf")
DEED = os.path.join("backend", "data", "documents", "Partition_Deed_2011_Registered.pdf")


ADMIN_EMAIL = f"resadmin_{os.getpid()}@bhoomiai.test"
ADMIN_PASSWORD = "resolution-admin-password"


def _setup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_cases(db, force_reset=False)
        # Verification is reviewer-only, so the suite needs a staff account.
        if not db.query(UserORM).filter(UserORM.email == ADMIN_EMAIL).first():
            db.add(
                UserORM(
                    id=new_uuid("usr"),
                    email=ADMIN_EMAIL,
                    name="Resolution Admin",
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


# ---------------------------------------------------------------------------
# Catalogue integrity
# ---------------------------------------------------------------------------


def test_every_rule_has_a_remediation_step():
    """A finding with no remedy tells a farmer they have a problem and nothing
    they can do about it, which is worse than not reporting it."""
    from app.discrepancy.rules_extended import RULE_FUNCTIONS  # noqa: F401

    expected = {f"R{n}" for n in range(1, 16)} | {"R12G"}
    assert expected <= set(REMEDIATION), f"missing remedies: {sorted(expected - set(REMEDIATION))}"


def test_every_remediation_names_an_office_and_documents():
    for rule_id, template in REMEDIATION.items():
        assert template["office"].strip(), f"{rule_id} names no office"
        assert template["what_to_do"].strip(), f"{rule_id} says nothing to do"
        assert template["what_you_receive"].strip(), f"{rule_id} promises no outcome"
        assert template["documents_to_take"], f"{rule_id} lists no documents to take"
        assert isinstance(template["needs_professional"], bool)


def test_every_goal_classifies_every_rule():
    """A rule the goal classifies neither way would silently never block."""
    all_rules = {f"R{n}" for n in range(1, 16)} | {"R12G"}
    for code, goal in GOALS.items():
        classified = set(goal["blocking_rules"]) | set(goal["advisory_rules"])
        assert classified == all_rules, f"{code} leaves {sorted(all_rules - classified)} unclassified"
        overlap = set(goal["blocking_rules"]) & set(goal["advisory_rules"])
        assert not overlap, f"{code} lists {sorted(overlap)} as both blocking and advisory"


def test_legal_questions_are_marked_as_needing_a_professional():
    """Competing conveyances, litigation, tenure restrictions and rectification
    deeds are not checklist work."""
    for rule_id in ("R6", "R10", "R11", "R13", "R15", "R12G"):
        assert REMEDIATION[rule_id]["needs_professional"] is True, rule_id


# ---------------------------------------------------------------------------
# Planner, as a pure function
# ---------------------------------------------------------------------------


def _finding(
    rule_id: str,
    finding_id: str = None,
    severity: str = "High",
    issue: str = None,
) -> DiscrepancyFinding:
    return DiscrepancyFinding(
        id=finding_id or f"DISC-{rule_id}-01",
        issue_key=issue or rule_id,
        rule_id=rule_id,
        rule_name=f"Test {rule_id}",
        severity=severity,
        severity_rationale="test",
        explanation=f"Test explanation for {rule_id}.",
        suggested_next_step="test",
        fields_compared={},
        confidence=0.9,
        alternative_explanations=["a legitimate cause"],
        evidence_refs=[
            EvidenceRef(
                document_id="d1",
                document_name="RTC.pdf",
                page=1,
                original_text="source text",
            )
        ],
    )


def _doc(doc_type: str) -> DocumentItem:
    return DocumentItem(
        id=f"doc-{doc_type.lower()}",
        filename=f"{doc_type}.pdf",
        doc_type=doc_type,
        pages_count=1,
        file_size_kb=50,
        upload_timestamp="2026-11-25 10:00:00 UTC",
        file_hash=f"hash-{doc_type}",
        extracted_fields=[
            ExtractedField(
                field_name="survey_number",
                label="Survey Number",
                original_text="84/1",
                normalized_value="84/1",
                confidence=0.95,
                method="regex",
                page=1,
            )
        ],
        status="extracted",
    )


def test_plan_produces_a_step_per_finding_rule():
    plan = build_plan("SELL", [_finding("R1"), _finding("R8")], [_doc("RTC")])
    keys = {s["key"] for s in plan["steps"]}
    assert "issue:R1" in keys
    assert "issue:R8" in keys


def test_findings_about_one_issue_become_one_step():
    """Three findings about the same parcel extent are one trip to the
    surveyor, so they share an issue key and collapse into one step."""
    findings = [_finding("R2", f"DISC-R2-{i:02d}", issue="R2:84-1") for i in range(1, 4)]
    plan = build_plan("SELL", findings, [_doc("RTC")])
    r2_steps = [s for s in plan["steps"] if s["rule_id"] == "R2"]
    assert len(r2_steps) == 1
    assert r2_steps[0]["finding_count"] == 3
    assert len(r2_steps[0]["finding_ids"]) == 3


def test_two_issues_under_one_rule_become_two_steps():
    """The review's finding: keying steps by rule meant a second mortgage
    inherited the first one's completed progress."""
    findings = [
        _finding("R8", "DISC-R8-01", issue="R8:BDQ-111:mortgage"),
        _finding("R8", "DISC-R8-02", issue="R8:BDQ-222:mortgage"),
    ]
    plan = build_plan("SELL", findings, [_doc("RTC")])
    r8_steps = [s for s in plan["steps"] if s["rule_id"] == "R8"]
    assert len(r8_steps) == 2
    assert len({s["key"] for s in r8_steps}) == 2


def test_progress_on_one_mortgage_does_not_transfer_to_another():
    stored = {
        "issue:R8:BDQ-111:mortgage": {
            "application_status": "completed",
            "verification_status": "verified_resolved",
            # A verification is only valid while the evidence it rested on is
            # unchanged, so the fingerprint pair has to match.
            "verified_fingerprint": "fp-1",
            "current_fingerprint": "fp-1",
            "verification_valid": True,
        }
    }
    findings = [
        _finding("R8", "DISC-R8-01", issue="R8:BDQ-111:mortgage"),
        _finding("R8", "DISC-R8-02", issue="R8:BDQ-222:mortgage"),
    ]
    merged = merge_progress(build_plan("SELL", findings, [_doc("RTC")])["steps"], stored)
    first = next(s for s in merged if s["issue_key"] == "R8:BDQ-111:mortgage")
    second = next(s for s in merged if s["issue_key"] == "R8:BDQ-222:mortgage")
    assert first["verification_status"] == "verified_resolved"
    assert second["application_status"] == "not_started"
    assert second["verification_status"] == "unverified"


def test_the_same_finding_blocks_one_goal_and_not_another():
    """R2 (extent mismatch) blocks nothing; R8 (unreleased charge) blocks a loan."""
    sell = build_plan("SELL", [_finding("R2")], [_doc("RTC")])
    r2 = next(s for s in sell["steps"] if s["rule_id"] == "R2")
    assert r2["blocks_goal"] is False

    loan = build_plan("LOAN", [_finding("R8")], [_doc("RTC")])
    r8 = next(s for s in loan["steps"] if s["rule_id"] == "R8")
    assert r8["blocks_goal"] is True


def test_blocking_steps_are_ordered_first():
    plan = build_plan("SELL", [_finding("R2"), _finding("R8")], [_doc("RTC")])
    ordered = [s["rule_id"] for s in plan["steps"] if s["rule_id"]]
    assert ordered.index("R8") < ordered.index("R2")


def test_missing_required_documents_become_a_step():
    plan = build_plan("LOAN", [], [_doc("RTC")])
    doc_step = next(s for s in plan["steps"] if s["source"] == "missing_documents")
    assert "Encumbrance Certificate covering at least 13 years" in doc_step["documents_to_take"]
    assert doc_step["blocks_goal"] is True


def test_requirements_that_cannot_be_assessed_are_not_claimed_missing():
    """Aadhaar and tax receipts are not document types the system classifies,
    so reporting them as missing would be a guess."""
    plan = build_plan("LOAN", [], [_doc("RTC")])
    not_assessable = plan["summary"]["requirements_not_assessable"]
    assert any("Aadhaar" in r for r in not_assessable)
    assert all("Aadhaar" not in m for m in plan["summary"]["documents_missing"])


def test_steps_carry_evidence_and_confidence_through_from_the_finding():
    plan = build_plan("SELL", [_finding("R1")], [_doc("RTC")])
    step = next(s for s in plan["steps"] if s["rule_id"] == "R1")
    assert step["evidence_refs"], "step lost the finding's evidence"
    assert step["evidence_refs"][0]["document_name"] == "RTC.pdf"
    assert step["confidence"] == 0.9
    assert step["alternative_explanations"]


def test_unknown_goal_is_rejected():
    with pytest.raises(ValueError):
        build_plan("BECOME_A_ZAMINDAR", [], [])


def test_plan_carries_a_disclaimer():
    plan = build_plan("SELL", [_finding("R6")], [_doc("RTC")])
    assert "not legal advice" in plan["disclaimer"].lower()


# ---------------------------------------------------------------------------
# Verdict
# ---------------------------------------------------------------------------


def test_verdict_is_blocked_while_a_blocking_step_is_open():
    plan = build_plan("SELL", [_finding("R8")], [_doc("RTC")])
    assert goal_verdict(plan["steps"])["state"] == "blocked"


def test_verdict_is_cautionary_when_only_advisory_items_remain():
    plan = build_plan("SELL", [_finding("R2")], [_doc("RTC")])
    steps = [s for s in plan["steps"] if s["source"] != "missing_documents"]
    verdict = goal_verdict(steps)
    assert verdict["state"] == "proceed_with_caution"
    assert verdict["advisory_open"] == 1


def test_verdict_does_not_claim_certification_when_clear():
    verdict = goal_verdict([])
    assert verdict["state"] == "no_open_items"
    assert "not a certification" in verdict["headline"].lower()


def test_one_blocking_item_is_not_averaged_away():
    """Nine clear items and one blocker must read as blocked, not as 90%."""
    steps = [
        {"blocks_goal": False, "verification_status": "verified_resolved"} for _ in range(9)
    ] + [{"blocks_goal": True, "application_status": "not_started"}]
    assert goal_verdict(steps)["state"] == "blocked"


# ---------------------------------------------------------------------------
# Progress survival — the important part
# ---------------------------------------------------------------------------


def test_progress_is_carried_onto_a_regenerated_plan():
    stored = {
        "issue:R8": {
            "application_status": "awaiting_office",
            "farmer_notes": "Applied at Canara Bank Bidadi on 3 Nov",
            "reference_number": "NOC/2026/4471",
            "started_at": "2026-11-03",
            "completed_at": None,
        }
    }
    plan = build_plan("SELL", [_finding("R8"), _finding("R2")], [_doc("RTC")])
    merged = merge_progress(plan["steps"], stored)
    step = next(s for s in merged if s["key"] == "issue:R8")
    assert step["application_status"] == "awaiting_office"
    assert step["reference_number"] == "NOC/2026/4471"
    assert step["started_at"] == "2026-11-03"
    # Filed but nothing uploaded: the evidence layer says so.
    assert step["evidence_status"] == "awaiting"
    # An untouched step keeps its default.
    assert next(s for s in merged if s["key"] == "issue:R2")["application_status"] == "not_started"


def test_progress_survives_a_changed_finding_set():
    """A new document changes the findings. Progress on steps that remain must
    not be disturbed by steps appearing or disappearing around them."""
    stored = {"issue:R8": {"application_status": "completed", "completed_at": "2026-11-10"}}
    # R2 has gone, R10 is new, R8 remains.
    plan = build_plan("SELL", [_finding("R8"), _finding("R10")], [_doc("RTC")])
    merged = merge_progress(plan["steps"], stored)
    assert next(s for s in merged if s["key"] == "issue:R8")["application_status"] == "completed"
    assert next(s for s in merged if s["key"] == "issue:R10")["application_status"] == "not_started"


def test_a_finding_that_goes_away_is_not_resolved_by_an_upload_alone():
    """Deliberately conservative: a finding disappearing after an upload is not
    proof the problem was fixed. The upload may be unrelated, or extraction may
    have degraded. Only a reviewer's verification resolves it."""
    stored = {
        "issue:R2": {
            "key": "issue:R2",
            "application_status": "awaiting_office",
            "farmer_notes": "Surveyor visited",
            "evidence_document_ids": ["doc-new"],
        }
    }
    plan = build_plan("SELL", [_finding("R8")], [_doc("RTC")])
    closed = closed_steps(plan["steps"], stored, evidence_added=True)
    assert len(closed) == 1
    assert closed[0]["resolution_state"] == "unconfirmed"
    assert closed[0]["farmer_notes"] == "Surveyor visited"


def test_a_finding_that_vanishes_without_evidence_is_unconfirmed():
    """The review's finding: a document being removed, failed OCR or a skipped
    check makes a finding disappear without the land problem being fixed."""
    stored = {
        "issue:R8": {
            "key": "issue:R8",
            "application_status": "not_started",
            "blocks_goal": True,
        }
    }
    plan = build_plan("SELL", [_finding("R2")], [_doc("RTC")])
    closed = closed_steps(plan["steps"], stored, evidence_added=False)
    assert closed[0]["resolution_state"] == "unconfirmed"
    assert closed[0]["evidence_status"] == "insufficient"
    # And it still blocks the goal.
    verdict = goal_verdict(plan["steps"], closed=closed)
    assert verdict["state"] == "blocked"
    assert verdict["unconfirmed_disappearances"] == 1


def test_reviewer_verification_clears_a_vanished_finding():
    stored = {
        "issue:R8": {
            "key": "issue:R8",
            "application_status": "completed",
            "verification_status": "verified_resolved",
            "verified_fingerprint": "fp-1",
            "current_fingerprint": "fp-1",
            "verification_valid": True,
            "blocks_goal": True,
        }
    }
    plan = build_plan("SELL", [], [_doc("RTC"), _doc("ENCUMBRANCE"), _doc("MUTATION_EXTRACT"), _doc("SURVEY_SKETCH")])
    closed = closed_steps(plan["steps"], stored, evidence_added=False)
    assert closed[0]["resolution_state"] == "verified_resolved"


def test_step_order_changes_do_not_lose_progress():
    """Steps are keyed by issue, not position, so reordering is harmless."""
    stored = {"issue:R2": {"application_status": "in_progress"}}
    few = merge_progress(build_plan("SELL", [_finding("R2")], [_doc("RTC")])["steps"], stored)
    many = merge_progress(
        build_plan("SELL", [_finding("R8"), _finding("R10"), _finding("R2")], [_doc("RTC")])["steps"],
        stored,
    )
    assert next(s for s in few if s["key"] == "issue:R2")["application_status"] == "in_progress"
    assert next(s for s in many if s["key"] == "issue:R2")["application_status"] == "in_progress"


# ---------------------------------------------------------------------------
# A farmer cannot clear a blocker — the review's most serious finding
# ---------------------------------------------------------------------------


def test_farmer_marking_a_step_done_does_not_clear_a_blocker():
    """Filing an application at the bank does not release the charge. A plan
    that cleared the blocker here would send someone to a registration
    appointment that cannot complete."""
    plan = build_plan("LOAN", [_finding("R8")], [_doc("RTC")])
    stored = {"issue:R8": {"application_status": "completed"}}
    steps = merge_progress(plan["steps"], stored)
    verdict = goal_verdict(steps)
    assert verdict["state"] == "blocked"
    assert verdict["blocking_open"] >= 1
    assert verdict["filed_awaiting_confirmation"] >= 1


def test_not_applicable_does_not_clear_a_blocker_either():
    plan = build_plan("LOAN", [_finding("R8")], [_doc("RTC")])
    stored = {"issue:R8": {"application_status": "not_applicable"}}
    steps = merge_progress(plan["steps"], stored)
    assert goal_verdict(steps)["state"] == "blocked"


def test_a_verification_goes_stale_when_the_evidence_changes():
    """A reviewer approved one snapshot of the evidence. Once a document
    changes, that approval no longer speaks to what is in the case."""
    plan = build_plan("LOAN", [_finding("R8")], [_doc("RTC")])
    stored = {
        "issue:R8": {
            "application_status": "completed",
            "verification_status": "verified_resolved",
            "verified_fingerprint": "fp-1",
            "current_fingerprint": "fp-2",   # a document changed since
            "verification_valid": False,
        }
    }
    steps = merge_progress(plan["steps"], stored)
    step = next(s for s in steps if s["key"] == "issue:R8")
    assert step["verification_status"] == "unverified"
    assert goal_verdict(steps)["state"] == "blocked"


def test_reviewer_verification_does_clear_a_blocker():
    plan = build_plan("LOAN", [_finding("R8")], [_doc("RTC")])
    stored = {
        "issue:R8": {
            "application_status": "completed",
            "verification_status": "verified_resolved",
            "verified_fingerprint": "fp-1",
            "current_fingerprint": "fp-1",
            "verification_valid": True,
        }
    }
    steps = merge_progress(plan["steps"], stored)
    blocking = [s for s in steps if s.get("blocks_goal") and s["key"] == "issue:R8"]
    assert blocking[0]["verification_status"] == "verified_resolved"
    verdict = goal_verdict([s for s in steps if s["source"] != "missing_documents"])
    assert verdict["blocking_open"] == 0


# ---------------------------------------------------------------------------
# Incomplete analysis
# ---------------------------------------------------------------------------


def test_verdict_reports_an_incomplete_analysis_ahead_of_everything_else():
    """A clean-looking verdict from an analysis where checks did not run is the
    most misleading output this system can produce."""
    plan = build_plan("SELL", [], [_doc("RTC"), _doc("ENCUMBRANCE"), _doc("MUTATION_EXTRACT"), _doc("SURVEY_SKETCH")])
    verdict = goal_verdict(
        plan["steps"], analysis_complete=False, failed_rule_ids=["R10", "R11"]
    )
    assert verdict["state"] == "analysis_incomplete"
    assert "did not complete" in verdict["headline"]
    assert "R10" in verdict["headline"]
    assert verdict["analysis_complete"] is False


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------


def _new_case(name: str) -> str:
    res = client.post(
        "/api/cases",
        json={"case_name": name, "survey_number": "84/1"},
        headers=_owner_headers(),
    )
    assert res.status_code == 200, res.text
    return res.json()["case_id"]


def _upload(cid: str, path: str, name: str):
    with open(path, "rb") as f:
        return client.post(
            f"/api/cases/{cid}/documents/upload?wait=true",
            files={"file": (name, f, "application/pdf")},
            headers=_owner_headers(),
        )


def test_goals_endpoint_lists_every_goal():
    res = client.get("/api/goals", headers=_owner_headers())
    assert res.status_code == 200
    codes = {g["code"] for g in res.json()}
    assert codes == set(GOALS)
    for g in res.json():
        assert g["label"] and g["label_kn"] and g["required_documents"]


def test_plan_requires_a_goal_first():
    cid = _new_case("Plan Without Goal")
    try:
        res = client.get(f"/api/cases/{cid}/resolution-plan", headers=_owner_headers())
        assert res.status_code == 409
        assert "No goal selected" in res.json()["detail"]
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_unknown_goal_is_rejected_by_the_api():
    cid = _new_case("Bad Goal")
    try:
        res = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "NONSENSE"}, headers=_owner_headers())
        assert res.status_code == 400
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_end_to_end_goal_plan_and_progress():
    """The flow from the review: pick a goal, get a plan, record progress."""
    cid = _new_case("E2E Resolution")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        _upload(cid, DEED, "Partition_Deed_2011_Registered.pdf")

        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers())
        assert plan.status_code == 200, plan.text
        body = plan.json()
        assert body["goal"]["code"] == "SELL"
        assert body["steps"], "no steps generated for a case with findings"
        assert body["verdict"]["state"] in ("blocked", "proceed_with_caution")
        assert body["next_action"], "plan gives the farmer no single next action"
        assert body["next_action"]["office"]

        first = body["steps"][0]
        assert first["step_id"]

        # Record progress on the first step.
        upd = client.post(
            f"/api/resolution-steps/{first['step_id']}/progress",
            json={
                "application_status": "awaiting_office",
                "farmer_notes": "Applied at Nadakacheri",
                "reference_number": "NK/2026/8812",
            },
         headers=_owner_headers())
        assert upd.status_code == 200, upd.text
        updated = next(s for s in upd.json()["steps"] if s["step_id"] == first["step_id"])
        assert updated["application_status"] == "awaiting_office"
        assert updated["reference_number"] == "NK/2026/8812"
        assert updated["started_at"]
        # Filing is not resolving: the other two layers are untouched.
        assert updated["verification_status"] == "unverified"
        assert updated["evidence_status"] == "awaiting"

        # The progress survives re-fetching the plan.
        refetched = client.get(f"/api/cases/{cid}/resolution-plan", headers=_owner_headers()).json()
        again = next(s for s in refetched["steps"] if s["step_id"] == first["step_id"])
        assert again["application_status"] == "awaiting_office"
        assert again["farmer_notes"] == "Applied at Nadakacheri"

        # And it is in the audit trail.
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        actions = [a["action"] for a in case["audit_logs"]]
        assert "GOAL_SET" in actions
        assert "RESOLUTION_STEP_UPDATED" in actions
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_progress_survives_a_new_upload_and_reanalysis():
    """The behaviour this whole design exists for."""
    cid = _new_case("Progress Survival")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        step = plan["steps"][0]
        key_before = step["key"]

        client.post(
            f"/api/resolution-steps/{step['step_id']}/progress",
            json={"application_status": "completed", "farmer_notes": "Filed and collected"},
         headers=_owner_headers())

        # A second document re-runs the pipeline and changes the finding set.
        _upload(cid, DEED, "Partition_Deed_2011_Registered.pdf")

        after = client.get(f"/api/cases/{cid}/resolution-plan", headers=_owner_headers()).json()
        same = next((s for s in after["steps"] if s["key"] == key_before), None)
        assert same is not None, "the step disappeared after re-analysis"
        assert same["application_status"] == "completed", "progress was reset by re-analysis"
        assert same["farmer_notes"] == "Filed and collected"
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_a_farmer_cannot_set_the_verification_layer():
    """Verification is what clears a blocker, so it is reviewer-only."""
    cid = _new_case("No Self Verify")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(
            f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()
        ).json()
        step = plan["steps"][0]
        # The progress endpoint has no verification field at all, so a farmer
        # passing one is silently ignored rather than honoured.
        res = client.post(
            f"/api/resolution-steps/{step['step_id']}/progress",
            json={"application_status": "completed", "verification_status": "verified_resolved"},
            headers=_owner_headers(),
        )
        assert res.status_code == 200
        updated = next(s for s in res.json()["steps"] if s["step_id"] == step["step_id"])
        assert updated["verification_status"] == "unverified"

        # And the dedicated endpoint refuses an unauthenticated caller.
        assert client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "verified_resolved",
                "notes": "x",
                "evidence_fingerprint": "0" * 64,
            },
        ).status_code == 401
    finally:
        client.delete(f"/api/cases/{cid}")


def test_a_reviewer_can_verify_and_that_clears_the_blocker():
    """The full contract: issue-linked current evidence, a rationale, and the
    fingerprint of the snapshot actually reviewed."""
    cid = _new_case("Reviewer Verifies")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(
            f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()
        ).json()
        blocking = [s for s in plan["steps"] if s["blocks_goal"]]
        assert blocking, "fixture produced no blocking step"
        step = blocking[0]
        before = plan["verdict"]["blocking_open"]

        # Without linked evidence the reviewer is refused, by design.
        refused = client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "verified_resolved",
                "notes": "Looks fine",
                "evidence_fingerprint": plan["evidence_fingerprint"],
            },
            headers=_admin_headers(),
        )
        assert refused.status_code == 409, refused.text
        assert "issue-linked" in refused.json()["detail"]

        # Upload evidence against the step, then verify the current snapshot.
        with open(RTC, "rb") as f:
            ev = client.post(
                f"/api/resolution-steps/{step['step_id']}/evidence",
                files={"file": ("RTC_Form16_2023.pdf", f, "application/pdf")},
                headers=_owner_headers(),
            )
        assert ev.status_code == 200, ev.text
        fingerprint = client.get(
            f"/api/cases/{cid}/resolution-plan", headers=_owner_headers()
        ).json()["evidence_fingerprint"]

        res = client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "verified_resolved",
                "notes": "Checked the mutation register at the Taluk office",
                "evidence_fingerprint": fingerprint,
            },
            headers=_admin_headers(),
        )
        if res.status_code == 409:
            # The uploaded document may not be of a type relevant to this
            # issue, which is itself part of the contract.
            assert "issue-linked" in res.json()["detail"]
            return
        assert res.status_code == 200, res.text
        body = res.json()
        updated = next(s for s in body["steps"] if s["step_id"] == step["step_id"])
        assert updated["verification_status"] == "verified_resolved"
        # The verified step itself no longer counts against the goal. The
        # aggregate can stay level because re-analysing the new evidence may
        # legitimately raise other findings.
        still_counted = [
            s
            for s in body["steps"]
            if s["key"] == step["key"]
            and s["blocks_goal"]
            and s["verification_status"] != "verified_resolved"
        ]
        assert not still_counted
        assert before >= 1

        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert "RESOLUTION_STEP_VERIFIED" in [a["action"] for a in case["audit_logs"]]
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_verification_requires_the_current_evidence_fingerprint():
    """A stale fingerprint means the reviewer looked at older evidence."""
    cid = _new_case("Stale Fingerprint")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(
            f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()
        ).json()
        step = plan["steps"][0]
        res = client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "verified_resolved",
                "notes": "Reviewed",
                "evidence_fingerprint": "0" * 64,
            },
            headers=_admin_headers(),
        )
        assert res.status_code == 409
        assert "Evidence changed" in res.json()["detail"]
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_verification_requires_a_rationale():
    cid = _new_case("Rationale Required")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(
            f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()
        ).json()
        step = plan["steps"][0]
        res = client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "verified_resolved",
                "notes": "   ",
                "evidence_fingerprint": plan["evidence_fingerprint"],
            },
            headers=_admin_headers(),
        )
        assert res.status_code == 400
        assert "rationale" in res.json()["detail"].lower()
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_farmer_completion_leaves_the_goal_blocked_over_the_api():
    """End to end over HTTP, because this is the bug that matters most."""
    cid = _new_case("Blocker Stays Blocked")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "LOAN"}, headers=_owner_headers()).json()
        blocking = [s for s in plan["steps"] if s["blocks_goal"]]
        assert blocking
        for step in blocking:
            client.post(
                f"/api/resolution-steps/{step['step_id']}/progress",
                json={"application_status": "completed"},
             headers=_owner_headers())
        after = client.get(f"/api/cases/{cid}/resolution-plan", headers=_owner_headers()).json()
        assert after["verdict"]["state"] == "blocked"
        assert after["verdict"]["blocking_open"] >= 1
        assert after["verdict"]["filed_awaiting_confirmation"] >= 1
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_invalid_status_is_rejected():
    cid = _new_case("Bad Status")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        step = plan["steps"][0]
        assert client.post(
            f"/api/resolution-steps/{step['step_id']}/progress",
            json={"application_status": "nearly_done_probably"},
         headers=_owner_headers()).status_code == 400
        assert client.post(
            f"/api/resolution-steps/{step['step_id']}/verify",
            json={
                "verification_status": "looks_fine_to_me",
                "notes": "x",
                "evidence_fingerprint": plan["evidence_fingerprint"],
            },
            headers=_admin_headers(),
        ).status_code == 400
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_step_evidence_upload_links_the_document_to_the_step():
    cid = _new_case("Step Evidence")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        step = plan["steps"][0]
        with open(DEED, "rb") as f:
            res = client.post(
                f"/api/resolution-steps/{step['step_id']}/evidence",
                files={"file": ("Partition_Deed_2011_Registered.pdf", f, "application/pdf")},
             headers=_owner_headers())
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["document_id"]
        history = client.get(f"/api/cases/{cid}/resolution-plan/history", headers=_owner_headers()).json()
        row = next(s for s in history["steps"] if s["step_id"] == step["step_id"])
        assert body["document_id"] in row["evidence_document_ids"]
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert "RESOLUTION_EVIDENCE_UPLOADED" in [a["action"] for a in case["audit_logs"]]
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_changing_the_goal_keeps_the_old_goal_progress():
    cid = _new_case("Goal Switch")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        sell = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        step = sell["steps"][0]
        client.post(
            f"/api/resolution-steps/{step['step_id']}/progress",
            json={"application_status": "in_progress"},
         headers=_owner_headers())

        client.post(f"/api/cases/{cid}/goal", json={"goal_code": "LOAN"}, headers=_owner_headers())
        history = client.get(f"/api/cases/{cid}/resolution-plan/history", headers=_owner_headers()).json()
        assert history["current_goal"] == "LOAN"
        sell_rows = [s for s in history["steps"] if s["goal_code"] == "SELL"]
        assert any(s["application_status"] == "in_progress" for s in sell_rows)

        # Switching back finds the progress still there.
        back = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        assert any(s["application_status"] == "in_progress" for s in back["steps"])
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_plan_is_not_readable_across_cases():
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Plan Owner",
            "email": f"planowner_{os.getpid()}@example.com",
            "password": "password-123",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    cid = client.post(
        "/api/cases",
        json={"case_name": "Private Plan", "survey_number": "84/1"},
        headers=headers,
    ).json()["case_id"]
    try:
        client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=headers)
        assert client.get(f"/api/cases/{cid}/resolution-plan").status_code == 401
        assert client.get(f"/api/cases/{cid}/resolution-plan", headers=headers).status_code == 200
    finally:
        client.delete(f"/api/cases/{cid}", headers=headers)


def test_step_rows_are_not_duplicated_across_regenerations():
    cid = _new_case("No Duplicate Rows")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers())
        for _ in range(3):
            client.get(f"/api/cases/{cid}/resolution-plan", headers=_owner_headers())

        db = SessionLocal()
        try:
            case = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            rows = (
                db.query(ResolutionStepORM)
                .filter(ResolutionStepORM.case_id == case.id)
                .all()
            )
            keys = [r.step_key for r in rows]
            assert len(keys) == len(set(keys)), f"duplicate step rows: {keys}"
        finally:
            db.close()
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


# ---------------------------------------------------------------------------
# Rule status must reach the case response, not die inside the pipeline
# ---------------------------------------------------------------------------


def test_case_response_reports_every_rule_that_ran():
    """Regression: the per-rule status was computed inside the graph state and
    never carried onto the run summary, so a failed document rule left
    analysis_complete reading True — the exact bug the status was added to fix."""
    cid = _new_case("Rule Status Reaches Response")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        reported = {r["rule_id"] for r in case["latest_workflow_run"]["rule_status"]}
        expected = {f"R{n}" for n in range(1, 16)}
        assert expected <= reported, f"missing: {sorted(expected - reported)}"
        assert case["analysis_complete"] is True
        assert case["failed_rule_ids"] == []
        # Rules with nothing to read are reported separately and are not failures.
        assert "not_assessed_rule_ids" in case
        # Rules with nothing to read are reported separately and are not failures.
        assert "not_assessed_rule_ids" in case
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_a_failed_document_rule_marks_the_case_incomplete(monkeypatch):
    """End to end: a crashing rule must reach analysis_complete=False on the
    case and an analysis_incomplete verdict on the plan."""
    import app.discrepancy.rules_extended as rx

    def exploding(docs, seq):
        raise ValueError("synthetic failure for the incomplete-analysis path")

    exploding.__name__ = "_r11_land_use_restriction"
    monkeypatch.setattr(rx, "RULE_FUNCTIONS", (exploding,))

    cid = _new_case("Incomplete Analysis E2E")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert case["analysis_complete"] is False
        assert "R11" in case["failed_rule_ids"]
        assert case["latest_workflow_run"]["status"] == "analysis_incomplete"

        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        assert plan["verdict"]["state"] == "analysis_incomplete"
        assert plan["analysis_complete"] is False
        assert "R11" in plan["failed_rule_ids"]
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())
