"""Regression tests for explicit-absence matching of encumbrance entries.

A bare "nil"/"none"/"ಇಲ್ಲ" is not proof that no charge exists.
"""
import pytest

from app.core.charges import (
    AMBIGUOUS, NO_CHARGE, OUTSTANDING, RELEASED,
    classify_entry, is_nil_entry, is_release, split_clauses,
)
from test_extended_rules import doc, fld, run_extended_rules, rule_ids


@pytest.mark.parametrize("text", [
    "Nil", "None", "NIL.", "Nil encumbrances or charges recorded.", "No encumbrance",
    "No mortgage", "No charges recorded", "Not mortgaged", "Free from all encumbrances",
    "ಯಾವುದೇ ಅಡಮಾನ ಇಲ್ಲ", "ಋಣಭಾರ ಇಲ್ಲ",
])
def test_explicit_absence_is_nil(text):
    assert is_nil_entry(text) and classify_entry(text) == NO_CHARGE


@pytest.mark.parametrize("text", [
    "Mortgage MRT-2020-002 outstanding, none of the loans discharged.",
    "None of the loans discharged",
    "ಅಡಮಾನ ಸಾಲ ಇದೆ, ಬಿಡುಗಡೆ ದಾಖಲೆ ಇಲ್ಲ",
    "Nil, but mortgage exists",
    "Nil encumbrance except mortgage to SBI",
    "Mortgage exists; no release document",
    "No discharge deed available for the mortgage",
    "Loan outstanding, nil repayments",
])
def test_charge_wording_is_never_nil(text):
    assert not is_nil_entry(text)
    assert classify_entry(text) in (OUTSTANDING, AMBIGUOUS)


def test_four_distinct_situations():
    assert classify_entry("No mortgage recorded") == NO_CHARGE
    assert classify_entry("Mortgage BDQ-1-00111-2019 exists, no release document") == OUTSTANDING
    assert classify_entry("Mortgage BDQ-1-00111-2019 discharged, release registered") == RELEASED
    # one released, one outstanding in one entry: not a release as a whole
    mixed = "Mortgage BDQ-1-00111-2019 discharged, Mortgage BDQ-1-00222-2020 outstanding"
    assert not is_release(mixed) and classify_entry(mixed) == OUTSTANDING
    assert len(split_clauses(mixed)) == 2
    assert is_release(split_clauses(mixed)[0]) and not is_release(split_clauses(mixed)[1])
    # unclear wording is ambiguous, never nil
    assert classify_entry("Entry under review") == AMBIGUOUS


def test_lender_name_alone_is_not_a_discharge_in_r8():
    docs = [
        doc("d1", "RTC.pdf", "RTC", fld("survey_number", "84/1"),
            fld("column_11_encumbrance", "Mortgage BDQ-1-00777-2019 to Canara Bank")),
        doc("d2", "Mortgage.pdf", "MORTGAGE_DEED", fld("survey_number", "84/1"),
            fld("registration_number", "BDQ-1-00777-2019"), fld("lender_name", "Canara Bank")),
        doc("d3", "Letter.pdf", "OTHER", fld("lender_name", "Canara Bank"),
            fld("notes", "Canara Bank loan closed")),
    ]
    assert "R8" in rule_ids(run_extended_rules(docs))


def _mortgage_case(entry):
    return [
        doc("d1", "RTC.pdf", "RTC", fld("survey_number", "84/1"), fld("column_11_encumbrance", entry)),
        doc("d2", "Mortgage.pdf", "MORTGAGE_DEED", fld("survey_number", "84/1"),
            fld("registration_number", "MRT-2020-002")),
    ]


@pytest.mark.parametrize("entry", [
    "Mortgage MRT-2020-002 outstanding, none of the loans discharged.",
    "ಅಡಮಾನ ಸಾಲ ಇದೆ, ಬಿಡುಗಡೆ ದಾಖಲೆ ಇಲ್ಲ",
    "Nil, but mortgage exists",
])
def test_r8_still_fires_on_misleading_nil_wording(entry):
    assert "R8" in rule_ids(run_extended_rules(_mortgage_case(entry)))


@pytest.mark.parametrize("entry", ["Nil encumbrances or charges recorded.", "ಯಾವುದೇ ಅಡಮಾನ ಇಲ್ಲ", "None"])
def test_r8_quiet_on_explicit_nil(entry):
    docs = [doc("d1", "RTC.pdf", "RTC", fld("survey_number", "84/1"), fld("column_11_encumbrance", entry)),
            doc("d2", "Mortgage.pdf", "MORTGAGE_DEED", fld("survey_number", "99/9"),
                fld("registration_number", "MRT-2020-002"))]
    assert not [f for f in run_extended_rules(docs) if f.rule_id == "R8" and f.fields_compared.get("charge_source") != "mortgage_document"]


def test_r8_released_and_outstanding_in_one_entry():
    docs = [
        doc("d1", "RTC.pdf", "RTC", fld("survey_number", "84/1"),
            fld("column_11_encumbrance",
                "Mortgage MRT-2020-001 discharged, release registered, Mortgage MRT-2020-002 outstanding")),
        doc("d2", "M1.pdf", "MORTGAGE_DEED", fld("survey_number", "84/1"), fld("registration_number", "MRT-2020-001")),
        doc("d3", "M2.pdf", "MORTGAGE_DEED", fld("survey_number", "84/1"), fld("registration_number", "MRT-2020-002")),
    ]
    r8 = [f for f in run_extended_rules(docs) if f.rule_id == "R8"]
    text = " ".join(f.explanation + str(f.fields_compared) for f in r8)
    assert "MRT-2020-002" in text and "MRT-2020-001" not in text
