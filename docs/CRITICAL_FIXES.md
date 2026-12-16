> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Critical fixes — review round 2

All six bugs in the review's section 3 were real, and all six were in code from
the previous round. Each now has a regression test that fails against the
version being replaced.

Requires migration `0005_three_layer_status`.

| # | Bug | Severity |
|---|---|---|
| 1 | A farmer could clear a blocking finding by marking the step done | Worst of the six |
| 2 | One discharge keyword anywhere cleared every mortgage in the case | Serious |
| 3 | A crashed rule was logged and skipped, leaving a clean-looking report | Serious |
| 4 | R6 flagged ordinary onward sales as competing claims | Noise |
| 5 | Two issues under one rule shared a progress record | Correctness |
| 6 | A finding that vanished for any reason counted as resolved | Serious |

---

## 1. Filing an application is no longer the same as fixing the problem

The verdict counted only steps in open statuses, and the farmer could set the
status. Tapping "Done" on an unreleased mortgage removed it from
`blocking_open` — so a farmer could clear the one thing standing between them
and a sale, with no evidence and no reviewer, and the plan would tell them to
proceed. They would find out at the registration appointment.

**Status is now three independent layers:**

| Layer | Who sets it | Clears a blocker? |
|---|---|---|
| `application_status` | The farmer | **Never** |
| `evidence_status` | Derived from re-analysis | Yes, when documents show the finding gone |
| `verification_status` | Reviewers and admins only | Yes |

`POST /resolution-steps/{id}/progress` writes the application layer and nothing
else — a `verification_status` passed in that body is ignored, and a test
asserts it. Clearing a blocker goes through
`POST /resolution-steps/{id}/verify`, which requires a reviewer or admin and is
attributed in the audit log.

The step card shows all three side by side, and a blocking step that the farmer
has marked done says so in words: *"Marking this done records what you have
filed. It stays blocking until the records show it resolved or a reviewer
confirms it."*

The verdict gained `filed_awaiting_confirmation` so the distinction is visible
rather than silently penalising the farmer's progress.

## 2. Each discharge is matched to its own charge

R8 scanned every field for any discharge term and suppressed the rule entirely
if one appeared. A farmer with two mortgages who repaid one was told both were
clear — on the collateral check, of all places.

Each charge is now assessed on its own. A discharge clears a charge only when
it refers to that charge, by registration number or by a distinctive lender
token (common words — bank, branch, loan, limited — are stripped, or every
discharge would match every charge).

Three things surfaced while testing this, each fixed rather than worked around:

- **Column 11 holds several charges in one string.** Taking the whole field as
  the discharge text let "Entry 1 … loan closed" pick up the lender name from
  Entry 2 and suppress a live charge. Both charges and discharges are now split
  per entry.
- **One deed and one encumbrance entry are usually one charge.** Reporting them
  separately gave two findings for one loan, so an unambiguous pair is merged.
- **With exactly one charge there is nothing to confuse.** A single-charge case
  accepts any discharge reference; ambiguity is what required the strict match.

R8 also stays quiet when no mortgage document is in the case at all — that is a
missing-document problem and R5 already reports it.

## 3. A skipped check is no longer invisible

A crashed rule was printed to the server log and dropped. The user saw a
register missing that check, with nothing to say so. A clean-looking report
from an incomplete analysis is the most misleading output this system can
produce.

`run_extended_rules` now returns `(findings, rule_status)` with one entry per
rule — `ok` or `failed`, with the error. It propagates to:

- the workflow run status, which becomes `analysis_incomplete` ahead of any
  other status when a rule failed;
- `analysis_complete` and `failed_rule_ids` on the case response;
- an `analysis_incomplete` verdict state that outranks `blocked`;
- a red banner on both the Resolve page and the discrepancy register.

The empty-state message mattered most. It previously read *"Zero
Cross-Document Discrepancies Detected — rules R1–R5 verified all uploaded
documents with zero false positives."* With a failed rule that sentence was
false in the most consequential direction. It now only claims a clean result
when every rule ran, says *"No findings — but not every check ran"* otherwise,
and no longer claims certification either way.

## 4. R6 distinguishes an onward sale from a competing claim

R6 compared allottees and flagged any difference. A sells to B, B sells to C is
an ordinary chain, and it was being reported as conflicting ownership.

The parser now extracts the **executant** (vendor / transferor), which was
missing — that is why the rule could not tell the two apart. R6 orders the pair
chronologically and treats them as chained when the later deed's executant is
the earlier deed's allottee. Two partition deeds allotting distinct shares are
also not reported; R13 checks whether those shares add up.

Where no executant is recorded, the rule says so in the finding rather than
guessing: *"Neither deed records an executant, so it could not be established
whether one conveyance is an onward sale by the other's purchaser. This pair is
reported for that reason rather than as a confirmed conflict."* Confidence drops
to 0.6× in that case. Suppressing silently would hide real conflicts; asserting
confidently would manufacture them.

## 5. Steps are keyed by issue, not by rule

Step keys were `rule:R8`. A second mortgage appearing later inherited the first
one's completed progress.

Findings now carry an `issue_key` derived from the entities they are about —
registration number, survey number, parties — so `R8:BDQ-1-00111-2019:mortgage`
and `R8:BDQ-1-00222-2020:mortgage` are two issues with two progress records.
Keys are normalised so spacing and case do not mint a new issue on re-analysis,
and findings that genuinely describe one issue still share a key and collapse
into one step.

## 6. A vanished finding is not a resolved finding

Any finding absent from the new run was marked resolved. A deleted document,
degraded OCR or a failed rule would quietly close a real land problem.

Disappearances are now classified:

| State | Meaning | Counts as open? |
|---|---|---|
| `verified_resolved` | A reviewer confirmed it | No |
| `resolved_pending_verification` | Finding gone **and** documents were added | No |
| `unconfirmed` | Finding gone with nothing to explain why | **Yes** |

The `unconfirmed` text names the likely causes — a document removed, extraction
degraded, a check that did not run — and the verdict counts it as blocking. A
plan that silently dropped a mortgage because OCR got worse is exactly the
failure this is for.

---

## Also from the review: per-step evidence upload

`POST /resolution-steps/{id}/evidence` takes a file, puts it through the
ordinary upload path (validation, extraction, re-analysis) and records which
step it was meant to resolve. The step card has an upload control, so a farmer
no longer navigates back to the general document screen and hopes the right
thing happens.

## Tests

142 pass. New regression tests, each failing against the previous version:

- a farmer marking a blocking step `completed` leaves the goal blocked, over
  the planner and over HTTP; `not_applicable` does not clear it either; a
  reviewer's verification does;
- a farmer cannot set the verification layer, and the verify endpoint refuses
  an unauthenticated caller;
- two mortgages produce two issue keys, and progress on one does not transfer;
- one discharge does not clear a second mortgage, and the remaining charge
  reported is the right one;
- a failed rule is reported with its error while other rules still produce
  findings, and the engine reports status for all fifteen;
- a finding vanishing with new evidence is `resolved_pending_verification`,
  without evidence is `unconfirmed` and still blocks;
- the verdict reports an incomplete analysis ahead of everything else.

`BHOOMI-DEMO-001` still yields exactly `{R1, R2, R3, R5}` and
`BHOOMI-CLEAN-002` still yields nothing.

## Still open from this review

**R12 geometric overlap** (section 4, Geo Intelligence). Still text comparison.
Needs polygon intersection in the GIS service where the GeoJSON layers are.

**The architecture diagrams are out of date.** `flow.svg` says "Run Rules
R1–R5" and names R1/R3 on the remediation edge; it is now R1–R15 with the
three-layer status gate between the rule result and the output. I have not
regenerated the diagrams — say the word and I will.

**Form 21 petition automation** is in the diagram but not built, and the review
is right that it needs a Karnataka land-law practitioner's sign-off before it
is automated. Drafting a statutory petition from a checklist is the kind of
thing that is worse than useless if the format is wrong.

**Section 4's feature set** (Evidence Studio, Ownership Intelligence, Voice,
Geo, Finance, Track) is next, not done. Bugs first was the right call.

**The dataset work** in sections 1–7 of the other document — BhoomiBench, ML-Q,
entity-resolution training — is a separate track from this codebase and needs
either downloads or synthetic generation infrastructure. Worth noting the
review's own caution: keep real land records out of any public training set.


---

## Superseded by the 2.0 increment

Two statements above no longer match the code, and `VALIDATION_ROUND3.md`
records the change:

- A finding that disappears after an upload is now `unconfirmed`, not
  `resolved_pending_verification`. Only a reviewer's verification against
  issue-linked, current evidence resolves anything.
- The retention sweep now deletes findings and redacts audit details as well
  as erasing document payloads.
