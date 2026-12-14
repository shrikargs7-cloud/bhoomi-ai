"""Resolution workflow: goals, generated plans, progress, evidence and verification.

Three independent status layers, because collapsing them let a farmer clear a
blocking mortgage by tapping "Done":

* **application** — what the farmer has done. Theirs to set. Never clears a blocker.
* **evidence** — whether documents supporting the fix are in the case. Derived
  from re-analysis, not settable by hand.
* **verification** — whether a reviewer has confirmed it. Reviewers and admins only.

Only the latter two can clear a blocker.
"""

import json
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.evidence import evidence_snapshot, binding_for_document, binding_valid, resolution_document_relevant
from app.services.geo_overlap import load_case_layers
from app.core.auth import (
    VERIFICATION_ROLES,
    get_authorized_case,
    get_optional_user,
    new_uuid,
    require_reviewer,
)
from app.db.database import get_db
from app.db.models import DocumentORM, LandCaseORM, ResolutionStepORM, ProcessingJobORM
from app.db.repository import add_audit_log, build_land_case_response, orm_to_documents
from app.resolution.catalog import GOALS
from app.resolution.planner import (
    APPLICATION_STATUSES,
    OPEN_STATUSES,
    VERIFICATION_STATUSES,
    build_plan,
    closed_steps,
    goal_verdict,
    merge_progress,
)

router = APIRouter()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class GoalSelectionRequest(BaseModel):
    goal_code: str


class StepProgressRequest(BaseModel):
    """What the farmer has done. Deliberately cannot touch the other layers."""

    application_status: str
    farmer_notes: Optional[str] = None
    reference_number: Optional[str] = None


class StepVerificationRequest(BaseModel):
    """A reviewer's confirmation. This is what can clear a blocker."""

    verification_status: str
    evidence_fingerprint: str
    notes: Optional[str] = None


def _stored_progress(db: Session, case_orm: LandCaseORM, goal_code: str) -> Dict[str, dict]:
    rows = (
        db.query(ResolutionStepORM)
        .filter(
            ResolutionStepORM.case_id == case_orm.id,
            ResolutionStepORM.goal_code == goal_code,
        )
        .all()
    )
    fingerprint = evidence_snapshot(orm_to_documents(case_orm), load_case_layers(list(case_orm.geojson_layers)))
    return {
        r.step_key: {
            "step_id": r.id,
            "key": r.step_key,
            "issue_key": r.issue_key,
            "verified_fingerprint": r.verified_fingerprint,
            "current_fingerprint": fingerprint,
            "verification_valid": r.verified_fingerprint == fingerprint,
            "evidence_bindings": json.loads(r.evidence_bindings_json or "[]"),
            "application_status": r.application_status,
            "verification_status": r.verification_status,
            "verified_by": r.verified_by,
            "verification_notes": r.verification_notes,
            "evidence_document_ids": json.loads(r.evidence_document_ids_json or "[]"),
            "farmer_notes": r.farmer_notes,
            "reference_number": r.reference_number,
            "started_at": r.started_at.strftime("%Y-%m-%d") if r.started_at else None,
            "completed_at": r.completed_at.strftime("%Y-%m-%d") if r.completed_at else None,
            "title": r.step_key,
            "blocks_goal": True,  # unknown once the finding is gone; assume it mattered
        }
        for r in rows
    }


def _ensure_step_rows(
    db: Session, case_orm: LandCaseORM, goal_code: str, steps: List[dict]
) -> None:
    existing = {
        r.step_key: r
        for r in db.query(ResolutionStepORM)
        .filter(
            ResolutionStepORM.case_id == case_orm.id,
            ResolutionStepORM.goal_code == goal_code,
        )
        .all()
    }
    created = False
    for step in steps:
        row = existing.get(step["key"])
        if not row:
            row = ResolutionStepORM(
                id=new_uuid("step"),
                case_id=case_orm.id,
                goal_code=goal_code,
                step_key=step["key"],
                issue_key=step.get("issue_key", ""),
                application_status=step.get("application_status", "not_started"),
            )
            db.add(row)
            created = True
            db.flush()
        if step.get("issue_context"):
            row.issue_context_json = json.dumps(step["issue_context"])
        step["step_id"] = row.id
    if created:
        db.commit()


def _case_has_new_evidence(case_orm: LandCaseORM, since: Optional[datetime]) -> bool:
    """Whether any document was added to the case after ``since``.

    Used to decide whether a finding's disappearance is explained by new
    evidence or is an unexplained vanishing that must not count as resolved.
    """
    if since is None:
        return False
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    for d in case_orm.documents:
        uploaded = d.uploaded_at
        if uploaded and uploaded.tzinfo is None:
            uploaded = uploaded.replace(tzinfo=timezone.utc)
        if uploaded and uploaded > since:
            return True
    return False


def _compose_plan(db: Session, case_orm: LandCaseORM) -> dict:
    if not case_orm.goal_code:
        raise HTTPException(
            status_code=409,
            detail=(
                "No goal selected for this case. POST /api/cases/{case_id}/goal "
                "with one of: " + ", ".join(GOALS)
            ),
        )

    case_response = build_land_case_response(db, case_orm)
    plan = build_plan(
        case_orm.goal_code,
        case_response.discrepancies,
        orm_to_documents(case_orm),
    )

    stored = _stored_progress(db, case_orm, case_orm.goal_code)
    plan["steps"] = merge_progress(plan["steps"], stored)
    _ensure_step_rows(db, case_orm, case_orm.goal_code, plan["steps"])

    # A finding that vanished counts as resolved only if documents arrived to
    # explain it. Measured from the most recent step update, which is the best
    # available marker of when the plan last matched the document set.
    last_update = max(
        (
            r.updated_at
            for r in db.query(ResolutionStepORM)
            .filter(ResolutionStepORM.case_id == case_orm.id)
            .all()
        ),
        default=None,
    )
    plan["resolved_steps"] = closed_steps(
        plan["steps"], stored, evidence_added=_case_has_new_evidence(case_orm, last_update)
    )
    plan["verdict"] = goal_verdict(
        plan["steps"],
        closed=plan["resolved_steps"],
        analysis_complete=case_response.analysis_complete,
        failed_rule_ids=case_response.failed_rule_ids,
        assessment=case_response.assessment,
    )
    plan["assessment"] = case_response.assessment
    plan["coverage_sufficient"] = case_response.coverage_sufficient
    plan["analysis_complete"] = case_response.analysis_complete
    plan["failed_rule_ids"] = case_response.failed_rule_ids
    plan["case_id"] = case_orm.case_code
    plan["evidence_fingerprint"] = evidence_snapshot(orm_to_documents(case_orm), load_case_layers(list(case_orm.geojson_layers)))
    plan["next_action"] = next(
        (
            {
                "step_id": s.get("step_id"),
                "order": s["order"],
                "title": s["title"],
                "office": s["office"],
                "what_to_do": s["what_to_do"],
                "documents_to_take": s["documents_to_take"],
            }
            for s in plan["steps"]
            if s.get("application_status") in OPEN_STATUSES
        ),
        None,
    )
    return plan


@router.get("/goals")
def list_goals():
    """The goals a holder can pick, with what each one requires."""
    return [
        {
            "code": g["code"],
            "label": g["label"],
            "label_kn": g["label_kn"],
            "description": g["description"],
            "required_documents": g["required_documents"],
            "blocking_rules": g["blocking_rules"],
            "advisory_rules": g["advisory_rules"],
        }
        for g in GOALS.values()
    ]


@router.post("/cases/{case_id}/goal")
def set_case_goal(
    case_id: str,
    payload: GoalSelectionRequest,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Sets what the holder is trying to achieve, and returns the plan."""
    c_orm = get_authorized_case(case_id, db, actor, require_write=True)
    code = payload.goal_code.strip().upper()
    if code not in GOALS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown goal '{payload.goal_code}'. Choose one of: {', '.join(GOALS)}",
        )

    previous = c_orm.goal_code
    c_orm.goal_code = code
    c_orm.goal_set_at = _utcnow()
    add_audit_log(
        db,
        c_orm.id,
        actor["name"],
        actor["role"],
        "GOAL_SET",
        f"Goal set to {code} ({GOALS[code]['label']})"
        + (f", previously {previous}." if previous else "."),
    )
    db.commit()
    return _compose_plan(db, c_orm)


@router.get("/cases/{case_id}/resolution-plan")
def get_resolution_plan(
    case_id: str,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """The current plan: ordered steps, the three status layers, and the verdict."""
    c_orm = get_authorized_case(case_id, db, actor)
    return _compose_plan(db, c_orm)


@router.post("/resolution-steps/{step_id}/progress")
def update_step_progress(
    step_id: str,
    payload: StepProgressRequest,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Records what the farmer has done about a step.

    This is the application layer only. Marking a step completed records that
    the farmer has filed what they needed to file; it does not clear a blocking
    finding, which needs either documents showing the record changed or a
    reviewer's confirmation. The response's verdict will still show the issue
    as blocking, deliberately.
    """
    row = db.query(ResolutionStepORM).filter(ResolutionStepORM.id == step_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Resolution step not found")

    c_orm = db.query(LandCaseORM).filter(LandCaseORM.id == row.case_id).first()
    if not c_orm:
        raise HTTPException(status_code=404, detail="Case for this step no longer exists")
    get_authorized_case(c_orm.case_code, db, actor, require_write=True)

    status = payload.application_status.strip().lower()
    if status not in APPLICATION_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"application_status must be one of: {', '.join(APPLICATION_STATUSES)}",
        )

    previous = row.application_status
    row.application_status = status
    if payload.farmer_notes is not None:
        row.farmer_notes = payload.farmer_notes.strip() or None
    if payload.reference_number is not None:
        row.reference_number = payload.reference_number.strip() or None
    if status in ("in_progress", "awaiting_office", "submitted") and not row.started_at:
        row.started_at = _utcnow()
    if status == "completed":
        row.completed_at = _utcnow()
    elif previous == "completed" and status != "completed":
        row.completed_at = None
    row.updated_at = _utcnow()
    row.updated_by = actor["name"]

    add_audit_log(
        db,
        c_orm.id,
        actor["name"],
        actor["role"],
        "RESOLUTION_STEP_UPDATED",
        (
            f"Step '{row.step_key}' application status moved from {previous} to {status}"
            + (f" (ref {row.reference_number})" if row.reference_number else "")
            + ". Verification status unchanged."
        ),
    )
    c_orm.last_activity_at = _utcnow()
    db.commit()
    return _compose_plan(db, c_orm)


@router.post("/resolution-steps/{step_id}/evidence")
async def upload_step_evidence(
    step_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Uploads a document as evidence for one step.

    Saves the farmer navigating back to the general upload screen and, more
    importantly, records which step the document was meant to resolve. The
    document goes through the ordinary upload path, so it is validated,
    extracted and re-analysed exactly like any other.
    """
    row = db.query(ResolutionStepORM).filter(ResolutionStepORM.id == step_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Resolution step not found")
    c_orm = db.query(LandCaseORM).filter(LandCaseORM.id == row.case_id).first()
    if not c_orm:
        raise HTTPException(status_code=404, detail="Case for this step no longer exists")
    get_authorized_case(c_orm.case_code, db, actor, require_write=True)

    # Imported here to keep the upload logic in one place.
    from app.api.routers.documents import upload_document

    result = await upload_document(
        case_id=c_orm.case_code,
        background_tasks=background_tasks,
        file=file,
        wait=True,
        actor=actor,
        db=db,
    )

    doc_id = None
    if isinstance(result, dict) and result.get("document") is not None:
        doc = result["document"]
        doc_id = doc.id if hasattr(doc, "id") else doc.get("id")

    if doc_id:
        linked = json.loads(row.evidence_document_ids_json or "[]")
        if doc_id not in linked:
            linked.append(doc_id)
        row.evidence_document_ids_json = json.dumps(linked)
        document = next((d for d in orm_to_documents(c_orm) if d.id == doc_id), None)
        if document:
            run = build_land_case_response(db, c_orm).latest_workflow_run
            bindings = json.loads(row.evidence_bindings_json or "[]")
            bindings.append(binding_for_document(row.issue_key, document, run.id if run else ""))
            row.evidence_bindings_json = json.dumps(bindings)
        row.updated_at = _utcnow()
        row.updated_by = actor["name"]
        add_audit_log(
            db,
            c_orm.id,
            actor["name"],
            actor["role"],
            "RESOLUTION_EVIDENCE_UPLOADED",
            f"Document {doc_id} uploaded as evidence for step '{row.step_key}'.",
        )
        db.commit()

    return {
        "step_id": row.id,
        "document_id": doc_id,
        "message": (
            "Evidence uploaded and the case re-analysed. The step clears only if the "
            "specific evidence has been reviewed against its current version."
        ),
        "plan": _compose_plan(db, c_orm),
    }


@router.post("/resolution-steps/{step_id}/verify")
def verify_step(
    step_id: str,
    payload: StepVerificationRequest,
    actor: dict = Depends(require_reviewer),
    db: Session = Depends(get_db),
):
    """A reviewer's confirmation that an issue is or is not resolved.

    Reviewer or admin only. This is the one way a blocking finding can be
    cleared without the documents themselves changing, and it is attributed in
    the audit log.
    """
    row = db.query(ResolutionStepORM).filter(ResolutionStepORM.id == step_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Resolution step not found")
    c_orm = db.query(LandCaseORM).filter(LandCaseORM.id == row.case_id).first()
    if not c_orm:
        raise HTTPException(status_code=404, detail="Case for this step no longer exists")
    get_authorized_case(c_orm.case_code, db, actor, require_write=True)

    status = payload.verification_status.strip().lower()
    if status not in VERIFICATION_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"verification_status must be one of: {', '.join(VERIFICATION_STATUSES)}",
        )

    if db.query(ProcessingJobORM).filter(ProcessingJobORM.case_id == c_orm.id, ProcessingJobORM.status.in_(["queued", "running"])).first():
        raise HTTPException(status_code=409, detail="Evidence is still processing; review after extraction and analysis finish.")
    if not (payload.notes or "").strip():
        raise HTTPException(status_code=400, detail="A review rationale is required.")
    docs = orm_to_documents(c_orm)
    current_fingerprint = evidence_snapshot(docs, load_case_layers(list(c_orm.geojson_layers)))
    if payload.evidence_fingerprint != current_fingerprint:
        raise HTTPException(status_code=409, detail="Evidence changed or fingerprint missing. Reload the plan and review current evidence.")
    if status == "verified_resolved":
        bindings = json.loads(row.evidence_bindings_json or "[]")
        relevant = [b for b in bindings for d in docs if b.get("document_id") == d.id and binding_valid(b, row.issue_key, d) and resolution_document_relevant(json.loads(row.issue_context_json or "{}"), d)]
        if not relevant:
            raise HTTPException(status_code=409, detail="Resolution requires issue-linked, current evidence; upload and review supporting documents first.")
    previous = row.verification_status
    row.verification_status = status
    row.verified_fingerprint = current_fingerprint
    row.verification_notes = (payload.notes or "").strip() or None
    row.verified_by = actor["name"]
    row.verified_at = _utcnow()
    row.updated_at = _utcnow()
    row.updated_by = actor["name"]

    add_audit_log(
        db,
        c_orm.id,
        actor["name"],
        actor["role"],
        "RESOLUTION_STEP_VERIFIED",
        (
            f"Step '{row.step_key}' verification moved from {previous} to {status} "
            f"by {actor['name']} ({actor['role']})."
            + (f" Notes: {row.verification_notes}" if row.verification_notes else "")
        ),
    )
    c_orm.last_activity_at = _utcnow()
    db.commit()
    return _compose_plan(db, c_orm)


@router.get("/cases/{case_id}/resolution-plan/history")
def get_step_history(
    case_id: str,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Progress recorded against this case, across every goal it has had."""
    c_orm = get_authorized_case(case_id, db, actor)
    rows = (
        db.query(ResolutionStepORM)
        .filter(ResolutionStepORM.case_id == c_orm.id)
        .order_by(ResolutionStepORM.updated_at.desc())
        .all()
    )
    is_staff = actor["is_authenticated"] and actor["role"] in VERIFICATION_ROLES
    return {
        "case_id": c_orm.case_code,
        "current_goal": c_orm.goal_code,
        "steps": [
            {
                "step_id": r.id,
                "goal_code": r.goal_code,
                "step_key": r.step_key,
                "issue_key": r.issue_key,
                "application_status": r.application_status,
                "verification_status": r.verification_status,
                "evidence_document_ids": json.loads(r.evidence_document_ids_json or "[]"),
                "farmer_notes": r.farmer_notes,
                "reference_number": r.reference_number,
                "started_at": r.started_at.strftime("%Y-%m-%d") if r.started_at else None,
                "completed_at": r.completed_at.strftime("%Y-%m-%d") if r.completed_at else None,
                "updated_at": r.updated_at.strftime("%Y-%m-%d %H:%M:%S UTC"),
                "verified_by": r.verified_by if is_staff else None,
                "verification_notes": r.verification_notes if is_staff else None,
                "updated_by": r.updated_by if is_staff else None,
            }
            for r in rows
        ],
    }
