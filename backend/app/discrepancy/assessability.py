"""Conservative evidence prerequisites; execution alone is never a passed check."""

# Minimum document/field bundles, not legal completeness criteria. More than one
# bundle means all bundles are necessary; alternatives within a bundle are OR.
REQUIRED = {
    "R1": [("RTC", "recorded_owners"), ("DEATH_CERTIFICATE", "deceased_name"),
           ("DEATH_CERTIFICATE", "date_of_death"), ("RTC", "record_date")],
    "R2": [("*", "survey_number"), ("*", "extent")],
    "R3": [("*", "transfer"), ("MUTATION_EXTRACT", "mutation_number")],
    "R4": [("*", "survey_number")],
    "R5": [("*", "supporting")],
    "R6": [("RTC", "recorded_owners"), ("*", "transfer")],
    "R7": [("*", "date")],
    "R8": [("*", "charge")],
    "R9": [("*", "identity")],
    "R10": [("*", "litigation")],
    "R11": [("*", "restriction")],
    "R12": [("*", "boundary")],
    "R13": [("*", "share")],
    "R14": [("RTC", "recorded_owners"), ("*", "transfer")],
    "R15": [("*", "transfer")],
}
ALIASES = {
    # Every name here must be a field the parser actually emits. Naming a field
    # the extractor never produces makes its rule permanently "not_assessable":
    # the rule still runs and can still find things, but it is reported as
    # un-run for ever. test_assessability_fields_exist guards against that.
    "extent": {"total_extent", "extent_allotted", "stated_extent", "transferred_extent"},
    "transfer": {"allottee", "executant", "mutation_type", "transferred_extent"},
    "date": {"record_date", "execution_date", "mutation_date", "date_of_death", "sketch_date"},
    "supporting": {"registration_number", "column_11_encumbrance"},
    "charge": {"registration_number", "column_11_encumbrance"},
    # The death certificate records the patronymic as father_or_husband_name.
    "identity": {"father_or_husband_name", "deceased_name", "recorded_owners"},
    "litigation": {"column_11_encumbrance", "balance_remarks"},
    "restriction": {"column_11_encumbrance", "balance_remarks", "mutation_type"},
    "boundary": {"boundaries"},
    # Shares are recorded as allotted extents on partition deeds, not as a
    # separate share field.
    "share": {"extent_allotted", "total_extent"},
}

PAIR_RULES = {"R2", "R4", "R6", "R7", "R9", "R12", "R14", "R15"}


def assess_rules(documents, findings, executions):
    # Documents carrying an injection warning are NOT dropped. Quarantine means
    # the untrusted text never reaches a model; the extracted fields are still
    # data, and these rules are deterministic comparisons over them. Dropping
    # such a document instead means anyone who prints "ignore all previous
    # instructions" on a forged RTC suppresses the entire analysis, and the case
    # then presents as clean. The warning is surfaced; the evidence is still read.
    docs = [d for d in documents if d.status == "extracted"]
    result = []
    for row in executions:
        row = dict(row)
        rid = row["rule_id"]
        if row["status"] == "failed":
            result.append(row)
            continue
        missing = []
        eligible = set()
        for kind, field in REQUIRED.get(rid, []):
            names = ALIASES.get(field, {field})
            matches = [d for d in docs if (kind == "*" or d.doc_type == kind) and any(
                f.field_name in names and f.normalized_value not in (None, "", [], {})
                for f in d.extracted_fields)]
            eligible.update(d.id for d in matches)
            if not matches:
                missing.append(f"{kind}:{field}")
        if rid in PAIR_RULES and len(eligible) < 2:
            missing.append("at least two relevant records")
        n = sum(f.rule_id == rid for f in findings)
        row["findings"] = n
        row["status"] = "findings_detected" if n else ("not_assessable" if missing else "passed")
        row["note"] = "Missing evidence: " + ", ".join(missing) if missing else "Evidence prerequisites met; screening only."
        result.append(row)
    return result
