"""SQLAlchemy 2.0 ORM models for BhoomiAI (SPEC Section 13)."""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from app.db.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserORM(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, nullable=False, default="farmer")  # farmer | reviewer
    created_at = Column(DateTime, default=utcnow, nullable=False)

    cases = relationship("LandCaseORM", back_populates="owner_user", foreign_keys="LandCaseORM.owner_user_id")


class LandCaseORM(Base):
    __tablename__ = "land_cases"

    id = Column(String, primary_key=True, index=True)
    owner_user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    case_code = Column(String, unique=True, nullable=False, index=True)
    case_name = Column(String, nullable=False)
    village = Column(String, nullable=False, default="")
    hobli = Column(String, nullable=False, default="")
    taluk = Column(String, nullable=False, default="")
    district = Column(String, nullable=False, default="")
    survey_number = Column(String, nullable=False, default="")
    synthetic = Column(Boolean, nullable=False, default=False)
    is_public_demo = Column(Boolean, nullable=False, default=False)
    external_llm_consent = Column(Boolean, nullable=False, default=False)
    # What the holder is trying to achieve. Decides which findings block and
    # which are advisory, and which documents the plan asks for.
    goal_code = Column(String, nullable=True, index=True)
    goal_set_at = Column(DateTime, nullable=True)
    status = Column(String, nullable=False, default="created")
    created_at = Column(DateTime, default=utcnow, nullable=False)
    # Retention bookkeeping: last meaningful activity drives the retention
    # sweep, and purged_at records when document payloads were erased.
    last_activity_at = Column(DateTime, default=utcnow, nullable=False, index=True)
    purged_at = Column(DateTime, nullable=True, index=True)
    retention_hold = Column(Boolean, nullable=False, default=False)

    assigned_reviewer_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    revision = Column(Integer, nullable=False, default=1)
    __mapper_args__ = {"version_id_col": revision}

    owner_user = relationship("UserORM", back_populates="cases", foreign_keys=[owner_user_id])
    documents = relationship("DocumentORM", back_populates="land_case", cascade="all, delete-orphan")
    persons = relationship("PersonORM", back_populates="land_case", cascade="all, delete-orphan")
    ownership_events = relationship("OwnershipEventORM", back_populates="land_case", cascade="all, delete-orphan")
    discrepancies = relationship("DiscrepancyORM", back_populates="land_case", cascade="all, delete-orphan")
    review_decisions = relationship("ReviewDecisionORM", back_populates="land_case", cascade="all, delete-orphan")
    comparables = relationship("ComparableORM", back_populates="land_case", cascade="all, delete-orphan")
    geojson_layers = relationship("GeoJsonLayerORM", back_populates="land_case", cascade="all, delete-orphan")
    workflow_runs = relationship("WorkflowRunORM", back_populates="land_case", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLogORM", back_populates="land_case", cascade="all, delete-orphan")
    processing_jobs = relationship("ProcessingJobORM", back_populates="land_case", cascade="all, delete-orphan")
    resolution_steps = relationship("ResolutionStepORM", back_populates="land_case", cascade="all, delete-orphan")


class DocumentORM(Base):
    __tablename__ = "documents"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String, nullable=False)
    stored_path = Column(String, nullable=False)
    doc_type = Column(String, nullable=False, default="OTHER")
    mime_type = Column(String, nullable=False, default="application/pdf")
    pages_count = Column(Integer, nullable=False, default=1)
    file_size_bytes = Column(Integer, nullable=False, default=0)
    file_hash = Column(String, nullable=False, index=True)
    language = Column(String, nullable=False, default="English")
    extraction_method = Column(String, nullable=False, default="PyMuPDF Digital Layout")
    ocr_quality_score = Column(Float, nullable=False, default=0.0)
    status = Column(String, nullable=False, default="extracted")  # uploaded|extracted|needs_reupload|error
    quality_warning = Column(Text, nullable=True)
    injection_warning = Column(Text, nullable=True)
    model_advice_json = Column(Text, nullable=False, default="{}")
    raw_text = Column(Text, nullable=False, default="")
    uploaded_at = Column(DateTime, default=utcnow, nullable=False)

    # Version chain. Re-uploading a document under the same display name no
    # longer deletes the earlier row: the previous version is retained with
    # is_current=False and superseded_by_id pointing at its replacement, so the
    # evidence trail behind a past finding stays reconstructable.
    version = Column(Integer, nullable=False, default=1)
    is_current = Column(Boolean, nullable=False, default=True, index=True)
    superseded_by_id = Column(String, ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    superseded_at = Column(DateTime, nullable=True)
    # Set when the retention sweep erases the stored file and extracted text
    # while keeping the audit record of the document having existed.
    payload_purged_at = Column(DateTime, nullable=True)

    land_case = relationship("LandCaseORM", back_populates="documents")
    extracted_fields = relationship("ExtractedFieldORM", back_populates="document", cascade="all, delete-orphan")


class ExtractedFieldORM(Base):
    __tablename__ = "extracted_fields"

    id = Column(String, primary_key=True, index=True)
    document_id = Column(String, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    field_name = Column(String, nullable=False, index=True)
    label = Column(String, nullable=False)
    original_text = Column(Text, nullable=False)
    normalized_value_json = Column(Text, nullable=False)
    confidence = Column(Float, nullable=False, default=0.0)
    method = Column(String, nullable=False)
    page = Column(Integer, nullable=False, default=1)
    bounding_box_json = Column(Text, nullable=True)
    reviewer_value_json = Column(Text, nullable=True)
    verification_status = Column(String, nullable=False, default="unverified")
    reviewer_notes = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=utcnow, nullable=False)

    document = relationship("DocumentORM", back_populates="extracted_fields")


class PersonORM(Base):
    __tablename__ = "persons"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    canonical_name = Column(String, nullable=False)
    normalized_name = Column(String, nullable=False)
    aliases_json = Column(Text, nullable=False, default="[]")
    is_deceased = Column(Boolean, nullable=False, default=False)
    date_of_death = Column(String, nullable=True)
    resolution_status = Column(String, nullable=False, default="confirmed")  # confirmed|uncertain|reviewer_confirmed
    similarity_score = Column(Float, nullable=False, default=1.0)

    land_case = relationship("LandCaseORM", back_populates="persons")


class OwnershipEventORM(Base):
    __tablename__ = "ownership_events"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    event_date = Column(String, nullable=True)
    event_type = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    parties_json = Column(Text, nullable=False, default="[]")
    extent_affected = Column(String, nullable=True)
    status = Column(String, nullable=False, default="documented")
    evidence_doc_id = Column(String, nullable=False)
    evidence_doc_name = Column(String, nullable=False)
    evidence_page = Column(Integer, nullable=False, default=1)
    evidence_text = Column(Text, nullable=False)
    evidence_bbox_json = Column(Text, nullable=True)

    land_case = relationship("LandCaseORM", back_populates="ownership_events")


class DiscrepancyORM(Base):
    __tablename__ = "discrepancies"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    rule_id = Column(String, nullable=False, index=True)
    issue_key = Column(String, nullable=False, default="", index=True)
    evidence_fingerprint = Column(String, nullable=False, default="")
    rule_name = Column(String, nullable=False)
    severity = Column(String, nullable=False)
    severity_rationale = Column(Text, nullable=False, default="")
    explanation = Column(Text, nullable=False)
    suggested_next_step = Column(Text, nullable=False)
    fields_compared_json = Column(Text, nullable=False, default="{}")
    evidence_refs_json = Column(Text, nullable=False, default="[]")
    confidence = Column(Float, nullable=False, default=1.0)
    alternative_explanations_json = Column(Text, nullable=False, default="[]")
    review_status = Column(String, nullable=False, default="pending")
    reviewer_notes = Column(Text, nullable=True)
    reviewed_by = Column(String, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)

    land_case = relationship("LandCaseORM", back_populates="discrepancies")


class ReviewDecisionORM(Base):
    __tablename__ = "review_decisions"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    target_type = Column(String, nullable=False)  # field | discrepancy | person
    target_id = Column(String, nullable=False)
    decision = Column(String, nullable=False)
    previous_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    actor_name = Column(String, nullable=False)
    actor_role = Column(String, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    land_case = relationship("LandCaseORM", back_populates="review_decisions")


class ComparableORM(Base):
    __tablename__ = "comparables"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String, nullable=False)
    location = Column(String, nullable=False)
    sale_date = Column(String, nullable=False)
    extent_str = Column(String, nullable=False)
    extent_acres = Column(Float, nullable=False)
    sale_price_inr = Column(Float, nullable=False)
    source_ref = Column(String, nullable=False)
    verified = Column(Boolean, nullable=False, default=False)
    synthetic = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    land_case = relationship("LandCaseORM", back_populates="comparables")


class GeoJsonLayerORM(Base):
    __tablename__ = "geojson_layers"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String, nullable=False)
    source_description = Column(String, nullable=False)
    synthetic = Column(Boolean, nullable=False, default=False)
    geojson_json = Column(Text, nullable=False)
    uploaded_at = Column(DateTime, default=utcnow, nullable=False)

    land_case = relationship("LandCaseORM", back_populates="geojson_layers")


class WorkflowRunORM(Base):
    __tablename__ = "workflow_runs"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String, nullable=False, default="completed")
    started_at = Column(DateTime, default=utcnow, nullable=False)
    completed_at = Column(DateTime, default=utcnow, nullable=False)
    trace_json = Column(Text, nullable=False, default="[]")
    # Per-rule execution report for this run, so a later reader can tell
    # whether a clean result came from a complete analysis.
    rule_status_json = Column(Text, nullable=False, default="[]")

    land_case = relationship("LandCaseORM", back_populates="workflow_runs")


class AuditLogORM(Base):
    __tablename__ = "audit_logs"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_name = Column(String, nullable=False)
    actor_role = Column(String, nullable=False)
    action = Column(String, nullable=False)
    details = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    land_case = relationship("LandCaseORM", back_populates="audit_logs")


class ProcessingJobORM(Base):
    """Tracks asynchronous document extraction so uploads return immediately.

    One row per uploaded document. The client polls
    ``GET /api/jobs/{job_id}`` for ``stage`` and ``progress_pct`` while OCR,
    field extraction and the discrepancy pipeline run in the background.
    """

    __tablename__ = "processing_jobs"

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String, nullable=True, index=True)
    filename = Column(String, nullable=False, default="")
    # queued | running | completed | failed
    status = Column(String, nullable=False, default="queued", index=True)
    stage = Column(String, nullable=False, default="queued")
    progress_pct = Column(Integer, nullable=False, default=0)
    message = Column(Text, nullable=True)
    error = Column(Text, nullable=True)
    actor_name = Column(String, nullable=False, default="")
    actor_role = Column(String, nullable=False, default="")
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime, default=utcnow, nullable=False)
    finished_at = Column(DateTime, nullable=True)

    land_case = relationship("LandCaseORM", back_populates="processing_jobs")


class RetentionRunORM(Base):
    """Audit record of each retention sweep, including dry runs."""

    __tablename__ = "retention_runs"

    id = Column(String, primary_key=True, index=True)
    started_at = Column(DateTime, default=utcnow, nullable=False, index=True)
    finished_at = Column(DateTime, nullable=True)
    retention_days = Column(Integer, nullable=False, default=90)
    dry_run = Column(Boolean, nullable=False, default=True)
    cases_examined = Column(Integer, nullable=False, default=0)
    cases_purged = Column(Integer, nullable=False, default=0)
    documents_purged = Column(Integer, nullable=False, default=0)
    files_deleted = Column(Integer, nullable=False, default=0)
    bytes_reclaimed = Column(Integer, nullable=False, default=0)
    skipped_held = Column(Integer, nullable=False, default=0)
    triggered_by = Column(String, nullable=False, default="scheduler")
    details = Column(Text, nullable=True)


class ResolutionStepORM(Base):
    """One actionable step in a case's resolution plan.

    The plan itself is regenerated from the findings on every analysis run, so
    only the parts a person contributed are persisted: the status they set, the
    note they wrote, the reference number the office gave them, and the dates.
    Everything else is recomputed, which keeps a stored plan from drifting out
    of step with the findings it was built from.

    ``step_key`` is the stable identity across regenerations: a step keyed
    'rule:R8' keeps its progress when the plan is rebuilt in a different order.
    """

    __tablename__ = "resolution_steps"
    # Mirrors migration 0004 so create_all()-built databases keep the same
    # "one progress row per step per goal per case" guarantee.
    __table_args__ = (Index("ix_resolution_steps_unique", "case_id", "goal_code", "step_key", unique=True),)

    id = Column(String, primary_key=True, index=True)
    case_id = Column(String, ForeignKey("land_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    goal_code = Column(String, nullable=False, index=True)
    step_key = Column(String, nullable=False, index=True)
    # The underlying issue this step addresses, so two mortgages keep two
    # progress records instead of sharing one rule-level bucket.
    issue_key = Column(String, nullable=False, default="", index=True)

    # Three independent layers. Filing an application is not the same as
    # fixing the problem, and neither is the same as somebody competent having
    # checked. Only the latter two can clear a blocker.
    #
    # What the farmer has done. Farmer-settable; never clears a blocker.
    application_status = Column(String, nullable=False, default="not_started")
    # Documents uploaded as evidence of the fix, by document id.
    evidence_document_ids_json = Column(Text, nullable=False, default="[]")
    evidence_bindings_json = Column(Text, nullable=False, default="[]")
    issue_context_json = Column(Text, nullable=False, default="{}")
    verified_fingerprint = Column(String, nullable=True)
    # Reviewer confirmation: unverified | verified_resolved | verified_unresolved.
    verification_status = Column(String, nullable=False, default="unverified")
    verified_by = Column(String, nullable=True)
    verified_at = Column(DateTime, nullable=True)
    verification_notes = Column(Text, nullable=True)

    farmer_notes = Column(Text, nullable=True)
    # The acknowledgement or application number the office issued, which is
    # what the farmer actually needs when they follow up.
    reference_number = Column(String, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=utcnow, nullable=False)
    updated_by = Column(String, nullable=False, default="")

    land_case = relationship("LandCaseORM", back_populates="resolution_steps")
