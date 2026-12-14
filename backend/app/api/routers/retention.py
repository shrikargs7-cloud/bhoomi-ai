"""Retention policy inspection and execution (administrator only)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.auth import require_admin
from app.core.retention import retention_days, run_retention_sweep
from app.db.database import get_db
from app.db.models import RetentionRunORM

router = APIRouter()


@router.get("/admin/retention/policy")
def get_retention_policy(actor: dict = Depends(require_admin)):
    """The configured retention window and what a sweep does."""
    days = retention_days()
    return {
        "retention_days": days,
        "enabled": days > 0,
        "configured_by": "BHOOMI_RETENTION_DAYS",
        "on_purge": [
            "stored document files are deleted from disk",
            "extracted text and per-field original text are erased",
            "document rows, findings and audit history are retained",
            "cases with retention_hold=true are skipped",
            "public synthetic demo cases are never purged",
        ],
    }


@router.get("/admin/retention/preview")
def preview_retention_sweep(
    days: int | None = Query(default=None, description="Override the window for this preview only"),
    actor: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Dry run: reports exactly what would be purged, and changes nothing."""
    return run_retention_sweep(
        db, dry_run=True, days=days, triggered_by=f"preview:{actor['email']}"
    )


@router.post("/admin/retention/run")
def execute_retention_sweep(
    confirm: bool = Query(
        default=False,
        description="Must be true. Purging document payloads cannot be undone.",
    ),
    days: int | None = Query(default=None),
    actor: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Executes the sweep. Requires ``confirm=true`` because it is irreversible."""
    if not confirm:
        preview = run_retention_sweep(
            db, dry_run=True, days=days, triggered_by=f"preview:{actor['email']}"
        )
        return {
            "executed": False,
            "detail": "Pass confirm=true to execute. Document payloads are erased permanently.",
            "would_purge": preview,
        }
    result = run_retention_sweep(
        db, dry_run=False, days=days, triggered_by=f"admin:{actor['email']}"
    )
    return {"executed": True, **result}


@router.get("/admin/retention/runs")
def list_retention_runs(
    limit: int = Query(default=20, le=100),
    actor: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """History of retention sweeps, newest first."""
    runs = (
        db.query(RetentionRunORM)
        .order_by(RetentionRunORM.started_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "run_id": r.id,
            "started_at": r.started_at.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "finished_at": r.finished_at.strftime("%Y-%m-%d %H:%M:%S UTC") if r.finished_at else None,
            "retention_days": r.retention_days,
            "dry_run": r.dry_run,
            "cases_examined": r.cases_examined,
            "cases_purged": r.cases_purged,
            "documents_purged": r.documents_purged,
            "files_deleted": r.files_deleted,
            "bytes_reclaimed": r.bytes_reclaimed,
            "skipped_held": r.skipped_held,
            "triggered_by": r.triggered_by,
        }
        for r in runs
    ]
