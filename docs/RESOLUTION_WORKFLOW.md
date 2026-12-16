> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Resolution workflow

Section 2 of the review: stop telling farmers what is wrong and start guiding
them through fixing it.

The engine says a mutation is missing. This says: go to Nadakacheri, take the
death certificate, the genealogy certificate, the current RTC and the heirs'
Aadhaar, expect 30 to 90 days, you will come back with a mutation extract.

Requires migration `0004_resolution_workflow`.

## The flow

1. The holder picks a goal — sell, inherit, borrow against, verify a purchase,
   or subdivide.
2. The plan is generated from the findings already on the case.
3. Each step names the office, the documents to take, how long it usually
   takes, what it costs, and what you receive at the end.
4. The holder records progress as they go, including the reference number the
   office gave them.
5. New documents re-run the analysis; the plan regenerates and the progress
   survives.

## The goal decides what blocks

The same finding matters differently depending on what the holder is trying to
do. An extent mismatch is advisory for a loan and advisory for a sale; an
unreleased mortgage blocks both; a boundary conflict blocks a purchase check
but not a succession. Each goal in `catalog.py` classifies all fifteen rules as
blocking or advisory, and a test asserts no rule is left unclassified in any
goal — an unclassified rule would silently never block anything.

Severity still comes from the engine. Whether it stands between this holder and
this goal comes from the goal.

## The verdict is not a score

A single unreleased charge blocks a sale however clean everything else is.
Averaging that into "90% ready" would hide the one thing that matters, so the
verdict is one of a few states — `blocked`, `analysis_incomplete`,
`partial_coverage`, `proceed_with_caution`, `awaiting_verification`,
`no_open_items` — with the counts beside it. `no_open_items` is reachable only
when execution succeeded **and** every required check could be assessed;
`partial_coverage` is what a clean run on thin evidence reads as. A test asserts that nine clear
items and one blocker still reads as blocked.

When nothing is outstanding the headline says so explicitly: *"No open items
from the uploaded documents. This is not a certification of title: it means the
checks found nothing outstanding in what was provided."* A farmer should not
take a green banner to a buyer as proof of title.

## Progress survives re-analysis

This is the constraint the design is built around. Uploading a document re-runs
the pipeline and produces a new finding set. A farmer who has already been to
the Taluk office twice must not come back to a plan reset to step 1.

Steps are keyed by cause (`rule:R8`, `documents:SELL`), not by position, so:

- a step keeps its progress when the plan is rebuilt in a different order;
- steps appearing or disappearing around it change nothing;
- a step whose finding has gone is marked **resolved** rather than deleted, so
  the farmer sees the work that fixed it;
- switching goals keeps each goal's progress separately, so switching back
  finds it intact.

Only what a person contributed is persisted — status, notes, reference number,
dates. Everything else is recomputed on each request, so a stored plan cannot
drift out of step with the findings behind it.

`resolved` cannot be set by hand. A step becomes resolved when its finding
stops being raised, which is the engine's call rather than a self-declaration.
The endpoint returns 400 with that explanation if you try.

## Steps that need a lawyer say so

Five remedies are marked `needs_professional` and render with a badge: competing
conveyances (R6), litigation (R10), tenure restrictions (R11), share
rectification (R13), and conflicting instruments (R15). Which of two competing
sales prevails is a legal question, and a checklist that implied otherwise would
be doing a farmer real harm. A test asserts those five stay marked.

Every plan carries a disclaimer: general procedural guidance, not legal advice,
not a certification of title, varies by district.

## What it won't guess

Each goal lists the documents it needs. The plan reports a document as missing
only when it is a type the system actually classifies — RTC, encumbrance
certificate, mutation extract, survey sketch, death certificate, partition deed.
Aadhaar, PAN, tax receipts and consents are not document types here, so they
appear under `requirements_not_assessable` rather than being claimed missing.
Telling a farmer their Aadhaar is missing when the system has no way to know
would waste a trip.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/goals` | The five goals, with required documents and rule classification |
| `POST /api/cases/{case_id}/goal` | Set the goal; returns the plan |
| `GET /api/cases/{case_id}/resolution-plan` | Current plan, regenerated, with progress merged |
| `POST /api/resolution-steps/{step_id}/progress` | Record status, notes, reference number |
| `GET /api/cases/{case_id}/resolution-plan/history` | Progress across every goal the case has had |

The plan endpoint returns `next_action` — the single next open step — so a
mobile client can lead with one thing to do rather than a list of fourteen.

Authorization follows the case. The holder maintains their own plan, so
progress is open to the case owner as well as to reviewers. Who recorded a
change is returned only to reviewers and admins.

## Frontend

A new "Resolve" page (`/resolve`): goal cards, the verdict banner, a "Do this
next" card, and the ordered steps with one-tap status buttons. Each step shows
where to go, what to take, what you get back, and a collapsed "Why this step"
holding the finding's explanation, its confidence, and the legitimate causes a
reviewer should rule out first.

Status labels are written for a farmer, not a developer: "Waiting on the
office", "Stuck", "Doesn't apply". Kannada step titles and goal labels are in
the catalogue and render when the UI language is Kannada.

## Tests

`backend/tests/test_resolution_workflow.py` — 31 tests.

Catalogue integrity:
- every rule R1–R15 has a remedy (a finding with no remedy tells a farmer they
  have a problem and nothing they can do about it);
- every remedy names an office, documents to take, and an outcome;
- every goal classifies every rule, with no rule both blocking and advisory;
- the five legal-judgment remedies stay marked as needing a professional.

Planner: one step per rule, findings sharing a rule collapse into one step with
all their ids, the same finding blocks one goal and not another, blocking steps
sort first, missing documents become a step, unassessable requirements are not
claimed missing, evidence and confidence carry through from the finding.

Progress survival: progress merges onto a regenerated plan, survives a changed
finding set, survives reordering, and a vanished finding closes its step as
resolved with the farmer's notes intact.

API: the end-to-end flow from the review, progress surviving a real upload and
re-analysis, `resolved` rejected, invalid statuses rejected, goal switching
preserving per-goal progress, cross-case access refused, and no duplicate step
rows across repeated plan requests.

```bash
python backend/scripts/create_demo_documents.py
PYTHONPATH=backend python -m pytest backend/tests -q
```

124 pass. The same two environmental failures remain, unrelated and failing on
`main` too.

## Not done

**Document requests tied to steps.** A step says to take four documents to
Nadakacheri; it does not yet let the farmer upload what they came back with
against that specific step. The plumbing exists — upload already re-runs the
pipeline, which regenerates the plan — but linking an upload to the step it
satisfies would make the loop tighter.

**Durations and fees are typical, not quoted.** Every duration and fee note in
the catalogue is general Karnataka guidance. They vary by district and by load
at the office. Presenting them as quotes would mislead; they are labelled
"usually" in the UI for that reason.

**The catalogue needs a practitioner's review.** I wrote the procedural content
from general knowledge of Karnataka land administration. Before a farmer acts
on it, someone who files these applications for a living should read it — the
offices are right, but the document lists and sequencing are exactly where
local practice varies, and a wrong document list costs a farmer a day and a bus
fare.


---

## Superseded by the 2.0 increment

`VALIDATION_ROUND3.md` records two behaviour changes that make statements
above out of date:

- **Retention now deletes findings** and redacts audit details, not only the
  document payloads. A finding quotes owner names and extents, so keeping it
  past the window would retain the personal data the sweep exists to remove.
  The cost is that a readiness report issued before a purge can no longer be
  explained from the system.
- **A finding that disappears after an upload resolves nothing.** It is
  reported as `unconfirmed` and still counts against the goal until a reviewer
  verifies it against issue-linked, current evidence.
