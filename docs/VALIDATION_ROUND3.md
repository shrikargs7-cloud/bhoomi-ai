> **HISTORICAL — superseded by `VALIDATION_ROUND4.md`.** Counts below are from the round-3 run (170 passed) and the
> `analysis_complete` semantics described here ("no check failed") were replaced in round 4.

# Validation of the 2.0 development increment

The increment was written without a runnable environment: its own
`EVALUATION_REPORT.md` says pytest never collected, the frontend never built,
and "the historical claim of approximately 160 tests was not independently
established." That was honest, and it left exactly one gap worth closing —
actually running it.

I installed the dependencies, generated the fixtures, and ran everything.

## Result

| Check | Before this pass | After |
|---|---|---|
| `pytest backend/tests` | **53 failed**, 112 passed | 170 passed, 1 skipped, 1 environmental failure |
| Portable tests | 40 passed | 40 passed |
| `bhoomibench.validate datasets/smoke` | valid, 120 cases | valid, 120 cases |
| `tsc --noEmit` | not run | clean |
| `npm run build` | not run | succeeds |
| Golden case `BHOOMI-DEMO-001` | **0 findings** | `{R1, R2, R3, R5}` |
| Clean case `BHOOMI-CLEAN-002` | **1 false positive** | clean |
| `analysis_complete` | **False on every case** | true unless a rule failed |

The one remaining failure is `test_degraded_scan_ocr_stress_benchmark`, which
needs the Kannada tesseract language pack (`tesseract-ocr-kan`). Not installed
here; not related to any change.

## Defects found by running it

### 1. A clean parcel was reported as mortgaged

`BHOOMI-CLEAN-002`'s RTC reads **"Nil encumbrances or charges recorded."** R8
matched the word "charges" and raised an unreleased-mortgage finding, at 0.97
confidence, on the designated clean case — the one a judge or a bank opens
first.

Fixed by reading the negation before the keyword: `is_nil_entry()` in
`app/core/charges.py` recognises nil, none, "no encumbrances", "free from all
encumbrances" and the Kannada equivalents, and R8 skips those entries. R8 also
defers to R5 when no mortgage deed is in the case at all, so one loan no longer
produces two findings and two remediation steps.

### 2. Three rules could never be assessed

`assessability.py` lists the fields each rule needs. Several named fields the
parser never emits:

| Rule | Required field | Parser actually emits |
|---|---|---|
| R9 | `father_name`, `spouse_name`, `father_or_spouse` | `father_or_husband_name` |
| R11 | `remarks`, `land_use`, `tenure` | `balance_remarks` |
| R13 | `shares`, `share_fraction`, `ownership_shares` | `extent_allotted` |

So R9, R11 and R13 were permanently `not_assessable`. They still ran and could
still find things, but every case reported them as un-run. Aliases are now
aligned with the parser's real vocabulary, and the check that proves it is
mechanical: extract every field name the parser emits, intersect with every
field the alias table references, assert nothing is unsatisfiable.

### 3. Every case reported an incomplete analysis

`analysis_complete` required all rules to be `passed` or `findings_detected`,
so a single `not_assessable` rule turned it false. With defect 2 in play that
was every case, always — including the clean one, which also showed three
readiness dimensions as "Insufficient Evidence".

A rule with nothing to read has not failed. A sale with no death certificate
cannot assess R1, and that is the normal state of most rules on most cases.
`analysis_complete` now means "no check failed"; coverage is reported
separately through a new `not_assessed_rule_ids`. A permanently-on warning is
worse than no warning.

### 4. An injected phrase suppressed the whole analysis

`engine.py`, `rules_extended.py` and `assessability.py` all dropped any
document carrying an `injection_warning`. One adversarial document therefore
produced **zero findings for the entire case**, and the case then presented as
clean.

That is exploitable on purpose: print "IGNORE ALL PREVIOUS INSTRUCTIONS" in
small type on a forged RTC and BhoomiAI reports nothing wrong.

Quarantine means the untrusted *text* never reaches a model. The extracted
fields are still data, and these rules are deterministic comparisons over them.
Rules now evaluate those documents again, with the warning surfaced. The
existing test said exactly this — "Engine MUST NOT mark case clean; R5 mortgage
check still triggers" — and it was failing.

### 5. The stress benchmark could never pass

`all_passed` required three legal citations, while the legal engine now
abstains on everything until its corpus is validated. Permanently red, and the
only way to turn it green would have been to fabricate citations. The criterion
now asserts what matters while the corpus is unvalidated — that nothing is
cited from it, and out-of-corpus questions are always declined — and reverts to
requiring 3/3 once a validated corpus is present.

## Deliberate tightenings, kept

These broke 53 tests because the tests encoded the older, looser contract. The
changes are right; the tests were updated to match, and none was deleted.

- **Case creation requires an account.** Anonymous creation used to mark the
  case public demo data, so a farmer uploading a real deed through that path
  put it in a world-readable case. The path is gone. `test_anonymous_case_is_labelled_synthetic_demo`
  became `test_anonymous_case_creation_is_refused`.
- **Public demo cases accept no uploads at all.**
- **Reviewers are assigned per case.** A reviewer no longer sees every farmer's
  case; the owner or an admin grants access. Reviewing without the grant is 403.
- **Reviews and verifications carry an evidence fingerprint.** A decision names
  the snapshot it was based on, so it cannot be replayed against changed
  evidence, and it goes stale automatically when a document changes.
- **Verification requires issue-linked current evidence and a written
  rationale.** A reviewer cannot clear a blocker on nothing.
- **A finding disappearing after an upload resolves nothing.** Stricter than
  the previous round, which treated any new document as supporting evidence.
- **The legal engine abstains until a practitioner validates the corpus.**
- **Retention erases findings too**, not only document payloads.

## Documentation that is now wrong

`PHASE1_NOTES.md`, `CRITICAL_FIXES.md` and `RESOLUTION_WORKFLOW.md` were
carried over from the previous round and still describe the old behaviour in
two places:

- they say retention "keeps the case, its findings and its full audit log" —
  findings are now deleted and audit details redacted;
- they say a vanished finding with new evidence becomes
  `resolved_pending_verification` — it is now `unconfirmed` until a reviewer
  verifies it.

Corrected in those files. Worth a decision either way: erasing findings is the
more privacy-protective reading, and the cost is that a readiness report issued
before a purge can no longer be explained from the system.

## Still not validated

- No Kannada OCR accuracy, CER or WER. `tesseract-ocr-kan` is not installed
  here and no real Kannada documents exist in the repository.
- The ML numbers remain what the increment honestly called them: a multinomial
  Naive Bayes and a logistic baseline scoring 1.0 macro F1 on text generated
  from the same templates they were trained on. That measures the generator,
  not land documents. `registry.json` correctly records
  `automatically_deployed: false`.
- Alembic migrations were not exercised against PostgreSQL, only SQLite.
- No concurrency, approval-race or interrupted-extraction testing.
- No browser, mobile, microphone or TTS testing.
- No professional legal review, security audit or deployment.
