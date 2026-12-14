"""Documents Upload (with Magic-Byte Validation), PDF Page Preview, and Field Correction Router."""

import json
import os
from datetime import datetime, timezone

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from app.core.auth import (
    get_authorized_case,
    get_optional_user,
    new_uuid,
    require_reviewer,
)
from app.core.normalization import parse_extent_to_acres
from app.core.security import validate_magic_bytes
from app.db.database import get_db
from app.db.models import (
    DocumentORM,
    ExtractedFieldORM,
    ProcessingJobORM,
    ReviewDecisionORM,
)
from app.db.repository import (
    UPLOAD_DIR,
    add_audit_log,
    build_land_case_response,
    persist_document,
    rerun_and_persist_pipeline,
)
from app.document_processing.jobs import (
    STAGE_LABELS,
    create_job,
    schedule_document_job,
)
from app.document_processing.parser import (
    ALLOWED_EXTENSIONS,
    MAX_UPLOAD_BYTES,
    parse_and_extract_document,
    render_pdf_page_png,
)
from app.models.schemas import FieldCorrectionRequest

router = APIRouter()


@router.post("/cases/{case_id}/documents/upload")
async def upload_document(
    case_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    wait: bool = Query(
        default=False,
        description=(
            "Process inline and return the finished case, instead of queueing "
            "a background job. Intended for scripts and tests; clients on slow "
            "connections should use the default and poll /api/jobs/{job_id}."
        ),
    ),
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Accepts a document, stores it, and queues extraction.

    Validation (extension, size, magic bytes) is synchronous so an unusable
    file is rejected straight away with a 400. Text extraction, OCR, field
    extraction and the discrepancy pipeline run in the background: the request
    returns 202 with a job id, and the client polls ``GET /api/jobs/{job_id}``
    for ``stage`` and ``progress_pct``.
    """
    c_orm = get_authorized_case(case_id, db, actor, require_write=True)
    if c_orm.is_public_demo:
        raise HTTPException(status_code=403, detail="Public synthetic cases do not accept private uploads. Create a signed-in private case.")
    filename = os.path.basename(file.filename or "upload.pdf")
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed extensions: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty (0 bytes).")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 15 MB upload limit.")

    canonical_mime = validate_magic_bytes(raw_bytes, ext)

    case_upload_dir = os.path.join(UPLOAD_DIR, c_orm.case_code)
    os.makedirs(case_upload_dir, exist_ok=True)
    # Each upload gets its own immutable document id and on-disk name, so a
    # second file sharing a display name can never overwrite stored evidence.
    doc_id = new_uuid("doc")
    stem = os.path.splitext(filename)[0][:60]
    stored_path = os.path.join(case_upload_dir, f"{doc_id}__{stem}{ext}")
    with open(stored_path, "wb") as f:
        f.write(raw_bytes)

    if wait:
        doc_item = parse_and_extract_document(
            stored_path,
            filename,
            mime_type=canonical_mime,
            doc_id=doc_id,
        )
        duplicate_notice = _duplicate_notice(db, c_orm, doc_item.file_hash, filename)
        persist_document(db, c_orm, doc_item, stored_path, len(raw_bytes))
        add_audit_log(
            db,
            c_orm.id,
            actor["name"],
            actor["role"],
            "DOCUMENT_UPLOADED",
            f"Uploaded {filename} ({doc_item.doc_type}, status={doc_item.status}, fields={len(doc_item.extracted_fields)}).",
        )
        db.commit()
        rerun_and_persist_pipeline(db, c_orm, actor["name"], actor["role"])
        return {
            "message": doc_item.quality_warning or f"Parsed and extracted {filename}",
            "duplicate_notice": duplicate_notice,
            "document": doc_item,
            "case": build_land_case_response(db, c_orm),
        }

    job_id = new_uuid("job")
    create_job(db, c_orm, filename, actor["name"], actor["role"], job_id)
    duplicate_notice = _duplicate_notice(db, c_orm, None, filename)
    db.commit()

    schedule_document_job(
        background_tasks,
        job_id=job_id,
        case_orm_id=c_orm.id,
        stored_path=stored_path,
        filename=filename,
        mime_type=canonical_mime,
        doc_id=doc_id,
        size_bytes=len(raw_bytes),
        actor_name=actor["name"],
        actor_role=actor["role"],
    )

    return JSONResponse(
        status_code=202,
        content={
            "message": f"'{filename}' accepted. Extraction is running in the background.",
            "duplicate_notice": duplicate_notice,
            "job_id": job_id,
            "document_id": doc_id,
            "case_id": c_orm.case_code,
            "status": "queued",
            "stage": "queued",
            "progress_pct": 0,
            "poll_url": f"/api/jobs/{job_id}",
        },
    )


def _duplicate_notice(db: Session, c_orm, file_hash, filename: str):
    """Flags a byte-identical document already held under a different name."""
    if not file_hash:
        return None
    dup = (
        db.query(DocumentORM)
        .filter(
            DocumentORM.case_id == c_orm.id,
            DocumentORM.file_hash == file_hash,
            DocumentORM.filename != filename,
        )
        .first()
    )
    return f"Note: Identical file hash already uploaded as '{dup.filename}'." if dup else None


def _job_payload(job: ProcessingJobORM) -> dict:
    return {
        "job_id": job.id,
        "case_id": job.land_case.case_code if job.land_case else None,
        "document_id": job.document_id,
        "filename": job.filename,
        "status": job.status,
        "stage": job.stage,
        "stage_label": STAGE_LABELS.get(job.stage, job.stage),
        "progress_pct": job.progress_pct,
        "message": job.message,
        "error": job.error,
        "created_at": job.created_at.strftime("%Y-%m-%d %H:%M:%S UTC"),
        "updated_at": job.updated_at.strftime("%Y-%m-%d %H:%M:%S UTC"),
        "finished_at": job.finished_at.strftime("%Y-%m-%d %H:%M:%S UTC") if job.finished_at else None,
    }


@router.get("/jobs/{job_id}")
def get_processing_job(
    job_id: str,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Progress of one document extraction job."""
    job = db.query(ProcessingJobORM).filter(ProcessingJobORM.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Processing job not found")
    # Authorization follows the job's case, so a job id alone discloses nothing.
    get_authorized_case(job.land_case.case_code, db, actor)
    return _job_payload(job)


@router.get("/cases/{case_id}/jobs")
def list_case_jobs(
    case_id: str,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """All extraction jobs for a case, newest first."""
    c_orm = get_authorized_case(case_id, db, actor)
    jobs = (
        db.query(ProcessingJobORM)
        .filter(ProcessingJobORM.case_id == c_orm.id)
        .order_by(ProcessingJobORM.created_at.desc())
        .all()
    )
    active = [j for j in jobs if j.status in ("queued", "running")]
    return {
        "case_id": c_orm.case_code,
        "jobs": [_job_payload(j) for j in jobs],
        "active_count": len(active),
        "all_complete": not active,
    }


@router.get("/documents/{doc_id}/page/{page_num}")
def get_document_page_image(
    doc_id: str,
    page_num: int = 1,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    d_orm = db.query(DocumentORM).filter(DocumentORM.id == doc_id).first()
    if not d_orm:
        raise HTTPException(status_code=404, detail="Document not found")
    get_authorized_case(d_orm.land_case.case_code, db, actor)

    if not os.path.exists(d_orm.stored_path):
        raise HTTPException(status_code=404, detail="Stored document file missing on disk")
    try:
        png_bytes = render_pdf_page_png(d_orm.stored_path, page_num=page_num, dpi=150)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Cannot render page preview: {exc}")

    return Response(content=png_bytes, media_type="image/png")


@router.post("/documents/{doc_id}/correct")
def correct_field(
    doc_id: str,
    payload: FieldCorrectionRequest,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    d_orm = db.query(DocumentORM).filter(DocumentORM.id == doc_id).first()
    if not d_orm:
        raise HTTPException(status_code=404, detail="Document not found")
    c_orm = get_authorized_case(d_orm.land_case.case_code, db, actor, require_write=True)

    f_orm = (
        db.query(ExtractedFieldORM)
        .filter(ExtractedFieldORM.document_id == doc_id, ExtractedFieldORM.field_name == payload.field_name)
        .first()
    )
    if not f_orm:
        raise HTTPException(status_code=404, detail=f"Field '{payload.field_name}' not found in document")

    # Rule 6: Never overwrite original_text or normalized_value_json
    prev_val = f_orm.reviewer_value_json or f_orm.normalized_value_json
    val_to_store = payload.corrected_value
    if f_orm.field_name in ("total_extent", "extent_allotted", "stated_extent", "transferred_extent") and isinstance(val_to_store, str):
        parsed_ac = parse_extent_to_acres(val_to_store)
        if parsed_ac > 0:
            val_to_store = parsed_ac

    f_orm.reviewer_value_json = json.dumps(val_to_store)
    f_orm.verification_status = "corrected"
    f_orm.reviewer_notes = payload.reviewer_notes or "Corrected by reviewer"
    f_orm.updated_at = datetime.now(timezone.utc)

    db.add(
        ReviewDecisionORM(
            id=new_uuid("rev"),
            case_id=c_orm.id,
            target_type="field",
            target_id=f"{d_orm.filename}:{f_orm.field_name}",
            decision="corrected",
            previous_value=str(prev_val),
            new_value=json.dumps(val_to_store),
            notes=f_orm.reviewer_notes,
            actor_name=actor["name"],
            actor_role=actor["role"],
        )
    )
    add_audit_log(
        db,
        c_orm.id,
        actor["name"],
        actor["role"],
        "FIELD_CORRECTED",
        f"Corrected {d_orm.filename} -> {f_orm.label} to {val_to_store} (original preserved: '{f_orm.original_text}').",
    )
    db.commit()

    rerun_and_persist_pipeline(db, c_orm, actor["name"], actor["role"])
    return {
        "status": "success",
        "case": build_land_case_response(db, c_orm),
    }


@router.delete("/documents/{doc_id}")
def delete_document(
    doc_id: str,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    d_orm = db.query(DocumentORM).filter(DocumentORM.id == doc_id).first()
    if not d_orm:
        raise HTTPException(status_code=404, detail="Document not found")
    c_orm = get_authorized_case(d_orm.land_case.case_code, db, actor, require_write=True)
    if c_orm.retention_hold:
        raise HTTPException(status_code=409, detail="This case is under a retention hold; evidence cannot be deleted")
    fn = d_orm.filename
    if d_orm.stored_path and os.path.exists(d_orm.stored_path):
        from pathlib import Path
        target = Path(d_orm.stored_path).resolve()
        if Path(UPLOAD_DIR).resolve() not in target.parents:
            raise HTTPException(status_code=403, detail="Fixture/source documents cannot be removed through this endpoint")
        try:
            target.unlink()
        except OSError:
            raise HTTPException(status_code=503, detail="Stored file could not be deleted; document record retained for retry")
    c_orm.last_activity_at = datetime.now(timezone.utc)
    db.delete(d_orm)
    add_audit_log(db, c_orm.id, actor["name"], actor["role"], "DOCUMENT_DELETED", f"Removed document {fn}.")
    db.commit()
    rerun_and_persist_pipeline(db, c_orm, actor["name"], actor["role"])
    return {"status": "deleted", "case": build_land_case_response(db, c_orm)}
