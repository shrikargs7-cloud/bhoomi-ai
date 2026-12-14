"""Canonical evidence identities. No database, ML or network dependency.

A review is scoped to an issue AND the entire evidence snapshot. Conservative
invalidation is intentional: even an apparently unrelated new record may
contradict a reviewer. Old decisions remain in the append-only audit tables.
"""
import hashlib
import json
from typing import Any


def digest(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def document_manifest(doc) -> dict:
    fields = [{"field": f.field_name, "page": f.page, "text": f.original_text,
               "value": f.normalized_value, "reviewer_value": f.reviewer_value,
               "verification": f.verification_status, "bbox": f.bounding_box,
               "confidence": f.confidence} for f in doc.extracted_fields]
    return {"id": doc.id, "hash": doc.file_hash, "version": getattr(doc, "version", 1),
            "type": doc.doc_type, "status": doc.status,
            "injection_warning": doc.injection_warning,
            "fields": sorted(fields, key=lambda f: (f["field"], f["page"], digest(f)))}


def evidence_snapshot(documents, layers=()) -> str:
    return digest({"policy": "evidence-v1", "documents": sorted(
        [document_manifest(d) for d in documents], key=lambda d: d["id"]),
        "layers": sorted(list(layers), key=digest)})


def stable_finding_id(rule_id: str, issue_key: str) -> str:
    return "DISC-" + rule_id + "-" + digest([rule_id, issue_key])[:20]


def review_valid(prior: dict, issue_key: str, fingerprint: str) -> bool:
    return bool(issue_key and fingerprint and prior.get("issue_key") == issue_key
                and prior.get("evidence_fingerprint") == fingerprint)


def step_verification_valid(step: dict) -> bool:
    return bool(step.get("verification_valid") and step.get("verified_fingerprint")
                and step.get("verified_fingerprint") == step.get("current_fingerprint"))


def binding_for_document(issue_key: str, doc, analysis_run_id: str) -> dict:
    manifest = document_manifest(doc)
    return {"issue_key": issue_key, "document_id": doc.id,
            "version": manifest["version"], "file_hash": doc.file_hash,
            "fields_digest": digest(manifest["fields"]), "analysis_run_id": analysis_run_id}


def binding_valid(binding: dict, issue_key: str, doc) -> bool:
    expected = binding_for_document(issue_key, doc, binding.get("analysis_run_id", ""))
    return bool(binding.get("analysis_run_id") and binding == expected and
                doc.status == "extracted" and not doc.injection_warning)


def resolution_document_relevant(context: dict, doc) -> bool:
    """Minimum content gate before a reviewer may clear a resolution step.

    Passing this gate does not itself resolve anything. A professional must
    still inspect the document and explain the decision.
    """
    from app.core.charges import canonical, reference_tokens, is_release
    rid = context.get("rule_id")
    fields = context.get("fields") or {}
    if rid is None and context.get("allowed_types"):
        return doc.doc_type in context["allowed_types"]
    if rid == "R8":
        reference = canonical(fields.get("charge_registration_number"))
        if not reference:
            return False
        text = " ".join(str(f.normalized_value or "") for f in doc.extracted_fields)
        refs = reference_tokens(text)
        refs.update(canonical(f.normalized_value) for f in doc.extracted_fields if
                    f.field_name in ("discharge_reference", "mortgage_registration_number", "charge_reference"))
        return reference in refs and is_release(text)
    allowed = {
        "R1": {"RTC", "MUTATION_EXTRACT", "FAMILY_TREE"},
        "R2": {"SURVEY_SKETCH", "RTC", "PARTITION_DEED"},
        "R3": {"MUTATION_EXTRACT"}, "R4": {"SURVEY_SKETCH", "RTC", "MUTATION_EXTRACT"},
        "R5": {"MORTGAGE_DEED", "SALE_DEED", "PARTITION_DEED", "ENCUMBRANCE"},
        "R6": {"RTC", "SALE_DEED", "PARTITION_DEED"},
        "R7": {"MUTATION_EXTRACT", "SALE_DEED", "PARTITION_DEED", "RTC"},
        "R9": {"FAMILY_TREE", "RTC", "SALE_DEED"},
        "R10": {"COURT_ORDER"}, "R11": {"CONVERSION_ORDER", "GRANT_ORDER"},
        "R12": {"SURVEY_SKETCH"}, "R12G": {"SURVEY_SKETCH"},
        "R13": {"PARTITION_DEED", "FAMILY_TREE"},
        "R14": {"SALE_DEED", "PARTITION_DEED", "MUTATION_EXTRACT"},
        "R15": {"SALE_DEED", "PARTITION_DEED", "COURT_ORDER"},
    }
    if doc.doc_type not in allowed.get(rid, set()):
        return False
    target = canonical(fields.get("survey_number"))
    supplied = [canonical(f.normalized_value) for f in doc.extracted_fields if f.field_name == "survey_number"]
    return bool(target and target in supplied)
