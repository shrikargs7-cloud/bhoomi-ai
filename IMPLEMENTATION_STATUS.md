# Implementation status

This matrix distinguishes policy tests and synthetic experiments from full application validation. No whole phase is claimed production-ready. Detailed original-request bullet coverage is in REQUEST_COVERAGE.csv.

| Feature | Status | Implementation | Evidence / limitation |
|---|---|---|---|
| Audit and baseline | Partially implemented | README.md; BASELINE_MANIFEST.json; EVALUATION_REPORT.md | Source/route/config inspection and baseline command attempts; entire runtime not audited |
| R8 strict matching | Completed and tested (policy); integration unvalidated | backend/app/core/charges.py; backend/app/discrepancy/rules_extended.py | 10 charge policy tests; test_v2_regressions.py written but not executed |
| All application statuses retain blockers | Completed and tested (pure planner) | backend/app/resolution/planner.py; backend/tests_portable/test_resolution.py | Every status tested against active and vanished blocking issues |
| Exact resolution upload bindings | Implemented but not fully tested | backend/app/core/evidence.py; backend/app/api/routers/resolution.py | Core hash/version/run/issue policy tested; API/database path not executed |
| Stale approvals and rejection precedence | Implemented but not fully tested | backend/app/db/repository.py; backend/app/core/evidence.py | Pure snapshot/rejection tests pass; persisted audit invalidation not executed |
| Rule assessment and independent failure handling | Implemented but not fully tested | backend/app/discrepancy/engine.py; assessability.py; schemas.py | No-evidence and failure policy tests pass; engine integration regression unexecuted |
| Concurrent analysis and review writes | Partially implemented | backend/app/db/models.py; backend/app/main.py; repository.py | Optimistic case revision and busy-job review gate coded; PostgreSQL/race tests not run |
| All R1-R15 rule robustness | Partially implemented | backend/app/discrepancy/engine.py; rules_extended.py | Base failure isolation, R8 fixes and assessability added; all-rule semantics not exhaustively validated |
| Evidence-first findings and stable identities | Implemented but not fully tested | backend/app/core/evidence.py; backend/app/models/schemas.py | Stable identity/snapshot tests pass; no complete source-page/box audit |
| Polygon holes/MultiPolygons/CRS/coordinates | Implemented but not fully tested | backend/app/core/geometry.py; backend/app/services/geo_overlap.py | 7 geometry/augmentation core tests; Shapely intersections not executed |
| Duplicate/conflicting parcel versions | Implemented but not fully tested | backend/app/services/geo_overlap.py | Core identity scoping tested; actual spatial deduplication unexecuted |
| Map layers/intersections/perimeter/export | Partially implemented | backend/app/api/routers/gis_valuation.py; webapp/src/components/gis/LeafletParcelMap.tsx | API overlap geometry/perimeter/export and hole rendering coded; dedicated intersection UI unimplemented |
| Satellite/land-use/historical imagery intelligence | Blocked by external data and unimplemented analytics | datasets/external_manifest.json | Official access/licensing sources recorded; no scenes downloaded or models trained |
| Reproducible synthetic cases/documents | Completed and tested (limited sample) | backend/bhoomibench/generate.py; datasets/smoke | 120 cases, 720 SVG cards; hash/split/box validation passed |
| All-rule ground truth / realistic Kannada / full target dataset | Partially implemented | DATASET_CARD.md; datasets/smoke | Scenario intent tags are not full ground truth; no 30000 scans or genuine Kannada corpus |
| Raster augmentation | Partially implemented | backend/bhoomibench/augment.py | Box rotation policy tested; Pillow transformations not executed; other transforms absent |
| Case/family/template splitting and dataset validation | Completed and tested (synthetic scope) | backend/bhoomibench/validate.py | Case/family/template checks, source/page checksums and bounds validated |
| External dataset acquisition | Blocked by external access/license review | datasets/external_manifest.json | Publisher landing pages inspected; no dataset downloads or invented checksums |
| ML-Q quality model | Not implemented | KNOWN_LIMITATIONS.md | Existing heuristic retained; no trainable quality model run |
| BhoomiOCR engine/fine tuning/CER/WER | Partially implemented | backend/app/document_processing/ocr.py; core/fonts.py | Existing OCR retained; font portability and honest conditional skips added; no OCR evaluation or fine tuning |
| ML-DOC classification baseline | Completed and tested (synthetic experiment) | backend/bhoomibench/train.py; models/experimental | Actual trained NB and 108 held-out text tests; no real land-record accuracy claim |
| ML-ENTITY baseline | Completed and tested (synthetic experiment) | backend/bhoomibench/train.py; models/experimental | Actual logistic training, validation threshold and 90 held-out pairs; no auto merges |
| ML-GEO land-cover model | Blocked by external data; not implemented | datasets/external_manifest.json | No scenes/labels/training |
| ML-VALUE real valuation model | Blocked by legitimate labelled data | backend/app/services/valuation.py; KNOWN_LIMITATIONS.md | Existing comparable calculator retained; no fabricated-price training |
| Model registry/checkpoints/advisory inference | Partially implemented | models/experimental/registry.json; backend/app/services/model_inference.py | Actual checkpoint hashes and measured metrics; runtime advice integration not exercised |
| Bhoomi Lab | Partially implemented | backend/app/api/routers/lab.py; webapp/src/pages/LabPage.tsx | Read-only actual inventory, metrics and matrices; frontend syntax only, no augmentation studio/training control |
| Evidence Studio | Partially implemented (existing) | webapp/src/components/DocumentEvidenceModal.tsx; documents.py | Existing previews/corrections retained; no redesigned studio or farmer proposal workflow |
| BhoomiGraph advanced ownership | Partially implemented (existing) | backend/app/ownership/resolver.py; webapp/src/components/ownership/OwnershipFlowGraph.tsx | Existing graph retained; no new complete relationship/identity-validation module |
| BhoomiResolve / Track | Partially implemented | backend/app/resolution; webapp/src/pages/ResolvePage.tsx | Safety gates and draft guidance qualification added; reminders/followups/notifications absent |
| Browser voice and text fallback | Implemented but not fully tested | webapp/src/pages/VoicePage.tsx | Consent, STT/TTS capability detection, editable text and page routing coded; no browser validation |
| Full bilingual accessibility / mobile capture / offline | Partially implemented | webapp/src/i18n/strings.ts; VoicePage.tsx | Existing localization plus new limited voice content; no complete translation/camera/offline workflow |
| Bhoomi Finance / lender portal | Partially implemented (existing valuation only) | backend/app/services/valuation.py; gis_valuation.py | Farmer-submitted comparables cannot self-verify; institutional portal/consent model absent |
| Bhoomi Verify authenticity screening | Partially implemented (existing hashing) | backend/app/db/repository.py; document_processing/parser.py | Existing hashes/duplicates retained; no digital trust-chain/authoritative QR/forensics verification |
| Legal/knowledge RAG / reviewed source registry | Partially implemented | backend/app/services/legal_rag.py | Unreviewed corpus excluded from answers; full versioned ingestion/embeddings/review infrastructure absent |
| Form 21 automation | Blocked by professional validation; not implemented | KNOWN_LIMITATIONS.md | No submission-ready statutory template generated |
| Role-specific portal / reviewer assignment | Partially implemented | backend/app/core/auth.py; api/routers/cases.py; models.py | Owner/admin reviewer grants/revokes coded; dedicated four-role portal UX and lender role absent |
| Security/privacy pass | Partially implemented | SECURITY.md; core/auth.py; api/routers/documents.py | Tightened guards implemented; no full security audit or claimed certification |
| Retention and deletion | Implemented but not fully tested | backend/app/core/retention.py; documents.py | Delete failure accounting and derived data scrub coded; real filesystem/database failure cases not executed |
| Production infrastructure / durability / storage | Partially implemented | docker-compose.yml; backend/Dockerfile; DEPLOYMENT_GUIDE.md | Config/CI/readiness changed; no durable queue/S3/PostGIS/monitoring/backup drill |
| Government live integrations | Blocked by provider authorization | backend/app/services/integrations.py | Manual provider states only; no live endpoint/credential fabricated |
| LangGraph worker architecture | Partially implemented (existing) | backend/app/workflows/pipeline.py | Existing graph retained, failed-rule state improved; no complete new worker timeout schemas |
| UI polish and role-specific dashboards | Partially implemented | webapp/src/components/BhoomiShell.tsx; LabPage.tsx; VoicePage.tsx | Added status/demo/Lab/voice views; comprehensive redesign and mobile audit not done |
| Full testing/E2E/migrations/OCR/browser | Blocked by local dependencies; partially implemented tests | EVALUATION_REPORT.md; backend/tests/test_v2_regressions.py | 40 portable tests passed; full integration suite not collected |
| Docs/architecture diagrams/technical report/status matrix | Completed (artifact validation) | README.md; TECHNICAL_REPORT.md; docs/*.svg; REQUEST_COVERAGE.csv | Documentation reflects measured work, unvalidated integration and remaining scope |
| Public deployment or paid services | Not performed as instructed | DEPLOYMENT_GUIDE.md | No deployment or external credential use |
