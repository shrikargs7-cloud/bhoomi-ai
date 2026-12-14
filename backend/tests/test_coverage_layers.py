"""Execution, evidence coverage, unresolved findings and verification are four
separate facts. None may be inferred from another."""
import os

import pytest

from app.core.coverage import EXPECTED_RULES, compute_assessment
from app.models.schemas import RuleExecution, WorkflowRunSummary
from app.resolution.planner import build_plan, goal_verdict
from test_resolution_workflow import (  # noqa: F401  (reuses the authenticated fixtures)
    DEED, RTC, _new_case, _owner_headers, _upload, client, _doc,
)


def _rows(status="passed", **overrides):
    rows = {r: status for r in EXPECTED_RULES}
    rows.update(overrides)
    return [{"rule_id": r, "status": s} for r, s in rows.items()]


def _summary(status, rows):
    return WorkflowRunSummary(id="RUN-x", status=status, started_at="", completed_at="", trace=[],
                              rule_status=[RuleExecution(**r) for r in rows])


# ---- helper-level --------------------------------------------------------

def test_empty_execution_result_is_not_a_success():
    a = compute_assessment("completed", [])
    assert a["execution"] == "failed" and not a["execution_succeeded"]
    assert a["coverage"] == "insufficient" and not a["coverage_sufficient"]
    assert not _summary("completed", []).analysis_complete


def test_failed_worker_rule_is_not_a_success():
    a = compute_assessment("analysis_incomplete", _rows(R4="failed"))
    assert a["execution"] == "failed" and a["failed_rule_ids"] == ["R4"]
    assert not a["coverage_sufficient"]


def test_completed_with_errors_is_not_a_success():
    """A worker that exhausted its retries must not read as a successful assessment."""
    a = compute_assessment("completed_with_errors", _rows())
    assert a["execution"] == "completed_with_errors" and not a["execution_succeeded"]
    assert a["coverage"] != "sufficient"
    assert not _summary("completed_with_errors", _rows()).analysis_complete


def test_missing_required_rule_output_is_a_failure():
    rows = [r for r in _rows() if r["rule_id"] != "R9"]
    a = compute_assessment("completed", rows)
    assert a["missing_rule_ids"] == ["R9"] and not a["execution_succeeded"]


def test_missing_evidence_is_coverage_not_execution():
    a = compute_assessment("completed", _rows(R1="not_assessable", R8="not_assessable"))
    assert a["execution_succeeded"] is True
    assert a["coverage"] == "partial" and not a["coverage_sufficient"]
    assert a["not_assessed_rule_ids"] == ["R1", "R8"]
    assert "could not be assessed" in a["summary"]


def test_nothing_assessable_is_insufficient():
    a = compute_assessment("completed", _rows("not_assessable"))
    assert a["execution_succeeded"] and a["coverage"] == "insufficient"


def test_full_success_is_sufficient_but_verification_is_separate():
    a = compute_assessment("completed", _rows(), findings=[])
    assert a["coverage_sufficient"] and a["verification"] == "not_applicable"
    class F: review_status = "pending"
    b = compute_assessment("completed", _rows(R1="findings_detected"), findings=[F()])
    assert b["coverage_sufficient"] and b["verification"] == "pending" and b["unresolved_findings"] == 1


def test_running_job_is_not_complete():
    a = compute_assessment("completed", _rows(), jobs_active=True)
    assert a["execution"] == "running" and not a["execution_succeeded"]


# ---- verdict -------------------------------------------------------------

def test_partial_coverage_never_reads_as_no_open_items():
    plan = build_plan("SELL", [], [_doc("RTC")])
    steps = [s for s in plan["steps"] if s["source"] != "missing_documents"]
    a = compute_assessment("completed", _rows(R1="not_assessable"))
    v = goal_verdict(steps, analysis_complete=True, assessment=a)
    assert v["state"] == "partial_coverage" and v["coverage_sufficient"] is False
    assert "R1" in v["headline"]
    full = goal_verdict(steps, analysis_complete=True, assessment=compute_assessment("completed", _rows()))
    assert full["state"] == "no_open_items"


# ---- end to end ----------------------------------------------------------

def test_case_api_reports_all_four_layers_with_partial_coverage():
    cid = _new_case("Coverage Layers")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        case = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        a = case["assessment"]
        assert case["analysis_complete"] is a["execution_succeeded"] is True
        assert case["coverage_sufficient"] is False        # an RTC alone cannot support every rule
        assert a["coverage"] in ("partial", "insufficient") and a["not_assessed_rule_ids"]
        assert case["not_assessed_rule_ids"] == a["not_assessed_rule_ids"]
        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        assert plan["coverage_sufficient"] is False and plan["assessment"]["coverage"] == a["coverage"]
        assert plan["verdict"]["state"] != "no_open_items"
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_pdf_report_states_each_layer_and_partial_coverage(tmp_path):
    from pypdf import PdfReader
    from app.db.repository import build_land_case_response
    from app.db.database import SessionLocal
    from app.db.models import LandCaseORM
    from app.reporting.pdf_generator import generate_land_readiness_pdf
    cid = _new_case("PDF Coverage")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        db = SessionLocal()
        try:
            orm = db.query(LandCaseORM).filter(LandCaseORM.case_code == cid).first()
            case = build_land_case_response(db, orm)
        finally:
            db.close()
        out = tmp_path / "r.pdf"
        generate_land_readiness_pdf(case, str(out))
        text = " ".join(p.extract_text() for p in PdfReader(str(out)).pages)
        assert "Workflow execution" in text and "Evidence coverage" in text
        assert "Professional verification" in text
        assert "Evidence coverage: partial" in text or "Evidence coverage: insufficient" in text
        assert "Not assessed (no evidence to read)" in text
        assert "No findings in the required checks" not in text
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())


def test_failed_reanalysis_keeps_known_blockers(monkeypatch):
    """A worker that exhausts its retries on re-analysis must not silently erase
    findings the previous run established."""
    import app.workflows.pipeline as pipeline
    cid = _new_case("Preserve Blockers")
    try:
        _upload(cid, RTC, "RTC_Form16_2023.pdf")
        _upload(cid, DEED, "Partition_Deed_2011_Registered.pdf")
        before = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        known = {d["issue_key"] for d in before["discrepancies"]}
        assert known, "fixture should produce findings"

        def boom(_docs):
            raise RuntimeError("worker unavailable")
        monkeypatch.setattr(pipeline, "run_discrepancy_engine_with_status", boom)

        # any new evidence triggers a fresh analysis; the engine worker fails
        client.post(f"/api/cases/{cid}/documents/upload?wait=true",
                    files={"file": ("RTC_again.pdf", open(RTC, "rb"), "application/pdf")},
                    headers=_owner_headers())
        after = client.get(f"/api/cases/{cid}", headers=_owner_headers()).json()
        assert after["analysis_complete"] is False
        assert after["assessment"]["execution"] in ("failed", "completed_with_errors")
        assert after["status"] == "analysis_incomplete"
        assert known <= {d["issue_key"] for d in after["discrepancies"]}, "known blockers were dropped"

        plan = client.post(f"/api/cases/{cid}/goal", json={"goal_code": "SELL"}, headers=_owner_headers()).json()
        assert plan["verdict"]["state"] == "analysis_incomplete"
        assert plan["verdict"]["blocking_open"] >= 1
    finally:
        client.delete(f"/api/cases/{cid}", headers=_owner_headers())
