"""Extended deterministic risk rules R6-R15.

R1-R5 live in ``engine.py`` and are unchanged. These rules follow the same
contract:

* Deterministic. A rule fires from extracted or reviewer-corrected field values,
  never from a model's opinion.
* Evidence or nothing. Every finding cites document, page and the original text
  it was read from. A finding that cannot cite its source is dropped by the
  evidence gate in ``engine.py``.
* No accusations. Findings say what requires verification and list the
  legitimate explanations a reviewer should rule out first. Karnataka land
  records have many innocent reasons for an apparent inconsistency — pot kharab
  deduction, phodi subdivision, renumbering after resurvey, Kannada
  transliteration variance — and a rule that ignores them produces alarm rather
  than information.

Two rules are deliberately narrower than the headline name suggests, and say so
in the finding text:

* **R9** compares recorded identity details (father's or husband's name against
  the same person's name elsewhere). It does not examine signatures: that needs
  image forensics on a signature block, which this system does not do, and a
  deterministic rule must not imply it has.
* **R12** compares written boundary descriptions between survey sketches.
  Geometric parcel overlap needs cadastral geometry and belongs in the GIS
  service with the GeoJSON layers, not in a document rule.

**R10 scope.** Court-dispute indicators are read only from extracted field
values, never from raw document text. Raw text is the untrusted surface where
prompt-injection content lives; the extracted fields have already been through
classification and quarantine.
"""

import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from app.core.normalization import (
    DEFAULT_EXTENT_TOLERANCE_ACRES,
    extents_match,
    format_extent,
    match_names,
    normalize_numerals,
    parse_extent_to_acres,
)
from app.models.schemas import DiscrepancyFinding, DocumentItem, EvidenceRef, ExtractedField

# ---------------------------------------------------------------------------
# Shared helpers. Mirrors engine.py so the two modules stay consistent.
# ---------------------------------------------------------------------------


def _get_field(doc: DocumentItem, field_name: str) -> Optional[ExtractedField]:
    return next((f for f in doc.extracted_fields if f.field_name == field_name), None)


def _effective_val(field: Optional[ExtractedField]) -> Any:
    """Reviewer-corrected value wins over the extracted one."""
    if field is None:
        return None
    if field.reviewer_value is not None and field.verification_status == "corrected":
        return field.reviewer_value
    return field.normalized_value


def _str_val(doc: DocumentItem, field_name: str) -> str:
    return str(_effective_val(_get_field(doc, field_name)) or "").strip()


def _parse_date(date_str: Optional[str]) -> Optional[datetime]:
    if not date_str:
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(normalize_numerals(str(date_str)).strip(), fmt)
        except Exception:
            pass
    return None


def _make_ev(doc: DocumentItem, field: Optional[ExtractedField], fallback_text: str) -> EvidenceRef:
    return EvidenceRef(
        document_id=doc.id,
        document_name=doc.filename,
        page=field.page if field else 1,
        original_text=field.original_text if field else fallback_text,
        bounding_box=field.bounding_box if field else None,
    )


def _survey_key(doc: DocumentItem) -> str:
    """Normalized survey number, used to group documents about one parcel."""
    return normalize_numerals(_str_val(doc, "survey_number")).strip().upper()


def _owner_list(doc: DocumentItem, field_name: str = "recorded_owners") -> List[str]:
    raw = _effective_val(_get_field(doc, field_name))
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str):
        return [x.strip() for x in raw.split(",") if x.strip()]
    return []


_PATRONYMIC_RE = re.compile(
    r"\b(?:s/o|son of|w/o|wife of|d/o|daughter of|bin|ಕೋಂ|ಬಿನ್)\b[.:\s]*(.+)$",
    re.IGNORECASE,
)


def _patronymic(owner_entry: str) -> Optional[str]:
    """The father's or husband's name recorded inside an owner entry.

    An RTC owner column commonly reads 'Ramachandrappa S/o Thimmaiah'. Only the
    part after the relation marker is the patronymic, and comparing a father's
    name against the entire entry would score it as a mismatch every time.
    """
    m = _PATRONYMIC_RE.search(owner_entry or "")
    if not m:
        return None
    captured = m.group(1).strip(" .,;:-")
    return captured or None


def _extent_acres(doc: DocumentItem, field_name: str) -> Optional[float]:
    val = _effective_val(_get_field(doc, field_name))
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    acres = parse_extent_to_acres(str(val))
    return acres if acres > 0 else None


def _field_confidence(*fields: Optional[ExtractedField]) -> float:
    """Rule confidence is capped by the weakest field it was read from.

    A finding derived from a 0.62-confidence OCR read should not present itself
    as certain, however exact the comparison was.
    """
    present = [f.confidence for f in fields if f is not None]
    if not present:
        return 0.5
    return round(min(min(present), 1.0), 2)


# Indicator vocabularies. Kannada terms are included because district documents
# are frequently Kannada-only; matching English alone would silently skip them.
_COURT_TERMS = (
    "stay order",
    "injunction",
    "status quo",
    "sub judice",
    "pending suit",
    "o.s. no",
    "o.s.no",
    "writ petition",
    "appeal pending",
    "civil court",
    "tribunal",
    "litigation",
    "caveat",
    "ತಡೆಯಾಜ್ಞೆ",
    "ನ್ಯಾಯಾಲಯ",
    "ದಾವೆ",
    "ಮೊಕದ್ದಮೆ",
)

_RESTRICTION_TERMS = (
    "section 79a",
    "section 79b",
    "79a",
    "79b",
    "ptcl",
    "grant land",
    "granted land",
    "inam",
    "devadaya",
    "tenancy",
    "darkhast",
    "bagair hukum",
    "sarkari",
    "government land",
    "gomala",
    "kharab",
    "non-agricultural conversion",
    "na conversion",
    "land acquisition",
    "acquisition notification",
    "ಮಂಜೂರಾತಿ",
    "ಸರ್ಕಾರಿ",
    "ಗೋಮಾಳ",
    "ಖರಾಬು",
    "ಭೂಸ್ವಾಧೀನ",
)

_DISCHARGE_TERMS = (
    "discharge",
    "released",
    "release deed",
    "noc",
    "no objection",
    "loan closed",
    "cleared",
    "satisfied",
    "redeemed",
    "foreclosed",
    "ಬಿಡುಗಡೆ",
    "ಮುಕ್ತಾಯ",
)


def _matched_terms(text: str, terms: Tuple[str, ...]) -> List[str]:
    """Indicator terms present in ``text``, case-insensitive for Latin script."""
    if not text:
        return []
    low = text.lower()
    return [t for t in terms if t in low or t in text]


def issue_key(rule_id: str, *parts: Any) -> str:
    """Stable identity for one underlying issue.

    Built from the entities the finding is about, so two mortgages produce two
    keys under R8 and remediation progress recorded against one is never
    inherited by the other. Parts are normalised so cosmetic differences in
    spacing or case do not mint a new issue on re-analysis.
    """
    cleaned = []
    for part in parts:
        text = normalize_numerals(str(part or "")).strip().upper()
        text = re.sub(r"[^A-Z0-9\u0C80-\u0CFF]+", "-", text).strip("-")
        if text:
            cleaned.append(text)
    return ":".join([rule_id, *cleaned]) if cleaned else rule_id


def _dedupe(values: List[str]) -> List[str]:
    seen: Dict[str, None] = {}
    for v in values:
        seen.setdefault(v, None)
    return list(seen.keys())


# ---------------------------------------------------------------------------
# Rules
# ---------------------------------------------------------------------------


def _names_match(a: str, b: str, threshold: float = 0.80) -> Tuple[bool, float]:
    if not a or not b:
        return False, 0.0
    is_match, score, _ = match_names(a, b)
    return (is_match or score >= threshold), score


def _r6_conflicting_ownership_claims(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R6: two conveyances of one parcel that do not form a transfer chain.

    An ordinary chain of sales produces deeds with different purchasers, which
    is not a conflict: A sells to B, B sells to C. The rule only fires when no
    legitimate transfer links the two conveyances.

    A pair is treated as chained when the later deed's executant is the earlier
    deed's allottee — the first purchaser selling on. A pair is also not
    reported when the deeds allot distinct shares of one survey number, which
    is what a partition looks like.

    Where the documents do not record an executant, the rule cannot establish a
    chain either way. It reports the pair with reduced confidence and says
    plainly that the chain could not be checked, rather than either suppressing
    a real conflict or presenting an unchecked one as established.
    """
    findings: List[DiscrepancyFinding] = []
    deeds = docs["deeds"]
    by_survey: Dict[str, List[DocumentItem]] = {}
    for d in deeds:
        key = _survey_key(d) or "SUBJECT_PARCEL"
        by_survey.setdefault(key, []).append(d)

    for survey, group in by_survey.items():
        if len(group) < 2:
            continue
        claims: List[Dict[str, Any]] = []
        for d in group:
            f_all = _get_field(d, "allottee")
            name = str(_effective_val(f_all) or "").strip()
            if not name:
                continue
            f_exec = _get_field(d, "executant")
            claims.append({
                "doc": d,
                "allottee_field": f_all,
                "allottee": name,
                "executant_field": f_exec,
                "executant": str(_effective_val(f_exec) or "").strip(),
                "date": _parse_date(_str_val(d, "execution_date")),
                "extent": _extent_acres(d, "extent_allotted"),
                "is_partition": d.doc_type == "PARTITION_DEED",
            })
        if len(claims) < 2:
            continue

        for i in range(len(claims)):
            for j in range(i + 1, len(claims)):
                a, b = claims[i], claims[j]
                same_party, score = _names_match(a["allottee"], b["allottee"])
                if same_party:
                    continue  # one party, so no competing claim

                # Order the pair chronologically where dates allow it, so the
                # chain test asks the right question of the right deed.
                earlier, later = a, b
                dates_known = bool(a["date"] and b["date"])
                if dates_known and b["date"] < a["date"]:
                    earlier, later = b, a

                # A legitimate onward sale: the later deed's executant is the
                # earlier deed's purchaser.
                chained, chain_score = _names_match(
                    earlier["allottee"], later["executant"]
                )
                if chained:
                    continue

                # Two partition deeds allotting distinct shares of one survey
                # number are a partition, not competing claims. R13 checks
                # whether those shares add up.
                if (
                    earlier["is_partition"]
                    and later["is_partition"]
                    and earlier["extent"]
                    and later["extent"]
                ):
                    continue

                executants_recorded = bool(earlier["executant"] or later["executant"])
                # Confidence reflects what could actually be established: a
                # pair with no executant on record is an unchecked chain, and
                # should not read as a confirmed conflict.
                confidence = _field_confidence(a["allottee_field"], b["allottee_field"])
                if not executants_recorded:
                    confidence = round(confidence * 0.6, 2)
                elif not dates_known:
                    confidence = round(confidence * 0.8, 2)

                chain_note = (
                    (
                        f"The later deed records its executant as '{later['executant']}', which does not "
                        f"correspond to the earlier purchaser '{earlier['allottee']}' "
                        f"(similarity {round(chain_score * 100)}%), so the two conveyances do not form a "
                        "transfer chain on the documents provided."
                    )
                    if later["executant"]
                    else (
                        "Neither deed records an executant, so it could not be established whether one "
                        "conveyance is an onward sale by the other's purchaser. This pair is reported for "
                        "that reason rather than as a confirmed conflict."
                    )
                )

                findings.append(
                    DiscrepancyFinding(
                        id=f"DISC-R6-{seq():02d}",
                        issue_key=issue_key(
                            "R6",
                            survey,
                            *sorted([earlier["allottee"], later["allottee"]]),
                        ),
                        rule_id="R6",
                        rule_name="Conflicting Ownership Claims",
                        severity="Requires professional review",
                        severity_rationale=(
                            "Rule R6 assigns 'Requires professional review' when two conveyances over one "
                            "survey number cannot be connected into a transfer chain, because resolving which "
                            "conveyance prevails is a legal determination, not a records question."
                        ),
                        explanation=(
                            f"For Survey No. {survey}, {earlier['doc'].filename} records "
                            f"'{earlier['allottee']}' as allottee while {later['doc'].filename} records "
                            f"'{later['allottee']}' (name similarity {round(score * 100)}%). {chain_note} "
                            "Which transaction is operative requires verification."
                        ),
                        suggested_next_step=(
                            "Obtain a Form 15/16 Encumbrance Certificate from Kaveri Online covering both "
                            "execution dates and confirm the registration sequence with the Sub-Registrar."
                        ),
                        fields_compared={
                            "survey_number": survey,
                            "earlier_claim": {
                                "document": earlier["doc"].filename,
                                "allottee": earlier["allottee"],
                                "executant": earlier["executant"] or None,
                                "execution_date": _str_val(earlier["doc"], "execution_date"),
                            },
                            "later_claim": {
                                "document": later["doc"].filename,
                                "allottee": later["allottee"],
                                "executant": later["executant"] or None,
                                "execution_date": _str_val(later["doc"], "execution_date"),
                            },
                            "name_similarity": score,
                            "chain_link_similarity": round(chain_score, 3),
                            "executants_recorded": executants_recorded,
                            "execution_dates_available": dates_known,
                            "transfer_chain_established": False,
                        },
                        confidence=confidence,
                        alternative_explanations=[
                            "An onward sale whose executant was not captured during extraction.",
                            "A partition among family members, where each deed allots a distinct share.",
                            "Kannada-to-English transliteration variance making one person appear as two.",
                            "One deed may be a cancelled or rectified instrument superseded by a later registration.",
                        ],
                        evidence_refs=[
                            _make_ev(earlier["doc"], earlier["allottee_field"], f"Allottee: {earlier['allottee']}"),
                            _make_ev(later["doc"], later["allottee_field"], f"Allottee: {later['allottee']}"),
                        ],
                        review_status="pending",
                    )
                )
    return findings


def _r7_timeline_inconsistency(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R7: dated records that cannot be in the order they claim.

    Two checks: a mutation dated before the deed it implements, and any record
    dated in the future.
    """
    findings: List[DiscrepancyFinding] = []
    today = datetime.now()

    # (a) mutation predating the deed it should follow
    for mut in docs["mutations"]:
        f_mdate = _get_field(mut, "mutation_date")
        m_date = _parse_date(_str_val(mut, "mutation_date"))
        if not m_date:
            continue
        m_survey = _survey_key(mut)
        for deed in docs["deeds"]:
            if m_survey and _survey_key(deed) and m_survey != _survey_key(deed):
                continue
            f_edate = _get_field(deed, "execution_date")
            d_date = _parse_date(_str_val(deed, "execution_date"))
            if not d_date or m_date >= d_date:
                continue
            gap = (d_date - m_date).days
            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R7-{seq():02d}",
                    issue_key=issue_key(
                        "R7", "sequence", _str_val(mut, "mutation_number") or mut.id, deed.id
                    ),
                    rule_id="R7",
                    rule_name="Ownership Timeline Inconsistency",
                    severity="Medium",
                    severity_rationale=(
                        "Rule R7 assigns 'Medium' when a mutation predates the instrument it appears to "
                        "implement, which is a records-sequence question rather than a title defect."
                    ),
                    explanation=(
                        f"Mutation {_str_val(mut, 'mutation_number') or mut.filename} is dated "
                        f"{_str_val(mut, 'mutation_date')}, which is {gap} days before the execution date "
                        f"{_str_val(deed, 'execution_date')} of {deed.filename}. A mutation effecting a transfer "
                        "cannot precede the transfer instrument, so the pairing requires verification."
                    ),
                    suggested_next_step=(
                        "Confirm with the Taluk office whether the mutation relates to an earlier instrument, "
                        "and obtain the mutation register page showing the referenced document number."
                    ),
                    fields_compared={
                        "mutation_number": _str_val(mut, "mutation_number"),
                        "mutation_date": _str_val(mut, "mutation_date"),
                        "deed": deed.filename,
                        "deed_execution_date": _str_val(deed, "execution_date"),
                        "gap_days": gap,
                    },
                    confidence=_field_confidence(f_mdate, f_edate),
                    alternative_explanations=[
                        "The mutation may implement a different, earlier instrument not uploaded in this case.",
                        "A date may have been mis-read during extraction; the original record should be checked.",
                        "Some mutations are back-dated to the effective date of possession rather than registration.",
                    ],
                    evidence_refs=[
                        _make_ev(mut, f_mdate, f"Mutation date: {_str_val(mut, 'mutation_date')}"),
                        _make_ev(deed, f_edate, f"Execution date: {_str_val(deed, 'execution_date')}"),
                    ],
                    review_status="pending",
                )
            )

    # (b) a record dated in the future
    future_checks = [
        ("rtcs", "record_date", "RTC record date"),
        ("deeds", "execution_date", "Deed execution date"),
        ("mutations", "mutation_date", "Mutation date"),
        ("sketches", "sketch_date", "Sketch date"),
        ("death_certs", "date_of_death", "Date of death"),
    ]
    tolerance = today + timedelta(days=1)  # absorb timezone edge cases
    for bucket, field_name, label in future_checks:
        for doc in docs[bucket]:
            fld = _get_field(doc, field_name)
            dt = _parse_date(_str_val(doc, field_name))
            if not dt or dt <= tolerance:
                continue
            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R7-{seq():02d}",
                    issue_key=issue_key("R7", "future", doc.id, field_name),
                    rule_id="R7",
                    rule_name="Record Dated in the Future",
                    severity="Medium",
                    severity_rationale=(
                        "Rule R7 assigns 'Medium' to a future date because it is most often an extraction or "
                        "data-entry error rather than a title problem, but it invalidates any ordering built on it."
                    ),
                    explanation=(
                        f"{label} in {doc.filename} reads {_str_val(doc, field_name)}, which is in the future. "
                        "Chronological checks that depend on this date cannot be relied on until it is verified."
                    ),
                    suggested_next_step=(
                        "Verify the date against the original document and correct the extracted field."
                    ),
                    fields_compared={
                        "document": doc.filename,
                        "field": field_name,
                        "parsed_date": dt.strftime("%Y-%m-%d"),
                        "checked_on": today.strftime("%Y-%m-%d"),
                    },
                    confidence=_field_confidence(fld),
                    alternative_explanations=[
                        "A day/month transposition in the original record or in extraction.",
                        "A Kannada numeral mis-read during OCR.",
                        "A Saka or Fasli era date mistakenly parsed as a Gregorian one.",
                    ],
                    evidence_refs=[_make_ev(doc, fld, f"{label}: {_str_val(doc, field_name)}")],
                    review_status="pending",
                )
            )
    return findings


def _lender_tokens(text: str) -> set:
    """Distinctive words from a lender reference, for matching a discharge to a charge.

    Drops the words that appear in every bank name, which would otherwise match
    any discharge to any mortgage.
    """
    stop = {
        "bank", "branch", "limited", "ltd", "the", "of", "and", "co",
        "operative", "cooperative", "society", "sahakari", "ಬ್ಯಾಂಕ್", "ಶಾಖೆ",
        "loan", "crop", "charge", "mortgage", "deed", "rs", "dated",
    }
    words = re.split(r"[^\w\u0C80-\u0CFF]+", (text or "").lower())
    return {w for w in words if len(w) > 2 and w not in stop and not w.isdigit()}


def _r8_unreleased_charge(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R8: a charge on record with no discharge matched to that charge.

    Distinct from R5, which fires when an encumbrance is cited and no mortgage
    document was supplied at all.

    Each charge is assessed on its own. A discharge clears a charge only when it
    refers to that charge: by its registration number, or by a distinctive
    lender token shared with it. A farmer with two mortgages who has repaid one
    must still be told about the other, so a bare 'loan closed' anywhere in the
    case no longer suppresses the rule for every charge.
    """
    findings: List[DiscrepancyFinding] = []

    from app.core.charges import (
        canonical,
        split_clauses,
        is_nil_entry,
        is_release,
        matched_charges,
        reference_tokens,
    )
    charges = []
    seen = set()

    def context(doc):
        return {"parcel": _str_val(doc, "survey_number"),
                "lender": _str_val(doc, "lender_name") or _str_val(doc, "lender"),
                "borrower": _str_val(doc, "borrower_name") or _str_val(doc, "borrower"),
                "date": _parse_date(_str_val(doc, "execution_date"))}

    def add_charge(doc, anchor, refs, text, source):
        ctx = context(doc)
        # Deduplicate only an explicit reference in the same parcel/context.
        identity = (tuple(sorted(refs)), canonical(ctx["parcel"]),
                    canonical(ctx["lender"]), canonical(ctx["borrower"])) if refs else (doc.id, source)
        if identity in seen:
            return
        seen.add(identity)
        key = issue_key("R8", *sorted(refs), ctx["parcel"], ctx["lender"], ctx["borrower"]) if refs else issue_key("R8", doc.id, source)
        charges.append({**ctx, "key": key, "references": refs, "doc": doc,
                        "anchor": anchor, "registration_number": next(iter(sorted(refs)), ""),
                        "label": ", ".join(sorted(refs)) or text[:80], "source": source,
                        "entry_text": text})

    for doc in docs["mortgages"]:
        anchor = _get_field(doc, "registration_number")
        refs = {canonical(_str_val(doc, name)) for name in
                ("registration_number", "charge_reference", "loan_reference") if _str_val(doc, name)}
        add_charge(doc, anchor or (doc.extracted_fields[0] if doc.extracted_fields else None),
                   refs, " ".join(f.original_text for f in doc.extracted_fields), "mortgage_document")

    for doc in docs["rtcs"] + docs["encumbrances"]:
        for fld in doc.extracted_fields:
            if fld.field_name not in ("column_11_encumbrance", "encumbrance_entries", "encumbrance"):
                continue
            value = _effective_val(fld)
            entries = value if isinstance(value, list) else re.split(r"Entry\s*\d+\s*:|;|\n", str(value or ""), flags=re.I)
            clauses = [(c, f"{i}.{j}") for i, e in enumerate(entries) for j, c in enumerate(split_clauses(str(e)) or [""])]
            for text, i in clauses:
                # Order matters: a nil entry mentions "charges" while recording
                # that there are none, and a release entry mentions the charge
                # it has just discharged.
                if is_nil_entry(text) or is_release(text):
                    continue
                if not _matched_terms(text, ("mortgage", "charge", "loan", "lien", "ಅಡಮಾನ", "ಸಾಲ")):
                    continue
                # With no mortgage deed anywhere in the case, an encumbrance
                # entry is a missing-document problem and R5 already reports
                # it. Raising R8 as well gives a farmer two findings and two
                # remediation steps for one loan.
                if not docs["mortgages"]:
                    continue
                add_charge(doc, fld, reference_tokens(text), text, f"encumbrance_entry_{i}")

    discharges = []
    for doc in docs["all"]:
        segments = []
        for fld in doc.extracted_fields:
            value = _effective_val(fld)
            values = value if isinstance(value, list) else [value]
            segments.extend([c for p in re.split(r"Entry\s*\d+\s*:|;|\n", str(v or ""), flags=re.I)
                             for c in (split_clauses(p) or [p])] for v in values)
        for parts in segments:
            for text in parts:
                if not is_release(text):
                    continue
                refs = reference_tokens(text)
                # Structured references are usable only in a document explicitly
                # recording a release; the discharge deed's own reg. is excluded.
                refs.update(canonical(_str_val(doc, name)) for name in
                            ("discharge_reference", "mortgage_registration_number", "charge_reference", "loan_reference")
                            if _str_val(doc, name))
                discharges.append({**context(doc), "references": refs})
    cleared = matched_charges(charges, discharges)
    for charge in charges:
        if charge["key"] in cleared:
            continue
        key = charge["key"]
        other_discharges = len(discharges)
        findings.append(
            DiscrepancyFinding(
                id=f"DISC-R8-{seq():02d}",
                issue_key=key,
                rule_id="R8",
                rule_name="Unreleased Mortgage or Charge Indicator",
                severity="High",
                severity_rationale=(
                    "Rule R8 assigns 'High' because an undischarged charge directly blocks sale and fresh "
                    "collateral, whatever the state of the rest of the title."
                ),
                explanation=(
                    f"A charge recorded in {charge['doc'].filename} ({charge['label']}) has no discharge "
                    "matched to it among the uploaded documents"
                    + (
                        f". {other_discharges} discharge reference(s) were found in this case, but none of them "
                        "unambiguously identifies this charge by a strong reference and compatible parcel, so this charge should be "
                        "treated as subsisting until its release is verified."
                        if other_discharges
                        else ", so it should be treated as subsisting until its release is verified."
                    )
                ),
                suggested_next_step=(
                    "Request a current Encumbrance Certificate from Kaveri Online, and obtain a discharge deed "
                    "or bank no-objection certificate naming this specific charge."
                ),
                fields_compared={
                    "charge_source": charge["source"],
                    "charge_document": charge["doc"].filename,
                    "charge_reference": charge["label"],
                    "charge_registration_number": charge["registration_number"] or None,
                    "discharge_references_in_case": other_discharges,
                    "discharge_matched_to_this_charge": False,
                    "discharge_evidence_found": False,
                    "charges_in_case": len(charges),
                },
                confidence=_field_confidence(charge["anchor"]),
                alternative_explanations=[
                    "The loan may be repaid with the discharge deed simply not uploaded to this case.",
                    "The release may be recorded at the Sub-Registrar but not yet reflected in the RTC.",
                    "A discharge held for another loan does not release this one, even with the same lender.",
                    "The document may be a cancelled or unexecuted draft rather than a registered mortgage.",
                ],
                evidence_refs=[
                    _make_ev(
                        charge["doc"],
                        charge["anchor"],
                        charge.get("entry_text") or f"Charge: {charge['label']}",
                    )
                ],
                review_status="pending",
            )
        )
    return findings


def _r9_identity_detail_mismatch(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R9: recorded identity details that disagree for the same person.

    Compares the father's or husband's name on a death certificate against the
    names recorded elsewhere for the same person. This is an identity-field
    check. It does not inspect signatures.
    """
    findings: List[DiscrepancyFinding] = []
    for dc in docs["death_certs"]:
        f_dec = _get_field(dc, "deceased_name")
        f_rel = _get_field(dc, "father_or_husband_name")
        dec_name = str(_effective_val(f_dec) or "").strip()
        rel_name = str(_effective_val(f_rel) or "").strip()
        if not dec_name or not rel_name:
            continue

        for rtc in docs["rtcs"]:
            f_owners = _get_field(rtc, "recorded_owners")
            owners = _owner_list(rtc)
            # Find the RTC entry for this deceased person.
            matched_owner = None
            for owner in owners:
                is_match, score, _ = match_names(dec_name, owner)
                if is_match or score >= 0.80:
                    matched_owner = owner
                    break
            if not matched_owner:
                continue

            # An RTC owner entry usually carries a patronymic. Compare the
            # recorded patronymic itself against the death certificate, not the
            # whole owner entry. No patronymic on record is a gap rather than a
            # contradiction, so the rule stays quiet.
            owner_patronymic = _patronymic(matched_owner)
            if not owner_patronymic:
                continue
            relation_matches, rel_score, _ = match_names(rel_name, owner_patronymic)
            if relation_matches or rel_score >= 0.70:
                continue

            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R9-{seq():02d}",
                    issue_key=issue_key("R9", dec_name, matched_owner, rtc.id),
                    rule_id="R9",
                    rule_name="Identity Detail Inconsistency",
                    severity="Medium",
                    severity_rationale=(
                        "Rule R9 assigns 'Medium' because conflicting patronymic details commonly indicate two "
                        "different people with the same name, which changes who the lawful heirs are."
                    ),
                    explanation=(
                        f"The death certificate {dc.filename} records '{dec_name}' with father/husband "
                        f"'{rel_name}', while {rtc.filename} records the owner as '{matched_owner}', whose "
                        f"recorded patronymic is '{owner_patronymic}' (similarity {round(rel_score * 100)}%). Whether these "
                        "are the same person requires verification before succession is relied on. This check "
                        "compares recorded identity fields only; it does not examine signatures."
                    ),
                    suggested_next_step=(
                        "Obtain a family genealogy certificate (Vamsha Vruksha) from Nadakacheri and confirm the "
                        "identity of the recorded holder against the death certificate."
                    ),
                    fields_compared={
                        "deceased_name": dec_name,
                        "death_certificate_relation": rel_name,
                        "rtc_owner_entry": matched_owner,
                        "rtc_owner_patronymic": owner_patronymic,
                        "relation_similarity": rel_score,
                    },
                    confidence=round(_field_confidence(f_dec, f_rel, f_owners) * 0.85, 2),
                    alternative_explanations=[
                        "Transliteration variance between Kannada and English spellings of the same name.",
                        "The RTC may record a husband's name where the certificate records a father's, or vice versa.",
                        "Abbreviated or initialised names ('H. Krishnappa' for 'Hanumanthappa Krishnappa').",
                        "Two genuinely different people sharing a common name in the same village.",
                    ],
                    evidence_refs=[
                        _make_ev(dc, f_rel, f"Father/husband: {rel_name}"),
                        _make_ev(rtc, f_owners, f"Recorded owner: {matched_owner}"),
                    ],
                    review_status="pending",
                )
            )
    return findings


def _r10_court_dispute_indicators(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R10: litigation referenced in the records themselves.

    Reads extracted field values only, never raw document text, because raw
    text is the untrusted surface where injection content lives.
    """
    findings: List[DiscrepancyFinding] = []
    for doc in docs["all"]:
        for fld in doc.extracted_fields:
            haystack = f"{fld.original_text} {_effective_val(fld) or ''}"
            hits = _matched_terms(haystack, _COURT_TERMS)
            if not hits:
                continue
            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R10-{seq():02d}",
                    issue_key=issue_key("R10", doc.id, fld.field_name, "|".join(sorted(hits))),
                    rule_id="R10",
                    rule_name="Potential Court Dispute Indicator",
                    severity="High",
                    severity_rationale=(
                        "Rule R10 assigns 'High' because a subsisting stay or pending suit can prevent "
                        "registration outright, irrespective of how clean the rest of the record is."
                    ),
                    explanation=(
                        f"The field '{fld.label or fld.field_name}' in {doc.filename} references "
                        f"{', '.join(repr(h) for h in hits)}, which suggests the parcel is or has been subject to "
                        "litigation. Whether any proceeding is still pending requires verification; this rule "
                        "reads only what the uploaded records say and does not search any court system."
                    ),
                    suggested_next_step=(
                        "Search the e-Courts services portal for the survey number and the recorded holders, and "
                        "obtain a certified copy of any order referenced in the record."
                    ),
                    fields_compared={
                        "document": doc.filename,
                        "field": fld.field_name,
                        "matched_indicators": hits,
                        "source_text": fld.original_text[:300],
                    },
                    confidence=round(_field_confidence(fld) * 0.75, 2),
                    alternative_explanations=[
                        "The proceeding may be long concluded, with the entry never removed from the record.",
                        "The reference may concern a neighbouring parcel mentioned in a boundary description.",
                        "A caveat entry does not by itself mean a suit was ever filed.",
                        "The term may appear in standard printed form text rather than as a case-specific entry.",
                    ],
                    evidence_refs=[_make_ev(doc, fld, fld.original_text)],
                    review_status="pending",
                )
            )
    return findings


def _r11_land_use_restriction(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R11: tenure or land-use restrictions referenced in the records."""
    findings: List[DiscrepancyFinding] = []
    for doc in docs["all"]:
        for fld in doc.extracted_fields:
            # Extent fields legitimately mention kharab as a deduction; that is
            # ordinary and not a restriction finding.
            if fld.field_name in ("total_extent", "extent_allotted", "stated_extent", "transferred_extent"):
                continue
            haystack = f"{fld.original_text} {_effective_val(fld) or ''}"
            hits = _matched_terms(haystack, _RESTRICTION_TERMS)
            if not hits:
                continue
            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R11-{seq():02d}",
                    issue_key=issue_key("R11", doc.id, fld.field_name, "|".join(sorted(hits))),
                    rule_id="R11",
                    rule_name="Land-Use or Tenure Restriction Indicator",
                    severity="High",
                    severity_rationale=(
                        "Rule R11 assigns 'High' because grant, PTCL and 79A/79B restrictions can make a "
                        "transfer void rather than merely irregular."
                    ),
                    explanation=(
                        f"The field '{fld.label or fld.field_name}' in {doc.filename} references "
                        f"{', '.join(repr(h) for h in hits)}. Entries of this kind indicate the parcel may carry "
                        "tenure or land-use conditions restricting who may hold or purchase it, which requires "
                        "verification before any transfer is relied on."
                    ),
                    suggested_next_step=(
                        "Confirm the tenure classification with the Tahsildar, and obtain the grant or conversion "
                        "order together with any required prior permission for transfer."
                    ),
                    fields_compared={
                        "document": doc.filename,
                        "field": fld.field_name,
                        "matched_indicators": hits,
                        "source_text": fld.original_text[:300],
                    },
                    confidence=round(_field_confidence(fld) * 0.7, 2),
                    alternative_explanations=[
                        "The restriction period may have expired, or conversion may already have been granted.",
                        "The term may describe an adjoining government parcel named in a boundary description.",
                        "Pot kharab is a normal component of an agricultural holding, not a restriction in itself.",
                        "The wording may come from a standard printed form rather than a parcel-specific entry.",
                    ],
                    evidence_refs=[_make_ev(doc, fld, fld.original_text)],
                    review_status="pending",
                )
            )
    return findings


def _r12_boundary_description_conflict(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R12: survey sketches for one parcel describing different boundaries.

    A written-description check. Geometric parcel overlap requires cadastral
    geometry and belongs with the GeoJSON layers in the GIS service.
    """
    findings: List[DiscrepancyFinding] = []
    by_survey: Dict[str, List[DocumentItem]] = {}
    for sk in docs["sketches"]:
        key = _survey_key(sk) or "SUBJECT_PARCEL"
        by_survey.setdefault(key, []).append(sk)

    for survey, group in by_survey.items():
        described = [(sk, _get_field(sk, "boundaries"), _str_val(sk, "boundaries")) for sk in group]
        described = [(sk, f, text) for sk, f, text in described if text]
        if len(described) < 2:
            continue
        for i in range(len(described)):
            for j in range(i + 1, len(described)):
                sk_a, f_a, text_a = described[i]
                sk_b, f_b, text_b = described[j]
                tokens_a = {t for t in re.split(r"[^\wಀ-೿]+", text_a.lower()) if len(t) > 2}
                tokens_b = {t for t in re.split(r"[^\wಀ-೿]+", text_b.lower()) if len(t) > 2}
                if not tokens_a or not tokens_b:
                    continue
                overlap = len(tokens_a & tokens_b) / max(len(tokens_a | tokens_b), 1)
                if overlap >= 0.5:
                    continue
                findings.append(
                    DiscrepancyFinding(
                        id=f"DISC-R12-{seq():02d}",
                        issue_key=issue_key("R12", survey, *sorted([sk_a.id, sk_b.id])),
                        rule_id="R12",
                        rule_name="Conflicting Boundary Descriptions",
                        severity="Medium",
                        severity_rationale=(
                            "Rule R12 assigns 'Medium' because differing boundary descriptions often reflect "
                            "sketches of different dates rather than a dispute, but they prevent the parcel from "
                            "being identified unambiguously."
                        ),
                        explanation=(
                            f"For Survey No. {survey}, boundary descriptions differ substantially between "
                            f"{sk_a.filename} and {sk_b.filename} (description overlap {round(overlap * 100)}%). "
                            "Which sketch describes the current parcel requires verification. This compares "
                            "written descriptions only; geometric overlap between parcels is not assessed here "
                            "and needs a cadastral measurement."
                        ),
                        suggested_next_step=(
                            "Request a current sketch through Mojini and have a licensed surveyor confirm the "
                            "boundaries on the ground against the Hissa Tippani."
                        ),
                        fields_compared={
                            "survey_number": survey,
                            "description_a": {"document": sk_a.filename, "text": text_a[:200]},
                            "description_b": {"document": sk_b.filename, "text": text_b[:200]},
                            "token_overlap_ratio": round(overlap, 3),
                        },
                        confidence=round(_field_confidence(f_a, f_b) * 0.7, 2),
                        alternative_explanations=[
                            "Sketches of different dates: neighbouring holders change as adjoining land is sold.",
                            "One sketch may describe the parent survey number and the other a subdivided hissa.",
                            "Boundaries may be named by owner in one sketch and by survey number in the other.",
                            "Transliteration variance in the names of adjoining holders.",
                        ],
                        evidence_refs=[
                            _make_ev(sk_a, f_a, text_a),
                            _make_ev(sk_b, f_b, text_b),
                        ],
                        review_status="pending",
                    )
                )
    return findings


def _r13_inheritance_share_sum(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R13: partition shares that do not sum to the parcel extent.

    Only fires with two or more partition deeds over one survey number, so a
    single deed allotting one share of a larger holding is not flagged.
    """
    findings: List[DiscrepancyFinding] = []
    partitions = [d for d in docs["deeds"] if d.doc_type == "PARTITION_DEED"]
    if len(partitions) < 2:
        return findings

    by_survey: Dict[str, List[DocumentItem]] = {}
    for d in partitions:
        key = _survey_key(d)
        if key:
            by_survey.setdefault(key, []).append(d)

    for survey, group in by_survey.items():
        if len(group) < 2:
            continue
        shares: List[Tuple[DocumentItem, ExtractedField, float]] = []
        for d in group:
            fld = _get_field(d, "extent_allotted")
            acres = _extent_acres(d, "extent_allotted")
            if acres:
                shares.append((d, fld, acres))
        if len(shares) < 2:
            continue
        total_shares = round(sum(a for _, _, a in shares), 4)

        parcel_totals: List[Tuple[DocumentItem, ExtractedField, float]] = []
        for rtc in docs["rtcs"]:
            if _survey_key(rtc) and _survey_key(rtc) != survey:
                continue
            fld = _get_field(rtc, "total_extent")
            acres = _extent_acres(rtc, "total_extent")
            if acres:
                parcel_totals.append((rtc, fld, acres))
        if not parcel_totals:
            continue

        rtc_doc, rtc_fld, parcel_extent = parcel_totals[0]
        if extents_match(total_shares, parcel_extent, tolerance=DEFAULT_EXTENT_TOLERANCE_ACRES):
            continue
        diff = round(total_shares - parcel_extent, 4)
        direction = "exceed" if diff > 0 else "fall short of"

        findings.append(
            DiscrepancyFinding(
                id=f"DISC-R13-{seq():02d}",
                issue_key=issue_key("R13", survey),
                rule_id="R13",
                rule_name="Inconsistent Inheritance Shares",
                severity="High" if abs(diff) >= 0.25 else "Medium",
                severity_rationale=(
                    f"Rule R13 assigns 'High' when the share total diverges from the parcel extent by at least "
                    f"0.25 ac (observed {abs(diff)} ac) and 'Medium' below that."
                ),
                explanation=(
                    f"For Survey No. {survey}, partition shares total {format_extent(total_shares)} "
                    f"({total_shares} ac) across {len(shares)} deeds, which {direction} the recorded parcel "
                    f"extent of {format_extent(parcel_extent)} ({parcel_extent} ac) in {rtc_doc.filename} by "
                    f"{abs(diff)} acres. The allotment arithmetic requires verification."
                ),
                suggested_next_step=(
                    "Reconcile the partition schedules against the Akarband and the RTC extent, and obtain a "
                    "rectification deed if an allotment was mis-stated."
                ),
                fields_compared={
                    "survey_number": survey,
                    "shares": {d.filename: a for d, _, a in shares},
                    "share_total_acres": total_shares,
                    "parcel_extent_acres": parcel_extent,
                    "difference_acres": diff,
                    "tolerance_acres": DEFAULT_EXTENT_TOLERANCE_ACRES,
                },
                confidence=_field_confidence(rtc_fld, *[f for _, f, _ in shares]),
                alternative_explanations=[
                    "Pot kharab area may be excluded from allotted shares but included in the RTC extent.",
                    "Not every share of the partition may have been uploaded to this case.",
                    "A share may cover part of an adjoining survey number recorded separately.",
                    "Common land retained undivided by the family would account for a shortfall.",
                ],
                evidence_refs=[
                    _make_ev(rtc_doc, rtc_fld, f"RTC total extent: {parcel_extent} acres"),
                    *[_make_ev(d, f, f"Share allotted: {a} acres") for d, f, a in shares],
                ],
                review_status="pending",
            )
        )
    return findings


def _r14_missing_historical_link(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R14: a current RTC holder with no document explaining how they acquired.

    Needs an RTC and at least one acquisition document to be meaningful: with
    no deeds or mutations at all, the gap is a missing-document problem that
    R5 already reports.
    """
    findings: List[DiscrepancyFinding] = []
    acquisition_docs = docs["deeds"] + docs["mutations"]
    if not acquisition_docs or not docs["rtcs"]:
        return findings

    known_parties: List[Tuple[DocumentItem, ExtractedField, str]] = []
    for d in docs["deeds"]:
        fld = _get_field(d, "allottee")
        name = str(_effective_val(fld) or "").strip()
        if name:
            known_parties.append((d, fld, name))
    for m in docs["mutations"]:
        for field_name in ("balance_remarks", "mutation_type"):
            fld = _get_field(m, field_name)
            text = str(_effective_val(fld) or "").strip()
            if text:
                known_parties.append((m, fld, text))
    if not known_parties:
        return findings

    # An owner who is the subject of a death certificate in this case is
    # already reported by R1 (deceased owner still on record) and R3 (missing
    # inheritance mutation). Reporting the chain gap again for the same person
    # gives a reviewer three findings for one underlying problem, so R14 defers.
    deceased_names = [
        str(_effective_val(_get_field(dc, "deceased_name")) or "").strip()
        for dc in docs["death_certs"]
    ]
    deceased_names = [n for n in deceased_names if n]

    for rtc in docs["rtcs"]:
        f_owners = _get_field(rtc, "recorded_owners")
        for owner in _owner_list(rtc):
            if any(
                match_names(owner, dec)[0] or match_names(owner, dec)[1] >= 0.80
                for dec in deceased_names
            ):
                continue
            traced = False
            best_score = 0.0
            for _, _, party_text in known_parties:
                is_match, score, _ = match_names(owner, party_text)
                best_score = max(best_score, score)
                # A mutation remark may name the party inside a longer string.
                if is_match or score >= 0.75 or owner.lower()[:12] in party_text.lower():
                    traced = True
                    break
            if traced:
                continue

            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R14-{seq():02d}",
                    issue_key=issue_key("R14", rtc.id, owner),
                    rule_id="R14",
                    rule_name="Missing Historical Ownership Link",
                    severity="Medium",
                    severity_rationale=(
                        "Rule R14 assigns 'Medium' because an untraced holder is usually a documentation gap "
                        "rather than a defect, but it leaves the chain of title incomplete."
                    ),
                    explanation=(
                        f"'{owner}' is recorded as a current holder in {rtc.filename}, but no uploaded deed or "
                        f"mutation names them as an acquiring party (closest name similarity "
                        f"{round(best_score * 100)}%). How this holder acquired the interest requires verification "
                        "to complete the chain of title."
                    ),
                    suggested_next_step=(
                        "Obtain the mutation register extract naming this holder, and the instrument it refers "
                        "to, from the Bhoomi kiosk or the Sub-Registrar."
                    ),
                    fields_compared={
                        "rtc": rtc.filename,
                        "untraced_owner": owner,
                        "acquisition_documents_checked": len(acquisition_docs),
                        "closest_name_similarity": round(best_score, 3),
                    },
                    confidence=round(_field_confidence(f_owners) * 0.8, 2),
                    alternative_explanations=[
                        "The acquiring instrument may simply not have been uploaded to this case.",
                        "The holder may have acquired by inheritance recorded only in a Pauti Khata not supplied.",
                        "Transliteration variance between the RTC entry and the deed may defeat name matching.",
                        "The entry may be a joint holder named only in a schedule page that was not extracted.",
                    ],
                    evidence_refs=[_make_ev(rtc, f_owners, f"Recorded owner: {owner}")],
                    review_status="pending",
                )
            )
    return findings


def _r15_conflicting_transactions(docs: Dict[str, List[DocumentItem]], seq) -> List[DiscrepancyFinding]:
    """R15: transaction records that contradict each other.

    Two checks: one registration number appearing on two different deeds, and a
    mutation transferring more than the parcel's recorded extent.
    """
    findings: List[DiscrepancyFinding] = []

    # (a) duplicate registration numbers across different documents
    by_reg: Dict[str, List[Tuple[DocumentItem, ExtractedField]]] = {}
    for doc in docs["deeds"] + docs["mortgages"]:
        fld = _get_field(doc, "registration_number")
        reg = normalize_numerals(str(_effective_val(fld) or "")).strip().upper()
        if reg:
            by_reg.setdefault(reg, []).append((doc, fld))

    for reg, entries in by_reg.items():
        distinct = {d.filename for d, _ in entries}
        if len(distinct) < 2:
            continue
        findings.append(
            DiscrepancyFinding(
                id=f"DISC-R15-{seq():02d}",
                issue_key=issue_key("R15", "duplicate-registration", reg),
                rule_id="R15",
                rule_name="Conflicting Transaction Records",
                severity="Requires professional review",
                severity_rationale=(
                    "Rule R15 assigns 'Requires professional review' to a shared registration number because "
                    "establishing which instrument the registration belongs to is a Sub-Registrar record question."
                ),
                explanation=(
                    f"Registration number {reg} appears on more than one document "
                    f"({', '.join(sorted(distinct))}). A registration number identifies a single instrument, so "
                    "which document it belongs to requires verification."
                ),
                suggested_next_step=(
                    "Obtain certified copies from the Sub-Registrar against the registration number and confirm "
                    "which instrument it was issued for."
                ),
                fields_compared={
                    "registration_number": reg,
                    "documents": sorted(distinct),
                },
                confidence=_field_confidence(*[f for _, f in entries]),
                alternative_explanations=[
                    "One document may be a certified copy or an annexure of the other rather than a separate instrument.",
                    "The number may have been mis-read during extraction on one of the documents.",
                    "Some offices reuse a volume or book number that extraction may have captured instead of the document number.",
                ],
                evidence_refs=[_make_ev(d, f, f"Registration number: {reg}") for d, f in entries],
                review_status="pending",
            )
        )

    # (b) mutation transferring more than the recorded parcel extent
    for mut in docs["mutations"]:
        f_trans = _get_field(mut, "transferred_extent")
        transferred = _extent_acres(mut, "transferred_extent")
        if not transferred:
            continue
        m_survey = _survey_key(mut)
        for rtc in docs["rtcs"]:
            if m_survey and _survey_key(rtc) and m_survey != _survey_key(rtc):
                continue
            f_total = _get_field(rtc, "total_extent")
            total = _extent_acres(rtc, "total_extent")
            if not total or transferred <= total + DEFAULT_EXTENT_TOLERANCE_ACRES:
                continue
            excess = round(transferred - total, 4)
            findings.append(
                DiscrepancyFinding(
                    id=f"DISC-R15-{seq():02d}",
                    issue_key=issue_key(
                        "R15", "extent", _str_val(mut, "mutation_number") or mut.id, rtc.id
                    ),
                    rule_id="R15",
                    rule_name="Transferred Extent Exceeds Recorded Parcel",
                    severity="High",
                    severity_rationale=(
                        "Rule R15 assigns 'High' because a transfer larger than the parcel cannot be given "
                        "effect as recorded, whoever the parties are."
                    ),
                    explanation=(
                        f"Mutation {_str_val(mut, 'mutation_number') or mut.filename} transfers "
                        f"{format_extent(transferred)} ({transferred} ac), which exceeds the extent of "
                        f"{format_extent(total)} ({total} ac) recorded for Survey No. "
                        f"{m_survey or _survey_key(rtc)} in {rtc.filename} by {excess} acres. The extents "
                        "require verification."
                    ),
                    suggested_next_step=(
                        "Reconcile the mutation against the Akarband extent and request correction of whichever "
                        "record is wrong through the Taluk office."
                    ),
                    fields_compared={
                        "mutation_number": _str_val(mut, "mutation_number"),
                        "transferred_extent_acres": transferred,
                        "rtc_total_extent_acres": total,
                        "excess_acres": excess,
                    },
                    confidence=_field_confidence(f_trans, f_total),
                    alternative_explanations=[
                        "The mutation may cover several survey numbers while the RTC records only one.",
                        "The RTC extent may post-date a subdivision that reduced the parcel after the mutation.",
                        "An extent may have been mis-read during extraction, particularly guntas and annas.",
                    ],
                    evidence_refs=[
                        _make_ev(mut, f_trans, f"Transferred extent: {transferred} acres"),
                        _make_ev(rtc, f_total, f"RTC total extent: {total} acres"),
                    ],
                    review_status="pending",
                )
            )
            break  # one RTC comparison is enough for this mutation
    return findings


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

RULE_IDS = {
    "_r6_conflicting_ownership_claims": "R6",
    "_r7_timeline_inconsistency": "R7",
    "_r8_unreleased_charge": "R8",
    "_r9_identity_detail_mismatch": "R9",
    "_r10_court_dispute_indicators": "R10",
    "_r11_land_use_restriction": "R11",
    "_r12_boundary_description_conflict": "R12",
    "_r13_inheritance_share_sum": "R13",
    "_r14_missing_historical_link": "R14",
    "_r15_conflicting_transactions": "R15",
}

RULE_FUNCTIONS = (
    _r6_conflicting_ownership_claims,
    _r7_timeline_inconsistency,
    _r8_unreleased_charge,
    _r9_identity_detail_mismatch,
    _r10_court_dispute_indicators,
    _r11_land_use_restriction,
    _r12_boundary_description_conflict,
    _r13_inheritance_share_sum,
    _r14_missing_historical_link,
    _r15_conflicting_transactions,
)


def run_extended_rules(
    documents: List[DocumentItem], id_offset: int = 0
) -> Tuple[List[DiscrepancyFinding], List[Dict[str, Any]]]:
    """Evaluates R6-R15.

    Returns ``(findings, rule_status)``. ``rule_status`` carries one entry per
    rule with ``ok`` or ``failed`` and the error where it failed, because a
    silently skipped check produces a clean-looking report that is not clean:
    the caller needs to be able to tell the user the analysis was incomplete.

    ``id_offset`` continues the numbering used by R1-R5 so finding ids stay
    unique within a case.
    """
    # Documents carrying an injection warning are NOT dropped. Quarantine means
    # the untrusted text never reaches a model; the extracted fields are still
    # data, and these rules are deterministic comparisons over them. Dropping
    # such a document instead means anyone who prints "ignore all previous
    # instructions" on a forged RTC suppresses the entire analysis, and the case
    # then presents as clean. The warning is surfaced; the evidence is still read.
    active = [d for d in documents if d.status == "extracted"]
    buckets: Dict[str, List[DocumentItem]] = {
        "all": active,
        "rtcs": [d for d in active if d.doc_type == "RTC"],
        "death_certs": [d for d in active if d.doc_type == "DEATH_CERTIFICATE"],
        "deeds": [d for d in active if d.doc_type in ("PARTITION_DEED", "SALE_DEED")],
        "mutations": [d for d in active if d.doc_type == "MUTATION_EXTRACT"],
        "sketches": [d for d in active if d.doc_type == "SURVEY_SKETCH"],
        "mortgages": [d for d in active if d.doc_type == "MORTGAGE_DEED"],
        "encumbrances": [d for d in active if d.doc_type == "ENCUMBRANCE"],
    }

    counter = {"n": id_offset}

    def seq() -> int:
        counter["n"] += 1
        return counter["n"]

    findings: List[DiscrepancyFinding] = []
    rule_status: List[Dict[str, Any]] = []
    for rule_fn in RULE_FUNCTIONS:
        rule_id = RULE_IDS.get(rule_fn.__name__, rule_fn.__name__)
        try:
            produced = rule_fn(buckets, seq)
            findings.extend(produced)
            rule_status.append({
                "rule_id": rule_id,
                "status": "ok",
                "findings": len(produced),
                "error": None,
            })
        except Exception as exc:  # noqa: BLE001
            # One malformed document must not take down the engine, but the
            # failure is reported rather than swallowed: a user told nothing
            # would read the remaining findings as a complete picture.
            print(f"[bhoomi.rules] {rule_fn.__name__} failed: {type(exc).__name__}: {exc}")
            rule_status.append({
                "rule_id": rule_id,
                "status": "failed",
                "findings": 0,
                "error": f"{type(exc).__name__}: {exc}",
            })
    return findings, rule_status
