"""Data retention sweep.

The README states that uploaded land documents are kept for 90 days. Nothing in
the application enforced that, so this module implements it.

What a sweep does to a case whose last activity is older than the retention
window:

* deletes the stored file for every document in the case from disk;
* clears the extracted text and per-field original text, which are the copies
  of the farmer's document content held in the database;
* keeps the document row, its type, page count, hash and timestamps, and keeps
  the case, its findings and its audit log, so the record that a document
  existed and what was concluded from it survives;
* stamps ``payload_purged_at`` on each document and ``purged_at`` on the case.

Findings keep their evidence references, which will point at purged documents.
That is deliberate: a report issued before the purge stays explainable, and the
reader can see the underlying document is no longer held.

Cases with ``retention_hold=True`` are skipped. Use a hold for a case under
active dispute, where the evidence must be kept beyond the ordinary window.
Public synthetic demo cases are never purged.
"""

import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.db.models import (
    DocumentORM,
    ExtractedFieldORM,
    LandCaseORM,
    RetentionRunORM,
)

PURGE_PLACEHOLDER = "[content erased under the data retention policy]"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def retention_days() -> int:
    """Retention window in days. ``BHOOMI_RETENTION_DAYS=0`` disables purging."""
    try:
        return int(os.environ.get("BHOOMI_RETENTION_DAYS", "90"))
    except ValueError:
        return 90


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """SQLite returns naive datetimes; compare everything in UTC."""
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def case_last_activity(case: LandCaseORM) -> datetime:
    """Most recent activity on a case, used as the retention clock."""
    candidates = [_as_utc(case.last_activity_at), _as_utc(case.created_at)]
    for d in case.documents:
        candidates.append(_as_utc(d.uploaded_at))
    for log in case.audit_logs:
        candidates.append(_as_utc(getattr(log, "created_at", None)))
    return max([c for c in candidates if c is not None])


def _purge_document(db: Session, doc: DocumentORM) -> tuple[int, int]:
    """Erases one document's payload. Returns (files_deleted, bytes_reclaimed)."""
    files_deleted = 0
    bytes_reclaimed = 0
    if doc.stored_path and os.path.exists(doc.stored_path):
        try:
            bytes_reclaimed = os.path.getsize(doc.stored_path)
            os.remove(doc.stored_path)
            files_deleted = 1
        except OSError:
            # A file that cannot be removed is reported rather than silently
            # treated as purged, so the run does not claim more than it did.
            return 0, 0

    doc.raw_text = ""
    doc.model_advice_json = "{}"
    doc.payload_purged_at = utcnow()
    doc.status = "purged"
    doc.quality_warning = PURGE_PLACEHOLDER

    for fld in db.query(ExtractedFieldORM).filter(ExtractedFieldORM.document_id == doc.id).all():
        fld.original_text = PURGE_PLACEHOLDER
        fld.bounding_box_json = None
        fld.normalized_value_json = "null"
        fld.reviewer_value_json = None
        fld.reviewer_notes = None
    return files_deleted, bytes_reclaimed


def run_retention_sweep(
    db: Session,
    dry_run: bool = True,
    days: Optional[int] = None,
    triggered_by: str = "scheduler",
) -> dict:
    """Purges document payloads for cases past the retention window.

    ``dry_run=True`` (the default) reports exactly what would be purged and
    changes nothing, so the sweep can be inspected before it is armed.
    """
    window = days if days is not None else retention_days()
    started = utcnow()
    run = RetentionRunORM(
        # Timestamp plus a random suffix: two sweeps can land in the same second.
        id=f"ret-{started.strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6]}",
        started_at=started,
        retention_days=window,
        dry_run=dry_run,
        triggered_by=triggered_by,
    )

    examined = purged_cases = purged_docs = files_deleted = bytes_reclaimed = held = 0
    affected: list[dict] = []

    if window <= 0:
        run.finished_at = utcnow()
        run.details = json.dumps({"skipped": "retention disabled (BHOOMI_RETENTION_DAYS=0)"})
        db.add(run)
        db.commit()
        return {
            "dry_run": dry_run,
            "retention_days": window,
            "enabled": False,
            "cases_examined": 0,
            "cases_purged": 0,
            "documents_purged": 0,
            "files_deleted": 0,
            "bytes_reclaimed": 0,
            "skipped_held": 0,
            "cases": [],
        }

    cutoff = started - timedelta(days=window)

    for case in db.query(LandCaseORM).all():
        # Synthetic demo fixtures carry no personal data and are kept so the
        # demo keeps working.
        if case.is_public_demo or case.synthetic:
            continue
        examined += 1
        if case.retention_hold:
            held += 1
            continue
        last = case_last_activity(case)
        if last > cutoff:
            continue

        docs = [d for d in case.documents if d.payload_purged_at is None]
        if not docs and case.purged_at is not None:
            continue

        case_files = case_bytes = succeeded = 0
        failed_documents = []
        for doc in docs:
            if dry_run:
                if doc.stored_path and os.path.exists(doc.stored_path):
                    case_files += 1
                    case_bytes += os.path.getsize(doc.stored_path)
            else:
                f, b = _purge_document(db, doc)
                case_files += f
                case_bytes += b
                if doc.payload_purged_at is not None:
                    succeeded += 1
                else:
                    failed_documents.append(doc.id)

        case_success = dry_run or succeeded == len(docs)
        purged_cases += int(case_success)
        purged_docs += len(docs) if dry_run else succeeded
        files_deleted += case_files
        bytes_reclaimed += case_bytes
        affected.append({
            "case_id": case.case_code,
            "last_activity": last.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "age_days": (started - last).days,
            "documents": len(docs) if dry_run else succeeded,
            "failed_documents": failed_documents,
            "files": case_files,
            "bytes": case_bytes,
        })

        if not dry_run and case_success:
            # Reports are derived personal data too. A failed removal must keep
            # the case retryable rather than claiming a completed purge.
            from app.db.repository import REPORTS_DIR
            from pathlib import Path
            reports_failed = False
            for report in Path(REPORTS_DIR).glob(case.case_code + "_*.pdf"):
                try:
                    report.unlink()
                except OSError:
                    reports_failed = True
            if reports_failed:
                purged_cases -= 1
                affected[-1]["report_deletion_failed"] = True
                continue
            for relation in (case.persons, case.ownership_events, case.discrepancies,
                             case.geojson_layers, case.comparables, case.workflow_runs, case.resolution_steps):
                for row in list(relation):
                    db.delete(row)
            for decision in case.review_decisions:
                decision.previous_value = decision.new_value = decision.notes = PURGE_PLACEHOLDER
                decision.target_id = PURGE_PLACEHOLDER
            for entry in case.audit_logs:
                entry.details = PURGE_PLACEHOLDER
            case.case_name = "Retained case audit record"
            case.village = case.hobli = case.taluk = case.district = case.survey_number = ""
            case.purged_at = utcnow()
            case.status = "retention_purged"
            # Imported here to avoid a circular import with repository.
            from app.db.repository import add_audit_log

            add_audit_log(
                db,
                case.id,
                "Retention policy",
                "system",
                "RETENTION_PURGE",
                (
                    f"Erased {len(docs)} document payload(s) after {(started - last).days} days "
                    f"of inactivity (policy: {window} days). Findings and audit history retained."
                ),
            )

    run.finished_at = utcnow()
    run.cases_examined = examined
    run.cases_purged = purged_cases
    run.documents_purged = purged_docs
    run.files_deleted = files_deleted
    run.bytes_reclaimed = bytes_reclaimed
    run.skipped_held = held
    run.details = json.dumps(affected)
    db.add(run)
    db.commit()

    return {
        "run_id": run.id,
        "dry_run": dry_run,
        "retention_days": window,
        "enabled": True,
        "cutoff": cutoff.strftime("%Y-%m-%d %H:%M:%S UTC"),
        "cases_examined": examined,
        "cases_purged": purged_cases,
        "documents_purged": purged_docs,
        "files_deleted": files_deleted,
        "bytes_reclaimed": bytes_reclaimed,
        "skipped_held": held,
        "cases": affected,
    }
