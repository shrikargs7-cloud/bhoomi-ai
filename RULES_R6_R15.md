> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Discrepancy engine: rules R6–R15

R1–R5 are unchanged and stay in `backend/app/discrepancy/engine.py`. The ten new
rules live in `backend/app/discrepancy/rules_extended.py` and are appended by
`run_discrepancy_engine`, so both sets pass through the same evidence gate: a
finding that cannot cite a document, page and the text it was read from is
dropped rather than returned.

Requires migration `0003_discrepancy_confidence`.

## What each rule does

| Rule | Fires when | Severity | Quiet when |
|---|---|---|---|
| **R6** Conflicting ownership claims | Two registered deeds over one survey number name allottees who are not the same person | Requires professional review | Same party in both; different survey numbers; names match above 80% |
| **R7** Timeline inconsistency | A mutation is dated before the deed it implements, or any record is dated in the future | Medium | Mutation follows its deed; dates are today or earlier |
| **R8** Unreleased charge | A mortgage deed is in the case and nothing in the documents shows it discharged | High | Any discharge, release, NOC or closure indicator appears; no mortgage document at all (that is R5) |
| **R9** Identity detail inconsistency | A death certificate's father/husband name contradicts the patronymic recorded in the RTC owner entry | Medium | Patronymics agree; the RTC records no patronymic at all |
| **R10** Court dispute indicator | An extracted field references a stay, injunction, suit, caveat or tribunal | High | No litigation vocabulary in any extracted field |
| **R11** Land-use restriction indicator | A field references grant land, PTCL, 79A/79B, Inam, tenancy, acquisition or similar | High | Only `kharab` inside an extent field, which is ordinary |
| **R12** Conflicting boundary descriptions | Two sketches for one survey number describe boundaries sharing under 50% of their terms | Medium | Descriptions largely agree; fewer than two sketches |
| **R13** Inconsistent inheritance shares | Partition shares across two or more deeds do not sum to the RTC parcel extent | High ≥0.25 ac, else Medium | Shares sum within tolerance; only one partition deed |
| **R14** Missing historical ownership link | A current RTC holder is named in no uploaded deed or mutation | Medium | Holder matches a deed allottee; holder is the subject of a death certificate (R1/R3 cover that); no acquisition documents at all |
| **R15** Conflicting transaction records | One registration number appears on two documents, or a mutation transfers more than the parcel extent | Requires professional review / High | Distinct registration numbers; transfer fits within the parcel |

## Two rules are narrower than their names suggest

I kept the review's rule numbering, but two of them cannot be done
deterministically from extracted document fields, and the findings say so in
their own text rather than implying a capability that isn't there.

**R9 is an identity-field check, not signature analysis.** It compares recorded
patronymics. Signature comparison needs image forensics on a signature block;
this system does not do that, and a rule that implied it would be claiming
evidence it doesn't have.

**R12 compares written boundary descriptions, not geometry.** True parcel
overlap needs cadastral geometry and belongs with the GeoJSON layers in the GIS
service, where the parcel polygons already live. A text rule can tell you two
sketches disagree; it cannot tell you two parcels intersect.

## Every finding now states its confidence and what could explain it innocently

The review asked for confidence and alternative explanations on each finding.
Two fields were added to `DiscrepancyFinding`, the ORM and the API response:

- **`confidence`** (0–1) is capped by the weakest field the finding was read
  from. A comparison that is exact but drawn from a 0.55-confidence OCR read
  reports 0.55, not 1.0. It is the rule's stated confidence given its inputs,
  not a model probability — the rules are deterministic.
- **`alternative_explanations`** lists the legitimate causes a reviewer should
  rule out first. Every rule must supply at least one; a test enforces it.

This is not decoration. Karnataka land records produce apparent
inconsistencies for ordinary reasons — pot kharab deducted in one document and
not another, phodi subdivision, renumbering after resurvey, Kannada
transliteration variance making one person look like two. A finding that omits
those reads as an accusation against a farmer whose paperwork is in fact fine.
R1–R5 were backfilled with the same two fields so the register is consistent.

Both are surfaced in the reviewer's discrepancy register (a confidence meter
and a "Rule out first" list) and in the generated PDF report.

## R10 reads extracted fields only

Court-dispute indicators are matched against extracted field values and never
against raw document text. Raw text is the untrusted surface where
prompt-injection content lives; extracted fields have already been through
classification and quarantine. A test asserts that an injection warning
containing litigation vocabulary does not trigger R10.

R10 also does not search e-Courts. It reports what the uploaded records
themselves say and tells the reader as much in the finding, so nobody mistakes
it for a litigation search.

## Kannada terms are matched alongside English

Indicator vocabularies include Kannada terms — ತಡೆಯಾಜ್ಞೆ, ನ್ಯಾಯಾಲಯ, ಮಂಜೂರಾತಿ,
ಸರ್ಕಾರಿ, ಖರಾಬು, ಬಿಡುಗಡೆ and others. District documents are frequently
Kannada-only, and matching English alone would have skipped them silently,
which is the worst failure mode available: a clean report on a parcel under a
stay order.

## Precision work

Two false positives surfaced during testing and were fixed rather than
accommodated in the test:

- **R9** compared the father's name against the entire RTC owner entry, so
  `Ramachandrappa S/o Thimmaiah` scored as a mismatch against `Thimmaiah` every
  time. It now extracts the patronymic after the relation marker (`S/o`, `W/o`,
  `D/o`, `ಕೋಂ`, `ಬಿನ್`) and compares that.
- **R14** fired on the golden demo case for a deceased holder already reported
  by R1 and R3 — a true gap, but the third finding for one underlying problem.
  R14 now defers when the untraced holder is the subject of a death certificate
  in the same case.

The existing expectation that `BHOOMI-DEMO-001` yields exactly `{R1, R2, R3, R5}`
and `BHOOMI-CLEAN-002` yields nothing still holds unchanged. That was the point
of the precision work: ten new rules that add no noise to the two cases whose
output is already known.

One rule failing does not take down the engine. Each rule runs in isolation; an
exception is logged server-side and that rule is skipped, so the other findings
survive. A test asserts this with a deliberately exploding rule.

## Tests

`backend/tests/test_extended_rules.py` — 42 tests. Each rule has at least one
firing case and one quiet case, built from `DocumentItem` objects directly so
each test exercises one rule's logic rather than the PDF extractor.

Four tests apply to the whole register rather than one rule:

- every finding carries evidence with document, page and source text; a
  confidence in (0, 1]; at least one alternative explanation; a severity
  rationale; and a next step;
- no finding uses accusatory language (`fraud`, `forged`, `fake`, `criminal`,
  `illegal`), per the project's own rule 7;
- finding ids are unique across R1–R15;
- confidence is capped by the weakest field read.

Plus: reviewer corrections drive the rules rather than the original extracted
value, documents marked `needs_reupload` are excluded, and an empty case
produces nothing.

```bash
python backend/scripts/create_demo_documents.py
PYTHONPATH=backend python -m pytest backend/tests -q
```

93 pass. The same two environmental failures remain, both unrelated and failing
on `main` too: one hard-codes a macOS font path, the other needs Kannada
tesseract data.

## Not done

**R12 geometric overlap.** Needs the GIS service, not this module. The GeoJSON
layers and `services/gis_qa.py` already exist, so the work is to compute
polygon intersection there and emit a finding through the same schema.

**Rule tuning against real documents.** Every threshold here — the 0.80 name
similarity, the 0.5 boundary overlap, the 0.25 ac severity cut — is a
reasonable first guess calibrated against synthetic fixtures. Real district
records will move them. The indicator vocabularies especially: they were
assembled from common Karnataka land-records terminology, not from a corpus of
actual RTCs, so they will both miss terms and over-match until someone runs
them against real data. This is the same limitation the review names in its
section 8, and no amount of synthetic testing fixes it.
