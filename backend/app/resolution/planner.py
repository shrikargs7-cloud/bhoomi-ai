from __future__ import annotations
"""Turns findings into a plan the farmer can act on.

The engine says what is wrong. This says what to do about it, in what order,
at which office, with which documents.

Design constraints that matter:

* **Deterministic.** A plan is a pure function of the goal, the findings and
  the documents held. No model decides what a farmer should do about their land.
* **Progress is never lost.** Documents get uploaded and the pipeline re-runs,
  which produces a new set of findings. Regenerating the plan matches new steps
  to existing ones by their stable key and carries over status, notes and dates.
  A farmer who has been to the Taluk office twice does not get reset to step 1
  because a new document arrived.
* **Resolved findings close their steps.** When a finding disappears because the
  underlying problem was fixed, its step is marked resolved rather than deleted,
  so the farmer can see what they completed.
* **The goal decides what blocks.** The same finding can block a sale and be
  merely advisory for a loan. Severity comes from the engine; whether it stops
  this particular goal comes from the goal definition.
"""

from typing import Any, Dict, List, Optional, Tuple
from app.core.evidence import step_verification_valid

from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from app.models.schemas import DiscrepancyFinding, DocumentItem
from app.resolution.catalog import (
    GOALS,
    MISSING_DOCUMENT_STEP,
    PLAN_DISCLAIMER,
    REMEDIATION,
)

# ---------------------------------------------------------------------------
# Three independent status layers
# ---------------------------------------------------------------------------
# Filing an application is not the same as fixing the problem, and neither is
# the same as somebody competent having checked. Collapsing them into one field
# let a farmer clear a blocking mortgage by tapping "Done", which is exactly
# the error that must not be possible here.
#
#   application_status  what the farmer has done about it
#   evidence_status     whether documents supporting the fix are in the case
#   verification_status whether a reviewer has confirmed the fix
#
# Only the last two can clear a blocker. The farmer controls the first.

# What the farmer has done. Set by the farmer; never clears a blocker.
APPLICATION_STATUSES = (
    "not_started",
    "in_progress",
    "awaiting_office",   # filed and waiting; the long middle of most steps
    "submitted",
    "completed",         # the farmer has done their part
    "blocked",
    "not_applicable",
)

# Whether the case holds documents supporting the fix. Derived from re-analysis.
EVIDENCE_STATUSES = (
    "none",
    "awaiting",          # the farmer says it is filed, nothing uploaded yet
    "uploaded",          # new documents are in, the finding still stands
    "supports_resolution",  # new documents are in and the finding is gone
    "insufficient",      # the finding went away without new evidence
)

# Whether a reviewer has confirmed it. Only a reviewer or admin sets this.
VERIFICATION_STATUSES = (
    "unverified",
    "verified_resolved",
    "verified_unresolved",
)

# Kept for the progress API: these are the application-layer values a farmer
# may set on themselves.
STEP_STATUSES = APPLICATION_STATUSES

# An application-layer value that does not mean the farmer has finished with it.
OPEN_STATUSES = ("not_started", "in_progress", "awaiting_office", "submitted", "blocked")

# Documents each goal needs, matched against the document types held.
DOC_TYPE_FOR_REQUIREMENT = {
    "RTC": ("RTC",),
    "Encumbrance Certificate": ("ENCUMBRANCE",),
    "Mutation register extract": ("MUTATION_EXTRACT",),
    "Survey sketch": ("SURVEY_SKETCH",),
    "Death certificate": ("DEATH_CERTIFICATE",),
    "Partition deed": ("PARTITION_DEED",),
}


def _requirement_satisfied(requirement: str, doc_types: set) -> Optional[bool]:
    """Whether a goal requirement is met by the documents held.

    Returns None when the requirement is not something the uploaded document
    set can answer — identity documents, tax receipts and consents are not
    document types this system classifies, so claiming they are missing would
    be a guess.
    """
    for prefix, types in DOC_TYPE_FOR_REQUIREMENT.items():
        if requirement.lower().startswith(prefix.lower()):
            return any(t in doc_types for t in types)
    return None


def step_key(source: str, reference: str) -> str:
    """Stable identity for a step across regenerations.

    Keyed by what caused the step, not by its position in the list, so steps
    keep their progress when the plan is rebuilt in a different order.
    """
    return f"{source}:{reference}"


def build_plan(
    goal_code: str,
    findings: List[DiscrepancyFinding],
    documents: List[DocumentItem],
) -> Dict[str, Any]:
    """Builds the plan for one goal. Pure: no database, no clock, no model."""
    goal = GOALS.get(goal_code)
    if not goal:
        raise ValueError(f"Unknown goal '{goal_code}'. Known goals: {', '.join(GOALS)}")

    active_docs = [d for d in documents if d.status == "extracted"]
    doc_types = {d.doc_type for d in active_docs}

    blocking_rules = set(goal["blocking_rules"])
    steps: List[Dict[str, Any]] = []

    # --- One step per underlying issue -------------------------------------
    # Grouped by the finding's issue_key, not by its rule. Two mortgages are
    # two charges needing two discharges, so they are two steps with two
    # progress records: progress recorded against one must never be inherited
    # by the other. Findings that genuinely describe one issue share a key and
    # collapse into a single step citing all of them.
    by_issue: Dict[str, List[DiscrepancyFinding]] = {}
    for f in findings:
        by_issue.setdefault(f.issue_key or f.rule_id, []).append(f)

    for issue, issue_findings in by_issue.items():
        rule_id = issue_findings[0].rule_id
        rule_findings = issue_findings
        template = REMEDIATION.get(rule_id)
        if not template:
            continue
        is_blocking = rule_id in blocking_rules
        evidence = []
        for f in rule_findings:
            for ev in f.evidence_refs:
                evidence.append({
                    "document_id": ev.document_id,
                    "document_name": ev.document_name,
                    "page": ev.page,
                    "original_text": ev.original_text[:200],
                })
        # Confidence travels with the step: a farmer should know when a step
        # rests on a weak OCR read of their document.
        confidences = [f.confidence for f in rule_findings if f.confidence is not None]

        steps.append({
            "key": step_key("issue", issue),
            "issue_key": issue,
            "source": "finding",
            "rule_id": rule_id,
            "issue_context": {"rule_id": rule_id, "fields": rule_findings[0].fields_compared},
            "title": template["title"],
            "title_kn": template.get("title_kn", ""),
            "why": " ".join(f.explanation for f in rule_findings[:2]),
            "office": template["office"],
            "what_to_do": template["what_to_do"],
            "documents_to_take": list(template.get("documents_to_take", [])),
            "what_you_receive": template["what_you_receive"],
            "typical_duration": "Not validated; confirm the procedure and timing with the relevant office",
            "fee_note": "No verified fee schedule is configured; confirm official charges before paying",
            "needs_professional": template["needs_professional"],
            "blocks_goal": is_blocking,
            "finding_ids": [f.id for f in rule_findings],
            "finding_count": len(rule_findings),
            "severity": rule_findings[0].severity,
            "confidence": round(min(confidences), 2) if confidences else None,
            "alternative_explanations": list(rule_findings[0].alternative_explanations or []),
            "evidence_refs": evidence,
            "guidance_review_status": "unreviewed",
            "jurisdiction": "Karnataka, India",
            "guidance_source": "Internal remediation catalogue; practitioner validation required",
            "application_status": "not_started",
            "evidence_status": "none",
            "verification_status": "unverified",
            # The finding is currently being raised, so the issue stands
            # whatever the farmer has recorded against it.
            "finding_active": True,
        })

    # --- One step for documents the goal needs and the case lacks -----------
    missing: List[str] = []
    undetermined: List[str] = []
    for requirement in goal["required_documents"]:
        satisfied = _requirement_satisfied(requirement, doc_types)
        if satisfied is False:
            missing.append(requirement)
        elif satisfied is None:
            undetermined.append(requirement)

    if missing:
        steps.append({
            "key": step_key("documents", goal_code),
            "issue_key": f"documents:{goal_code}",
            "source": "missing_documents",
            "issue_context": {"rule_id": None, "allowed_types": sorted({t for types in DOC_TYPE_FOR_REQUIREMENT.values() for t in types})},
            "rule_id": None,
            "title": MISSING_DOCUMENT_STEP["title"],
            "title_kn": MISSING_DOCUMENT_STEP["title_kn"],
            "why": (
                f"{len(missing)} document(s) this goal relies on are not in the case, "
                "so the checks below have not been run against a complete file."
            ),
            "office": MISSING_DOCUMENT_STEP["office"],
            "what_to_do": MISSING_DOCUMENT_STEP["what_to_do"],
            "documents_to_take": missing,
            "what_you_receive": MISSING_DOCUMENT_STEP["what_you_receive"],
            "typical_duration": "Not validated; confirm locally",
            "fee_note": "No verified fee schedule configured",
            "needs_professional": False,
            "blocks_goal": True,
            "finding_ids": [],
            "finding_count": 0,
            "severity": "Medium",
            "confidence": None,
            "alternative_explanations": [],
            "evidence_refs": [],
            "application_status": "not_started",
            "evidence_status": "none",
            "verification_status": "unverified",
            "finding_active": True,
        })

    # --- Order: blocking first, then professional help, then the rest -------
    # A farmer with limited time and bus fare should spend both on the step
    # that actually stands between them and their goal.
    def sort_key(step: Dict[str, Any]) -> Tuple:
        severity_rank = {
            "Requires professional review": 0,
            "High": 1,
            "Medium": 2,
            "Low": 3,
        }
        return (
            0 if step["blocks_goal"] else 1,
            0 if step["source"] == "missing_documents" else 1,
            severity_rank.get(step["severity"], 4),
            step["key"],
        )

    steps.sort(key=sort_key)
    for i, step in enumerate(steps, start=1):
        step["order"] = i

    blocking_open = [s for s in steps if s["blocks_goal"]]
    return {
        "goal": {
            "code": goal["code"],
            "label": goal["label"],
            "label_kn": goal["label_kn"],
            "description": goal["description"],
        },
        "steps": steps,
        "summary": {
            "total_steps": len(steps),
            "blocking_steps": len(blocking_open),
            "advisory_steps": len(steps) - len(blocking_open),
            "steps_needing_a_professional": sum(1 for s in steps if s["needs_professional"]),
            "documents_missing": missing,
            "requirements_not_assessable": undetermined,
        },
        "disclaimer": "UNREVIEWED PROCEDURAL CATALOGUE — Karnataka practitioner validation required. " + PLAN_DISCLAIMER,
    }


def merge_progress(
    new_steps: List[Dict[str, Any]],
    existing: Dict[str, Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Carries recorded progress onto a freshly generated plan.

    Progress is merged into the application layer only. The evidence and
    verification layers are not the farmer's to set, so a step whose finding is
    still being raised keeps ``evidence_status`` reflecting what the documents
    actually show, no matter what the farmer has recorded.
    """
    for step in new_steps:
        prior = existing.get(step["key"])
        if not prior:
            continue
        step["application_status"] = prior.get("application_status", step["application_status"])
        for name in ("verified_fingerprint", "current_fingerprint", "verification_valid"):
            step[name] = prior.get(name)
        step["verification_status"] = prior.get("verification_status", "unverified") if step_verification_valid(step) else "unverified"
        step["farmer_notes"] = prior.get("farmer_notes")
        step["started_at"] = prior.get("started_at")
        step["completed_at"] = prior.get("completed_at")
        step["reference_number"] = prior.get("reference_number")
        step["evidence_document_ids"] = prior.get("evidence_document_ids") or []

        # The finding is still live. Whatever the farmer has recorded, the
        # documents have not yet resolved it.
        uploaded = bool(step["evidence_document_ids"])
        if uploaded:
            step["evidence_status"] = "uploaded"
        elif step["application_status"] in ("awaiting_office", "submitted", "completed"):
            # The farmer says it is filed but nothing has been uploaded to show
            # the record changed, so the issue stands.
            step["evidence_status"] = "awaiting"
        else:
            step["evidence_status"] = "none"
    return new_steps


def closed_steps(
    new_steps: List[Dict[str, Any]],
    existing: Dict[str, Dict[str, Any]],
    evidence_added: bool = False,
) -> List[Dict[str, Any]]:
    """Steps whose finding is no longer raised.

    A finding can disappear for two very different reasons: the problem was
    fixed and new documents show it, or the evidence went away — a document was
    deleted, OCR degraded, a rule failed to run. Treating the second as a
    resolution would quietly drop a real land problem, so the two are
    distinguished and only the first is called resolved.

    ``evidence_added`` says whether the case has gained documents since the
    step was last seen. Without that, the disappearance is unexplained and the
    step is returned as ``unconfirmed``, still counting against the goal.
    """
    new_keys = {s["key"] for s in new_steps}
    closed = []
    for key, prior in existing.items():
        if key in new_keys:
            continue

        step = dict(prior)
        verified = prior.get("verification_status") == "verified_resolved" and step_verification_valid(prior)
        has_evidence = False  # An upload/disappearing finding is never proof of resolution.

        if verified:
            step["evidence_status"] = "supports_resolution"
            step["resolution_state"] = "verified_resolved"
            step["why"] = (
                "A reviewer confirmed this was resolved, and the checks no longer raise it."
            )
        elif has_evidence:
            step["evidence_status"] = "supports_resolution"
            step["resolution_state"] = "resolved_pending_verification"
            step["why"] = (
                "The checks no longer raise this finding, and documents were added to the case. "
                "It appears resolved, but no reviewer has confirmed it yet."
            )
        else:
            # The dangerous case: the finding vanished with nothing to show why.
            step["evidence_status"] = "insufficient"
            step["resolution_state"] = "unconfirmed"
            step["why"] = (
                "This finding is no longer raised, but no new document was added to explain why. "
                "It may have disappeared because a document was removed, extraction degraded, or a "
                "check did not run — not because the problem was fixed. It is still counted as open."
            )
        step["finding_active"] = False
        closed.append(step)
    return closed


def goal_verdict(
    steps: List[Dict[str, Any]],
    closed: Optional[List[Dict[str, Any]]] = None,
    analysis_complete: bool = True,
    failed_rule_ids: Optional[List[str]] = None,
    assessment: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Whether the goal looks achievable on the current record.

    A blocker is cleared by evidence or by a reviewer, never by the farmer
    saying they have dealt with it. Filing an application at the bank does not
    release the charge, and a plan that pretended otherwise would send someone
    to a registration appointment that cannot complete.

    Deliberately not a score. One subsisting mortgage blocks a sale however
    clean everything else is, and averaging that into a percentage would bury
    the only thing that matters.
    """
    closed = closed or []
    failed_rule_ids = failed_rule_ids or []
    # ``analysis_complete`` is EXECUTION success. Coverage is separate: a run
    # can succeed while some required checks had no evidence to assess.
    assessment = assessment or {}
    coverage_ok = assessment.get("coverage_sufficient", True)
    not_assessed = assessment.get("not_assessed_rule_ids", [])
    failed_rule_ids = failed_rule_ids or assessment.get("failed_rule_ids", [])

    def is_cleared(step: Dict[str, Any]) -> bool:
        """A step counts as cleared only on evidence or verification."""
        if step.get("verification_status") == "verified_resolved" and step_verification_valid(step):
            return True
        # Explicitly not cleared by application_status: that is the farmer's
        # own record of what they have done, not proof the record changed.
        return False

    blocking_open = [s for s in steps if s.get("blocks_goal") and not is_cleared(s)]
    advisory_open = [s for s in steps if not s.get("blocks_goal") and not is_cleared(s)]
    unconfirmed = [s for s in closed if s.get("resolution_state") == "unconfirmed"]
    awaiting_verification = [
        s for s in closed if s.get("resolution_state") == "resolved_pending_verification"
    ]
    # An unconfirmed disappearance of a blocking finding still blocks.
    blocking_unconfirmed = [s for s in unconfirmed if s.get("blocks_goal")]

    filed_awaiting = [
        s
        for s in steps
        if s.get("application_status") in ("awaiting_office", "submitted", "completed")
        and not is_cleared(s)
    ]

    if not analysis_complete:
        state = "analysis_incomplete"
        known = len(blocking_open) + len(blocking_unconfirmed)
        headline = (
            "The analysis did not complete"
            + (f" ({len(failed_rule_ids)} check(s) failed: {', '.join(failed_rule_ids)})" if failed_rule_ids else "")
            + ". This plan covers only what was assessed, so treat it as partial: re-run the analysis before relying on it."
            + (f" {known} previously known blocker(s) remain in force until the re-run confirms otherwise." if known else "")
        )
    elif blocking_open or blocking_unconfirmed:
        state = "blocked"
        total = len(blocking_open) + len(blocking_unconfirmed)
        headline = f"{total} issue(s) must be resolved before this goal can proceed."
        if filed_awaiting:
            headline += (
                f" {len(filed_awaiting)} of them filed with the office but not yet confirmed in the records."
            )
    elif not coverage_ok:
        # Nothing blocking was FOUND, but not every required check could be
        # assessed, so the absence of findings is not a clean result.
        state = "partial_coverage"
        headline = (
            f"No blocking issue was found in the checks that could be assessed, but "
            f"{len(not_assessed)} required check(s) could not be assessed"
            + (f" ({', '.join(not_assessed)})" if not_assessed else "")
            + ". Supply the missing documents or have a reviewer confirm these are not applicable."
        )
        if advisory_open:
            headline += f" {len(advisory_open)} advisory item(s) are also open."
    elif advisory_open:
        state = "proceed_with_caution"
        headline = (
            f"Nothing blocking, but {len(advisory_open)} item(s) a professional reviewer "
            "or a buyer's advocate is likely to raise."
        )
    elif awaiting_verification:
        state = "awaiting_verification"
        headline = (
            f"{len(awaiting_verification)} item(s) appear resolved in the documents but have not "
            "been confirmed by a reviewer. Nothing is outstanding in the records themselves."
        )
    else:
        state = "no_open_items"
        headline = (
            "No open items from the uploaded documents. This is not a certification "
            "of title: it means the checks found nothing outstanding in what was provided."
        )

    return {
        "state": state,
        "headline": headline,
        "analysis_complete": analysis_complete,
        "execution": assessment.get("execution"),
        "coverage": assessment.get("coverage"),
        "coverage_sufficient": coverage_ok,
        "not_assessed_rule_ids": not_assessed,
        "failed_rule_ids": failed_rule_ids,
        "blocking_open": len(blocking_open) + len(blocking_unconfirmed),
        "advisory_open": len(advisory_open),
        "filed_awaiting_confirmation": len(filed_awaiting),
        "unconfirmed_disappearances": len(unconfirmed),
        "awaiting_verification": len(awaiting_verification),
        "verified_resolved": sum(
            1 for s in closed if s.get("resolution_state") == "verified_resolved"
        ),
    }
