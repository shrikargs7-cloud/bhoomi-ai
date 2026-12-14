"""Asynchronous document processing.

OCR, field extraction and the discrepancy pipeline used to run inside the
upload HTTP request, which meant a farmer on a slow phone connection held the
request open for the whole of a multi-page scan and had no idea how far it had
got. Upload now validates and stores the file, enqueues a job, and returns
immediately with a job id the client polls.

The worker is a FastAPI background task, so it runs in this process and needs
no broker. ``run_job`` opens its own database session, because the request's
session is closed by the time the task runs. For multiple application workers
or retries across restarts, swap ``schedule_document_job`` for an enqueue onto
a real queue: the stage reporting and the job table stay as they are.
"""

import os
import traceback
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import DocumentORM, LandCaseORM, ProcessingJobORM


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# Ordered processing stages and the progress each represents on completion.
STAGES = {
    "queued": 0,
    "reading_file": 10,
    "extracting_text": 30,
    "ocr": 55,
    "extracting_fields": 70,
    "persisting": 80,
    "running_pipeline": 95,
    "completed": 100,
}

STAGE_LABELS = {
    "queued": "Waiting to start",
    "reading_file": "Reading uploaded file",
    "extracting_text": "Reading document text",
    "ocr": "Running OCR on scanned pages",
    "extracting_fields": "Extracting land record fields",
    "persisting": "Saving extracted evidence",
    "running_pipeline": "Re-checking the case for discrepancies",
    "completed": "Finished",
}


def create_job(
    db: Session,
    case_orm: LandCaseORM,
    filename: str,
    actor_name: str,
    actor_role: str,
    job_id: str,
) -> ProcessingJobORM:
    job = ProcessingJobORM(
        id=job_id,
        case_id=case_orm.id,
        filename=filename,
        status="queued",
        stage="queued",
        progress_pct=0,
        message=STAGE_LABELS["queued"],
        actor_name=actor_name,
        actor_role=actor_role,
    )
    db.add(job)
    db.flush()
    return job


def _set_stage(db: Session, job_id: str, stage: str, message: Optional[str] = None) -> None:
    job = db.query(ProcessingJobORM).filter(ProcessingJobORM.id == job_id).first()
    if not job:
        return
    job.stage = stage
    job.progress_pct = STAGES.get(stage, job.progress_pct)
    job.status = "completed" if stage == "completed" else "running"
    job.message = message or STAGE_LABELS.get(stage, stage)
    job.updated_at = utcnow()
    if stage == "completed":
        job.finished_at = utcnow()
    db.commit()


def _fail(db: Session, job_id: str, exc: Exception) -> None:
    job = db.query(ProcessingJobORM).filter(ProcessingJobORM.id == job_id).first()
    if not job:
        return
    job.status = "failed"
    job.message = "Processing failed"
    # The message is shown to the user; the traceback stays server-side only.
    job.error = f"{type(exc).__name__}: {exc}"
    job.updated_at = utcnow()
    job.finished_at = utcnow()
    db.commit()
    print(f"[bhoomi.jobs] job {job_id} failed:\n{traceback.format_exc()}")


def run_job(
    job_id: str,
    case_orm_id: str,
    stored_path: str,
    filename: str,
    mime_type: str,
    doc_id: str,
    size_bytes: int,
    actor_name: str,
    actor_role: str,
) -> None:
    """Worker body. Opens its own session; never raises into the event loop."""
    # Imported here to avoid a circular import at module load.
    from app.db.repository import (
        add_audit_log,
        persist_document,
        rerun_and_persist_pipeline,
    )
    from app.document_processing.parser import parse_and_extract_document

    db = SessionLocal()
    try:
        case_orm = db.query(LandCaseORM).filter(LandCaseORM.id == case_orm_id).first()
        if not case_orm:
            raise RuntimeError(f"Case {case_orm_id} no longer exists")

        _set_stage(db, job_id, "reading_file")
        if not os.path.exists(stored_path):
            raise FileNotFoundError(f"Stored upload missing: {stored_path}")

        # parse_and_extract_document decides internally whether a page needs
        # OCR. The stage is reported before the call so a long OCR pass shows
        # as OCR rather than sitting silently on the previous stage.
        _set_stage(db, job_id, "extracting_text")
        ext = os.path.splitext(filename)[1].lower()
        if ext in (".png", ".jpg", ".jpeg", ".webp"):
            _set_stage(db, job_id, "ocr")

        doc_item = parse_and_extract_document(
            stored_path,
            filename,
            mime_type=mime_type,
            doc_id=doc_id,
        )

        _set_stage(db, job_id, "extracting_fields")
        if (doc_item.extraction_method or "").lower().find("ocr") >= 0:
            _set_stage(
                db,
                job_id,
                "extracting_fields",
                f"Extracted {len(doc_item.extracted_fields)} fields via OCR",
            )

        _set_stage(db, job_id, "persisting")
        persist_document(db, case_orm, doc_item, stored_path, size_bytes)
        add_audit_log(
            db,
            case_orm.id,
            actor_name,
            actor_role,
            "DOCUMENT_UPLOADED",
            (
                f"Uploaded {filename} ({doc_item.doc_type}, status={doc_item.status}, "
                f"fields={len(doc_item.extracted_fields)})."
            ),
        )
        db.commit()

        _set_stage(db, job_id, "running_pipeline")
        rerun_and_persist_pipeline(db, case_orm, actor_name, actor_role)

        job = db.query(ProcessingJobORM).filter(ProcessingJobORM.id == job_id).first()
        if job:
            job.document_id = doc_item.id
            db.commit()
        _set_stage(
            db,
            job_id,
            "completed",
            doc_item.quality_warning or f"Processed {filename}",
        )
    except Exception as exc:  # noqa: BLE001 - a background task must not escape
        db.rollback()
        try:
            _fail(db, job_id, exc)
            # Leave a visible marker on the document row if one was created.
            d = db.query(DocumentORM).filter(DocumentORM.id == doc_id).first()
            if d:
                d.status = "error"
                db.commit()
        except Exception:
            db.rollback()
    finally:
        db.close()


def schedule_document_job(background_tasks, **kwargs) -> None:
    """Hands the job to the background runner.

    Isolated here so the queue can be replaced without touching the router.
    """
    background_tasks.add_task(run_job, **kwargs)
