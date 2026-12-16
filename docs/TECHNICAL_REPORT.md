# BhoomiAI 2.0 development technical report

## Delivered outcome

This delivery implements a scoped correctness/security increment and reproducible dataset/ML experiments. It does not complete every module in the master development brief and is not ready for a real-data production pilot. The implementation status matrix and original-request bullet coverage identify the remaining work. The original Downloads folder was not changed.

## Original baseline and findings

The baseline is the exact local source provided by the user. React/TypeScript/Vite, FastAPI, SQLAlchemy/Alembic and LangGraph were retained. Source inspection found the single-charge/lender discharge shortcuts, per-rule review fallback, unrelated-upload resolution path, not_applicable disappearance bypass, polygon-hole loss, single-polygon all-clear, implicit frontend snapshots, broad reviewer access, self-verified comparables and retention payload/accounting gaps. These were source-confirmed findings; the original full application could not run because dependencies were unavailable. Historical test counts were not assumed.

## Implemented corrections

Charge matching now needs explicit references and compatible context. One ambiguous release cannot clear two distinct obligations. Case snapshots include current document IDs/hashes/versions/effective fields and GIS layer content. Stable issue identity plus exact fingerprint is required to preserve a review. Approvals are invalidated and audited when evidence changes; unbound historical approvals are not trusted. Pending extraction blocks reviewer decisions.

Application progress and uploaded evidence never independently clear a blocking issue. Linked evidence records exact issue/document/version/hash/fields/run metadata. Content relevance and professional rationale are required before a reviewer can approve resolution. A previous rejection or vanished finding remains open without current valid approval. Failed or not-assessable rules retain previous known findings conservatively.

R1–R5 failures are isolated. Evidence prerequisites produce passed/findings_detected/not_assessable/failed states. API/PDF/UI coverage shows incomplete checks rather than representing missing evidence as success. Per-dimension pass labels are downgraded when supporting checks are unavailable. Conservative prerequisites and rule applicability still need domain calibration.

GIS validates finite WGS84 coordinates, ring closure, interior rings and MultiPolygon structure, rejects unsupported CRS and invalid topology, separates repeated parcel representations from conflicting versions, limits local metric projection coverage and returns intersection geometry, area/fractions and perimeter. No silent geometric repair or invented cadastral geometry is used. Actual Shapely execution and frontend highlighting remain unvalidated/unfinished.

Reviewer access now requires an owner/admin grant for private cases, with revocation. Public fixture uploads are blocked; user cases require login. Comparable verification is restricted to reviewers/admins. Network failure no longer switches the frontend into fabricated sample data. Retention handles failed deletion counts and clears normalized/reviewer and derived payloads. Report access checks current user permissions. Optimistic case revisions return 409 on conflicting database writes; this is partial concurrency protection, not a durable queue implementation.

## Dataset and actual models

BhoomiBench generates reproducible fictional cases, SVG document cards, split metadata, field boxes, checksums, entity pairs and analytic GIS scenarios without calling the discrepancy engine to assign scenario intent. The included sample has 120 cases, 720 cards, 120 GIS scenarios and 600 entity pairs. Cards are labelled synthetic; raster scans and real farmer data are absent. Scenario tags are not a complete independently validated 16-rule ground-truth corpus.

Two actual lightweight models were trained: multinomial Naive Bayes for synthetic document text and regularized logistic regression for synthetic entity pairs. JSON checkpoints, dataset/checkpoint hashes, loss history, validation-selected entity thresholds, test metrics, confusion matrices and failures are included. Perfect results on these easy text/pair tasks are not real-world accuracy. Quality CNNs, OCR fine-tuning, satellite models and real-price valuation models were not trained. Document advice is opt-in and cannot override deterministic evidence. No model was automatically deployed.

## Product modules and remaining scope

The Lab shows actual bundled experiment artifacts through an admin-only read API. Voice has browser capability checks, explicit recognition consent, editable text, limited safe page routing and Kannada/English count summaries, with fallback when speech/voices are unavailable. Both UI additions have syntax checks only. Existing document previews, ownership graph and comparable valuation remain; dedicated lender/admin portals, complete evidence studio, mobile scan capture, offline support, complete translation, reminders and notification services remain unfinished.

The old legal snippets are treated as unreviewed and excluded from authoritative answers. Official external dataset/DPDP sources were inspected and recorded, without fabricating downloads, licenses, government responses or legal validation. Government integrations expose manual/non-live states. No deployment, paid service or external credential use occurred.

## Validation and release implications

40 portable policy/planner/dataset/model tests passed. Python sources parsed and 25 frontend TS/TSX files passed syntax transpilation. These checks do not establish full app correctness. Full pytest, TypeScript type checking/build, migrations, PostgreSQL races, Shapely intersections, report rendering and browser/mobile/audio workflows could not run. Integration tests are supplied for future execution. Some inherited tests will require fixtures and requests updated for deliberately stricter authorization and fingerprint contracts; no tests were deleted to produce the reported pass count.

Before a pilot, complete the documented dependency installation and migration rehearsal, full test suite and critical end-to-end workflow, independent all-rule dataset labels, real Kannada OCR/identity evaluation, private storage and durable jobs, backup/restore testing, security/privacy assessment and Karnataka practitioner validation. EVALUATION_REPORT.md contains reproducible commands and precise counts. KNOWN_LIMITATIONS.md lists unresolved risks.

## Packaging and baseline

The full ZIP contains source, sample data, model checkpoints, documentation, three SVG architecture diagrams, baseline hashes and an incremental binary-capable patch. The patch compares against the user-provided local source snapshot, not the inherited cumulative CHANGES.patch. Caches, virtual environments, node_modules, local databases and private uploads/reports are excluded. Apply only after verifying the baseline manifest; do not reapply historical patches.
