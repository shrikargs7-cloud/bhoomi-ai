"""Rules R6-R15: one firing case and one quiet case each.

These build DocumentItem objects directly rather than going through PDF
extraction, so each test exercises exactly one rule's logic against known
field values. Extraction itself is covered by the parser tests.

Run from the repository root:
    PYTHONPATH=backend python -m pytest backend/tests -q
"""

import json
from datetime import datetime, timedelta

import pytest

from app.discrepancy.engine import run_discrepancy_engine, run_discrepancy_engine_with_status
from app.discrepancy.rules_extended import run_extended_rules as _run_extended_rules


def run_extended_rules(documents, id_offset: int = 0):
    """Findings only. The rule-status report has its own tests below."""
    findings, _status = _run_extended_rules(documents, id_offset=id_offset)
    return findings


def extended_rule_status(documents):
    _findings, status = _run_extended_rules(documents)
    return {r["rule_id"]: r for r in status}
from app.models.schemas import DocumentItem, ExtractedField


def fld(name: str, text: str, value=None, confidence: float = 0.95, page: int = 1) -> ExtractedField:
    return ExtractedField(
        id=f"fld-{name}",
        field_name=name,
        label=name.replace("_", " ").title(),
        original_text=text,
        normalized_value=value if value is not None else text,
        confidence=confidence,
        method="regex",
        page=page,
        bounding_box={"x0": 10.0, "y0": 10.0, "x1": 100.0, "y1": 24.0},
    )


def doc(doc_id: str, filename: str, doc_type: str, *fields: ExtractedField) -> DocumentItem:
    return DocumentItem(
        id=doc_id,
        filename=filename,
        doc_type=doc_type,
        pages_count=1,
        file_size_kb=120,
        upload_timestamp="2026-11-25 10:00:00 UTC",
        file_hash=f"hash-{doc_id}",
        extracted_fields=list(fields),
        status="extracted",
    )


def rule_ids(findings) -> set:
    return {f.rule_id for f in findings}


def only(findings, rule_id: str):
    matches = [f for f in findings if f.rule_id == rule_id]
    assert matches, f"{rule_id} did not fire. Fired: {sorted(rule_ids(findings))}"
    return matches[0]


# ---------------------------------------------------------------------------
# Contract that every rule must satisfy
# ---------------------------------------------------------------------------

ACCUSATORY_TERMS = ("fraud", "fraudulent", "forged", "forgery", "fake", "criminal", "illegal")


def _all_rules_fixture():
    """A case engineered to trigger as many extended rules as possible."""
    return [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("total_extent", "2-00", 2.0),
            fld("recorded_owners", "Unknown Holder Gowda", "Unknown Holder Gowda"),
            fld("column_11_encumbrance", "Mortgage charge to Canara Bank; stay order in O.S. No. 55/2019")),
        doc("d-deed-a", "Sale_Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00123-2019"),
            fld("execution_date", "10/05/2019"),
            fld("allottee", "Ravi Kumar"),
            fld("extent_allotted", "1-00", 1.0)),
        doc("d-deed-b", "Sale_Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00123-2019"),
            fld("execution_date", "22/08/2019"),
            fld("allottee", "Suresh Babu", "Suresh Babu"),
            fld("extent_allotted", "1-00", 1.0)),
        doc("d-mortgage", "Mortgage_Deed.pdf", "MORTGAGE_DEED",
            fld("registration_number", "BDQ-1-00999-2019")),
    ]


def test_every_extended_rule_states_evidence_confidence_and_alternatives():
    """The review requires each finding to carry evidence, confidence and
    alternative explanations. This asserts the contract for every rule that
    fires, rather than trusting each rule's own test."""
    findings = run_extended_rules(_all_rules_fixture())
    assert findings, "fixture triggered no extended rules"
    for f in findings:
        assert f.evidence_refs, f"{f.rule_id} has no evidence"
        for ev in f.evidence_refs:
            assert ev.document_id and ev.document_name
            assert ev.page >= 1
            assert ev.original_text.strip()
        assert 0.0 < f.confidence <= 1.0, f"{f.rule_id} confidence {f.confidence}"
        assert f.alternative_explanations, f"{f.rule_id} offers no alternative explanation"
        assert f.severity_rationale.strip(), f"{f.rule_id} has no severity rationale"
        assert f.suggested_next_step.strip(), f"{f.rule_id} has no next step"


def test_no_rule_makes_an_accusation():
    """CLAUDE.md rule 7: findings say 'requires verification', never fraud."""
    findings = run_extended_rules(_all_rules_fixture())
    for f in findings:
        text = f"{f.rule_name} {f.explanation} {f.suggested_next_step}".lower()
        for term in ACCUSATORY_TERMS:
            assert term not in text, f"{f.rule_id} uses accusatory term '{term}'"


def test_finding_ids_are_unique_across_all_rules():
    findings = run_discrepancy_engine(_all_rules_fixture())
    ids = [f.id for f in findings]
    assert len(ids) == len(set(ids)), f"duplicate finding ids: {ids}"


def test_confidence_is_capped_by_the_weakest_field_read():
    """A finding read from a low-confidence OCR field must not claim certainty."""
    low = [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("total_extent", "2-00", 2.0, confidence=0.55)),
        doc("d-mut", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "5-00", 5.0, confidence=0.55)),
    ]
    finding = only(run_extended_rules(low), "R15")
    assert finding.confidence <= 0.55


# ---------------------------------------------------------------------------
# R6 - conflicting ownership claims
# ---------------------------------------------------------------------------


def test_r6_fires_on_two_deeds_to_different_allottees():
    docs = [
        doc("d1", "Sale_Deed_2019.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("allottee", "Ravi Kumar"),
            fld("execution_date", "10/05/2019")),
        doc("d2", "Sale_Deed_2021.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("allottee", "Lakshmi Devi"),
            fld("execution_date", "03/02/2021")),
    ]
    finding = only(run_extended_rules(docs), "R6")
    assert "Ravi Kumar" in finding.explanation
    assert "Lakshmi Devi" in finding.explanation
    assert len(finding.evidence_refs) == 2


def test_r6_quiet_when_the_same_party_appears_twice():
    docs = [
        doc("d1", "Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi Kumar")),
        doc("d2", "Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi  Kumar")),
    ]
    assert "R6" not in rule_ids(run_extended_rules(docs))


def test_r6_quiet_for_different_survey_numbers():
    docs = [
        doc("d1", "Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi Kumar")),
        doc("d2", "Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "91/2"), fld("allottee", "Lakshmi Devi")),
    ]
    assert "R6" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R7 - timeline inconsistency
# ---------------------------------------------------------------------------


def test_r7_fires_when_a_mutation_predates_its_deed():
    docs = [
        doc("d1", "Partition_Deed.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"),
            fld("execution_date", "15/06/2015"),
            fld("allottee", "Ravi Kumar")),
        doc("d2", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2011-04"),
            fld("mutation_date", "20/03/2011")),
    ]
    finding = only(run_extended_rules(docs), "R7")
    assert finding.fields_compared["gap_days"] > 0


def test_r7_quiet_when_the_mutation_follows_the_deed():
    docs = [
        doc("d1", "Partition_Deed.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("execution_date", "15/06/2011")),
        doc("d2", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2012-04"),
            fld("mutation_date", "20/03/2012")),
    ]
    assert "R7" not in rule_ids(run_extended_rules(docs))


def test_r7_fires_on_a_future_dated_record():
    future = (datetime.now() + timedelta(days=400)).strftime("%d/%m/%Y")
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"), fld("record_date", future))]
    finding = only(run_extended_rules(docs), "R7")
    assert finding.rule_name == "Record Dated in the Future"


def test_r7_quiet_for_a_record_dated_today():
    today = datetime.now().strftime("%d/%m/%Y")
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"), fld("record_date", today))]
    assert "R7" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R8 - unreleased charge
# ---------------------------------------------------------------------------


def test_r8_fires_on_a_mortgage_with_no_discharge():
    docs = [
        doc("d1", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance", "Mortgage charge to Canara Bank for crop loan")),
        doc("d2", "Mortgage_Deed.pdf", "MORTGAGE_DEED",
            fld("registration_number", "BDQ-1-00777-2019")),
    ]
    finding = only(run_extended_rules(docs), "R8")
    assert finding.severity == "High"
    assert finding.fields_compared["discharge_evidence_found"] is False


def test_r8_quiet_when_a_discharge_cites_the_charge():
    """A release that identifies the charge by its registration number clears it."""
    docs = [
        doc("d1", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance",
                "Mortgage BDQ-1-00777-2019 to Canara Bank - discharged, release deed registered")),
        doc("d2", "Mortgage_Deed.pdf", "MORTGAGE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00777-2019")),
    ]
    assert "R8" not in rule_ids(run_extended_rules(docs))


def test_r8_a_release_without_a_reference_clears_nothing():
    """Deliberately conservative: a release naming only a lender does not say
    which charge it discharged, so nothing is cleared. On a collateral check,
    'treat as subsisting until verified' is the safe side to err on."""
    docs = [
        doc("d1", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance", "Mortgage to Canara Bank - loan closed")),
        doc("d2", "Mortgage_Deed.pdf", "MORTGAGE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00777-2019")),
    ]
    assert "R8" in rule_ids(run_extended_rules(docs))


def test_r8_quiet_with_no_mortgage_document():
    """With no mortgage deed in the case this is a missing-document problem,
    which R5 reports. R8 must not raise a second finding for the same gap."""
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"),
                fld("column_11_encumbrance", "Mortgage charge to Canara Bank"))]
    assert "R8" not in rule_ids(run_extended_rules(docs))


def test_r8_does_not_fire_on_a_nil_encumbrance_entry():
    """'Nil encumbrances or charges recorded' contains the word 'charges'. A
    keyword match reads that as a mortgage and tells a farmer whose paperwork
    is clean that their land carries an undischarged loan."""
    docs = [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance", "Nil encumbrances or charges recorded.")),
        doc("d-m1", "Mortgage_Other.pdf", "MORTGAGE_DEED",
            fld("survey_number", "99/9"),
            fld("registration_number", "BDQ-1-00555-2018")),
    ]
    offending = [f for f in run_extended_rules(docs) if "Nil" in f.explanation]
    assert not offending, f"nil entry treated as a charge: {[f.explanation for f in offending]}"


def test_r8_one_discharge_does_not_clear_a_second_mortgage():
    """The original bug: any discharge keyword anywhere suppressed the rule for
    every charge, so a farmer who repaid one of two loans was told both were
    clear. The release here cites one registration number and must clear only
    that charge."""
    docs = [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance",
                "Entry 1: Mortgage BDQ-1-00111-2019 to Canara Bank Bidadi - discharged, release registered; "
                "Entry 2: Mortgage BDQ-1-00222-2020 to Syndicate Bank Channapatna for Rs 2,00,000")),
        doc("d-m1", "Mortgage_Canara.pdf", "MORTGAGE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00111-2019")),
        doc("d-m2", "Mortgage_Syndicate.pdf", "MORTGAGE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00222-2020")),
    ]
    findings = [f for f in run_extended_rules(docs) if f.rule_id == "R8"]
    assert findings, "the undischarged second mortgage was missed"
    reported = " ".join(f.explanation + json.dumps(f.fields_compared) for f in findings)
    assert "BDQ-1-00222-2020" in reported, "the remaining charge was not reported"
    assert "BDQ-1-00111-2019" not in reported, (
        "the discharged charge was reported even though the release cites its number"
    )

# ---------------------------------------------------------------------------
# R9 - identity detail mismatch
# ---------------------------------------------------------------------------


def test_r9_fires_on_a_contradictory_patronymic():
    docs = [
        doc("d1", "Death_Certificate.pdf", "DEATH_CERTIFICATE",
            fld("deceased_name", "Ramachandrappa"),
            fld("father_or_husband_name", "Thimmaiah"),
            fld("date_of_death", "14/03/2016")),
        doc("d2", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("recorded_owners", "Ramachandrappa S/o Venkataramana")),
    ]
    finding = only(run_extended_rules(docs), "R9")
    assert "does not examine signatures" in finding.explanation


def test_r9_quiet_when_the_patronymic_agrees():
    docs = [
        doc("d1", "Death_Certificate.pdf", "DEATH_CERTIFICATE",
            fld("deceased_name", "Ramachandrappa"),
            fld("father_or_husband_name", "Thimmaiah")),
        doc("d2", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("recorded_owners", "Ramachandrappa S/o Thimmaiah")),
    ]
    assert "R9" not in rule_ids(run_extended_rules(docs))


def test_r9_quiet_when_the_rtc_records_no_patronymic():
    """No patronymic on record is a gap, not a contradiction."""
    docs = [
        doc("d1", "Death_Certificate.pdf", "DEATH_CERTIFICATE",
            fld("deceased_name", "Ramachandrappa"),
            fld("father_or_husband_name", "Thimmaiah")),
        doc("d2", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("recorded_owners", "Ramachandrappa")),
    ]
    assert "R9" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R10 - court dispute indicators
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "entry",
    [
        "Stay order granted by Civil Court Ramanagara",
        "Pending suit O.S. No. 212/2018 regarding this parcel",
        "ತಡೆಯಾಜ್ಞೆ ಜಾರಿಯಲ್ಲಿದೆ",
    ],
)
def test_r10_fires_on_litigation_references(entry):
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"),
                fld("column_11_encumbrance", entry))]
    finding = only(run_extended_rules(docs), "R10")
    assert finding.fields_compared["matched_indicators"]
    assert "does not search any court system" in finding.explanation


def test_r10_quiet_on_a_nil_encumbrance():
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"),
                fld("column_11_encumbrance", "Nil"))]
    assert "R10" not in rule_ids(run_extended_rules(docs))


def test_r10_ignores_raw_document_text():
    """Indicators are read from extracted fields only, never raw text, because
    raw text is the untrusted surface where injection content lives."""
    d = doc("d1", "RTC.pdf", "RTC", fld("survey_number", "84/1"))
    d.injection_warning = "quarantined: stay order injunction pending suit"
    assert "R10" not in rule_ids(run_extended_rules([d]))


# ---------------------------------------------------------------------------
# R11 - land-use restriction
# ---------------------------------------------------------------------------


def test_r11_fires_on_a_grant_land_reference():
    docs = [doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
                fld("survey_number", "84/1"),
                fld("mutation_number", "MR-2014-08"),
                fld("balance_remarks", "Granted land under Darkhast; PTCL restrictions apply"))]
    finding = only(run_extended_rules(docs), "R11")
    assert finding.severity == "High"


def test_r11_does_not_fire_on_kharab_inside_an_extent():
    """Pot kharab in an extent field is ordinary, not a restriction."""
    docs = [doc("d1", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"),
                fld("total_extent", "2-00 including 0-10 pot kharab", 2.0))]
    assert "R11" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R12 - boundary description conflict
# ---------------------------------------------------------------------------


def test_r12_fires_on_substantially_different_boundaries():
    docs = [
        doc("d1", "Sketch_2011.pdf", "SURVEY_SKETCH",
            fld("survey_number", "84/1"),
            fld("boundaries", "North: Kempanna land, South: village road, East: canal, West: Survey 83")),
        doc("d2", "Sketch_2023.pdf", "SURVEY_SKETCH",
            fld("survey_number", "84/1"),
            fld("boundaries", "North: railway embankment, South: Narayanaswamy plot, East: temple ground, West: tank bund")),
    ]
    finding = only(run_extended_rules(docs), "R12")
    assert finding.fields_compared["token_overlap_ratio"] < 0.5
    assert "geometric overlap between parcels is not assessed here" in finding.explanation


def test_r12_quiet_on_largely_matching_boundaries():
    docs = [
        doc("d1", "Sketch_2011.pdf", "SURVEY_SKETCH",
            fld("survey_number", "84/1"),
            fld("boundaries", "North: Kempanna land, South: village road, East: canal, West: Survey 83")),
        doc("d2", "Sketch_2023.pdf", "SURVEY_SKETCH",
            fld("survey_number", "84/1"),
            fld("boundaries", "North: Kempanna land, South: village road, East: canal, West: Survey 83 boundary")),
    ]
    assert "R12" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R13 - inheritance share arithmetic
# ---------------------------------------------------------------------------


def test_r13_fires_when_shares_exceed_the_parcel():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Partition_A.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("extent_allotted", "1-20", 1.5)),
        doc("d2", "Partition_B.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("extent_allotted", "1-20", 1.5)),
    ]
    finding = only(run_extended_rules(docs), "R13")
    assert finding.fields_compared["difference_acres"] == pytest.approx(1.0)
    assert finding.severity == "High"


def test_r13_quiet_when_shares_sum_to_the_parcel():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Partition_A.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("extent_allotted", "1-00", 1.0)),
        doc("d2", "Partition_B.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("extent_allotted", "1-00", 1.0)),
    ]
    assert "R13" not in rule_ids(run_extended_rules(docs))


def test_r13_quiet_for_a_single_partition_share():
    """One deed allotting a share of a larger holding is normal."""
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Partition_A.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"), fld("extent_allotted", "0-20", 0.5)),
    ]
    assert "R13" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R14 - missing historical ownership link
# ---------------------------------------------------------------------------


def test_r14_fires_on_an_untraceable_current_holder():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("recorded_owners", "Shivanna Reddy")),
        doc("d1", "Sale_Deed.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("allottee", "Ravi Kumar"),
            fld("execution_date", "10/05/2019")),
    ]
    finding = only(run_extended_rules(docs), "R14")
    assert "Shivanna Reddy" in finding.explanation


def test_r14_quiet_when_the_holder_is_the_deed_allottee():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("recorded_owners", "Ravi Kumar")),
        doc("d1", "Sale_Deed.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi Kumar")),
    ]
    assert "R14" not in rule_ids(run_extended_rules(docs))


def test_r14_defers_to_r1_for_a_deceased_holder():
    """A deceased holder still on the RTC is reported by R1 and R3. R14 must
    not add a third finding for the same underlying problem."""
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("recorded_owners", "Ramachandrappa"),
            fld("record_date", "12/04/2023")),
        doc("d1", "Death_Certificate.pdf", "DEATH_CERTIFICATE",
            fld("deceased_name", "Ramachandrappa"),
            fld("date_of_death", "14/03/2016")),
        doc("d2", "Sale_Deed.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi Kumar")),
    ]
    assert "R14" not in rule_ids(run_extended_rules(docs))


def test_r14_quiet_with_no_acquisition_documents():
    """With no deeds or mutations at all this is a missing-document problem,
    which R5 already reports."""
    docs = [doc("d0", "RTC.pdf", "RTC",
                fld("survey_number", "84/1"), fld("recorded_owners", "Shivanna Reddy"))]
    assert "R14" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# R15 - conflicting transaction records
# ---------------------------------------------------------------------------


def test_r15_fires_on_a_shared_registration_number():
    docs = [
        doc("d1", "Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00123-2019"),
            fld("allottee", "Ravi Kumar")),
        doc("d2", "Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00123-2019"),
            fld("allottee", "Ravi Kumar")),
    ]
    finding = only(run_extended_rules(docs), "R15")
    assert finding.fields_compared["registration_number"] == "BDQ-1-00123-2019"
    assert len(finding.fields_compared["documents"]) == 2


def test_r15_quiet_on_distinct_registration_numbers():
    docs = [
        doc("d1", "Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("registration_number", "BDQ-1-00123-2019"),
            fld("allottee", "Ravi Kumar")),
        doc("d2", "Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("registration_number", "BDQ-1-00456-2020"),
            fld("allottee", "Ravi Kumar")),
    ]
    assert "R15" not in rule_ids(run_extended_rules(docs))


def test_r15_fires_when_a_transfer_exceeds_the_parcel():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "3-00", 3.0)),
    ]
    finding = only(run_extended_rules(docs), "R15")
    assert finding.fields_compared["excess_acres"] == pytest.approx(1.0)


def test_r15_quiet_when_the_transfer_fits_the_parcel():
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "1-00", 1.0)),
    ]
    assert "R15" not in rule_ids(run_extended_rules(docs))


# ---------------------------------------------------------------------------
# Reviewer corrections, and documents the engine must ignore
# ---------------------------------------------------------------------------


def test_reviewer_correction_clears_a_finding():
    """A corrected field value must drive the rule, not the extracted one."""
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "3-00", 3.0)),
    ]
    assert "R15" in rule_ids(run_extended_rules(docs))

    corrected = docs[1].extracted_fields[2]
    corrected.reviewer_value = 1.0
    corrected.verification_status = "corrected"
    assert "R15" not in rule_ids(run_extended_rules(docs))


def test_documents_needing_reupload_are_excluded():
    docs = [
        doc("d1", "Deed_A.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Ravi Kumar")),
        doc("d2", "Deed_B.pdf", "SALE_DEED",
            fld("survey_number", "84/1"), fld("allottee", "Lakshmi Devi")),
    ]
    assert "R6" in rule_ids(run_extended_rules(docs))
    docs[1].status = "needs_reupload"
    assert "R6" not in rule_ids(run_extended_rules(docs))


def test_a_rule_failure_does_not_take_down_the_engine(monkeypatch):
    """One malformed rule must not lose the other rules' findings."""
    import app.discrepancy.rules_extended as rx

    def exploding(docs, seq):
        raise ValueError("synthetic rule failure")

    monkeypatch.setattr(
        rx, "RULE_FUNCTIONS", (exploding, rx._r15_conflicting_transactions)
    )
    docs = [
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "3-00", 3.0)),
    ]
    findings, _status = rx.run_extended_rules(docs)
    assert "R15" in rule_ids(findings)


def test_empty_case_produces_no_findings():
    assert run_extended_rules([]) == []


# ---------------------------------------------------------------------------
# Rule execution reporting — a skipped check must never be invisible
# ---------------------------------------------------------------------------


def test_every_rule_reports_that_it_ran():
    status = extended_rule_status(_all_rules_fixture())
    assert set(status) == {f"R{n}" for n in range(6, 16)}
    # run_extended_rules reports ok/failed; assessability maps those onto the
    # passed / findings_detected / not_assessable vocabulary further up.
    assert all(r["status"] == "ok" for r in status.values()), status


def test_a_failed_rule_is_reported_not_swallowed(monkeypatch):
    """The review's finding: a crashed rule was logged and skipped, leaving the
    user with a clean-looking report that did not cover that check."""
    import app.discrepancy.rules_extended as rx

    def exploding(docs, seq):
        raise ValueError("synthetic rule failure")

    exploding.__name__ = "_r10_court_dispute_indicators"
    monkeypatch.setattr(
        rx, "RULE_FUNCTIONS", (exploding, rx._r15_conflicting_transactions)
    )
    findings, status = rx.run_extended_rules([
        doc("d0", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"), fld("total_extent", "2-00", 2.0)),
        doc("d1", "Mutation.pdf", "MUTATION_EXTRACT",
            fld("survey_number", "84/1"),
            fld("mutation_number", "MR-2020-14"),
            fld("transferred_extent", "3-00", 3.0)),
    ])
    by_rule = {r["rule_id"]: r for r in status}
    assert by_rule["R10"]["status"] == "failed"
    assert "synthetic rule failure" in by_rule["R10"]["error"]
    # The other rule still produced its finding.
    assert by_rule["R15"]["status"] == "ok"
    assert "R15" in rule_ids(findings)


def test_engine_reports_rule_status_for_all_fifteen_rules():
    _findings, status = run_discrepancy_engine_with_status(_all_rules_fixture())
    reported = {r["rule_id"] for r in status}
    assert reported == {f"R{n}" for n in range(1, 16)}


# ---------------------------------------------------------------------------
# Per-issue identity — two issues under one rule are two issues
# ---------------------------------------------------------------------------


def test_two_mortgages_produce_two_distinct_issue_keys():
    """The review's finding: steps keyed by rule let a second mortgage inherit
    the first one's completed progress."""
    docs = [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("column_11_encumbrance",
                "Entry 1: Mortgage to Canara Bank Bidadi; Entry 2: Mortgage to Syndicate Bank Channapatna")),
        doc("d-m1", "Mortgage_Canara.pdf", "MORTGAGE_DEED",
            fld("registration_number", "BDQ-1-00111-2019")),
        doc("d-m2", "Mortgage_Syndicate.pdf", "MORTGAGE_DEED",
            fld("registration_number", "BDQ-1-00222-2020")),
    ]
    findings = [f for f in run_extended_rules(docs) if f.rule_id == "R8"]
    keys = {f.issue_key for f in findings}
    assert len(keys) == len(findings) >= 2, f"issue keys collapsed: {keys}"


def test_issue_keys_are_stable_across_runs():
    docs = _all_rules_fixture()
    first = {f.issue_key for f in run_extended_rules(docs)}
    second = {f.issue_key for f in run_extended_rules(docs)}
    assert first == second and all(first)


def test_every_finding_carries_an_issue_key():
    for f in run_discrepancy_engine(_all_rules_fixture()):
        assert f.issue_key, f"{f.rule_id} produced no issue key"


def test_r1_to_r5_also_carry_confidence_and_alternatives():
    """The contract applies to the whole register, not only the new rules."""
    docs = [
        doc("d-rtc", "RTC.pdf", "RTC",
            fld("survey_number", "84/1"),
            fld("total_extent", "2-00", 2.0),
            fld("record_date", "12/04/2023"),
            fld("recorded_owners", "Ramachandrappa"),
            fld("column_11_encumbrance", "Mortgage charge to Canara Bank for crop loan")),
        doc("d-dc", "Death_Certificate.pdf", "DEATH_CERTIFICATE",
            fld("deceased_name", "Ramachandrappa"),
            fld("date_of_death", "14/03/2016")),
        doc("d-deed", "Partition_Deed.pdf", "PARTITION_DEED",
            fld("survey_number", "84/1"),
            fld("extent_allotted", "1-20", 1.5),
            fld("allottee", "Ravi Kumar"),
            fld("execution_date", "15/06/2011")),
    ]
    findings = run_discrepancy_engine(docs)
    base_rules = {f.rule_id for f in findings} & {"R1", "R2", "R3", "R4", "R5"}
    assert base_rules, "fixture triggered none of R1-R5"
    for f in findings:
        assert f.alternative_explanations, f"{f.rule_id} offers no alternative explanation"
        assert 0.0 < f.confidence <= 1.0
