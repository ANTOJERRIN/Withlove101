# WithLove product and workload review

Reviewed and resumed on 7 November 2026. The product runs locally at http://127.0.0.1:8000. It has not been published to Higgsfield or another host.

## Result

The app now supports the complete software path from entered inputs to a real model output, saved account history, report reopening, JSON export, and print-to-PDF. An educational assistant works without external credentials and clearly identifies that mode. Optional AI integration keeps bounded conversation history and only shares assessment data after opt-in.

This is a functional **experimental software prototype**. It is not a validated heart-risk prediction service or a clinically ready healthcare product.

## What the analysis found

| Area | Original issue | Current behavior |
| --- | --- | --- |
| Predictions | Always selected the first probability column | Selects the configured class label from the model's classes array |
| Failed requests | Fabricated a local risk score after any API failure | Reports the failure; no substitute prediction is created |
| Input conversion | Logical-OR defaults replaced legitimate zero values, including female coding | Required fields validated and converted exactly; zero preserved |
| Incomplete form | Unmounted tab inputs could bypass browser validation | Both groups validated before any request |
| Risk bands | Backend used 35/65 while UI used 40/70 | Rounded returned score consistently uses ≤40, >40–70, >70 |
| Medical claims | Low output was described as a healthy heart | Uses experimental model-score wording and explains unknown class meaning |
| 3D view | Shipped GLB existed but main app rendered a CSS placeholder | Lazy-loaded GLB viewer with rotation, consistent color, disposal and fallback |
| Accounts | No account or history flow | Password hashing, opaque HttpOnly sessions, owned journal and deletion |
| Reports | Not implemented | Input-snapshot print report and JSON export |
| Assistant | Claimed to be online and GPT-powered regardless of configuration | Actual mode reported by the server; provider failures are explicit |
| Privacy | External script and session-replay analytics loaded on a health form | No third-party browser scripts, fonts, or analytics in the shipped page |
| Uploads / AR | Claimed medical image analysis and augmented reality without either implementation | Unsupported claims and nonfunctional flows removed |
| Build | No dependency lock; incompatible date-picker peers; unrelated integrations | Four app runtime JS dependencies, minimal build config and checked-in lockfile |
| Serving | Missing frontend origin configuration could produce undefined API URL | Combined same-origin API/static serving; development proxy for local editing |

## Model and dataset audit

The supplied artifact is a 200-tree RandomForest pipeline with median imputation and scaling. It accepts 28 input columns, including a duplicated age and a legacy disease-risk field. The UI collects 26 fields; the server supplies the repeated age and the fixed legacy disease-risk value.

Direct observations:

- Dataset: 100,000 rows, 30 columns, and 1,385,650 empty cells.
- Only 1,025 rows contain the clinical target label.
- Of those 1,025 rows, 1,012 have different clinical and lifestyle ages, and 506 have different sex/gender coding.
- The scaler was fitted on 820 samples.
- The imputer has no observed gender values during training and drops that column, leaving 27 transformed features. Entered gender therefore has no effect in this artifact.
- The model exposes class labels 0 and 1. Their medical interpretation is not established by the supplied files.

The table structure suggests clinical and lifestyle records may have been joined without matching people, but that is an inference, not verified provenance. No model retraining or medical accuracy claim was made. Simply inverting a probability column cannot solve these issues.

The revised output defaults to class 1 and exposes its class number explicitly. The 40/70 bands are interface conventions, not medically validated thresholds.

Reproduce the audit:

    .venv\Scripts\python.exe scripts\audit_model.py

Raw results are saved in [model_audit.json](test_reports/model_audit.json).

## Workload and build capability

Measured locally with Python 3.12, Node 24, a real model, and the combined API/static server. This is a bounded smoke test, not a sustained capacity test or a performance SLA.

| Measurement | Observed |
| --- | --- |
| Initial JavaScript, gzip | 70.39 KB |
| Lazy 3D engine, gzip | 152.20 KB |
| Lazy viewer code, gzip | 1.89 KB |
| CSS, gzip | 13.16 KB |
| Bundled heart asset, raw | 90,652 bytes |
| Model artifact, raw | 2,304,965 bytes |
| Server resident working set after checks | About 167 MB on this Windows machine |
| Serial prediction median, 15 requests | 40.82 ms |
| Serial prediction p95 | 60.19 ms |
| Eight concurrent predictions, median | 170.61 ms |
| Health checks, concurrency 8, median | 22.22 ms |
| Repeated example scores | Deterministic |

Values are from [workload.json](test_reports/workload.json). The previous simpler measurement was faster; use these later figures for this checkout. Windows private commit and Linux container resident memory are not equivalent; container memory requirements remain unmeasured.

The server uses gzip, immutable caching for hashed static assets, no-cache HTML, and no-store API responses. The viewer loads near the viewport, caps device pixel ratio at 1.5 and rendering at approximately 30 fps, and stops rendering offscreen or in a hidden document. Reduced-motion preference disables automatic rotation.

CPU inference runs in the API thread pool with a single native forest worker and a lock. This prevents unbounded nested forest parallelism; prediction bursts queue. Health and chat handlers stay separate. Password hashing is intentionally expensive, so registration/login bursts may dominate CPU.

The journal uses indexed SQLite with WAL mode. Deploy one instance with a persistent volume for this version. Multiple replicas require a shared database and limiter. The current rate limits are 30 prediction/chat requests per minute per client/path and 10 authentication writes per minute per client/path. These are process-local limits, not a distributed abuse-protection system.

A single persistent Python service is the simplest fit for the current product. Vercel can host a separate static frontend, but the database file must not be placed on ephemeral serverless storage. No hosting cost or maximum-user estimate is claimed from this small benchmark.

## Verification

- Production frontend compilation: passed.
- Python API checks: 24 passed. Real-model parity, label ordering, zero inputs, validation, missing-model errors, account isolation, logout, session expiry, journal deletion, account cascade deletion, provider mocks, sharing opt-in, request size, origin, rate limits, and pagination.
- React DOM checks: 10 passed. Startup, honest assistant mode, complete example flow, missing fields across tabs, zero preservation, service failure, reset, guest journal, guide, chat privacy, and retry behavior.
- Local HTTP checks: document, compiled JavaScript, favicon and heart asset returned 200. Gzip, hashed-asset caching and content-security policy confirmed.
- No actual AI-provider request: configured credentials were unavailable. Provider success/error behavior was tested with mocks.
- Real browser visual, mobile, WebGL and PDF-save checks remain unverified. Browser connection was unavailable; the installed native browser was minimized and the available wrapper could not restore it.
- Dockerfile supplied but unbuilt: Docker unavailable.

Tests use temporary databases and disposable generated test identities. No live patient records were used.

## Work still required for a public healthcare product

1. Obtain an appropriately consented dataset with verified joins, label definitions and test-code encodings. Retrain without duplicated or outcome-derived features and evaluate on independent data.
2. Establish model calibration, population suitability, and clinician-reviewed interpretation before showing personal medical risk.
3. Review real browser rendering, assistive technology, touch behavior, WebGL failure handling, and exported PDF layout.
4. Validate the container and persistent-volume deployment under realistic load. Add shared rate limits, backups, retention policies, monitoring and capacity testing.
5. Add verified email and account recovery, stronger account protections and appropriate data-at-rest controls before accepting sensitive patient data.
6. Configure and evaluate a real AI provider if free-form answers are needed. No image/video/audio-generation product or unrelated autonomous agent framework was added.

## Primary references checked

The class-column fix follows the [scikit-learn class-order contract](https://scikit-learn.org/1.8/modules/generated/sklearn.ensemble.RandomForestClassifier.html). Emergency copy points to [American Heart Association warning signs](https://www.heart.org/health-topics/heart-attack/warning-signs-of-a-heart-attack). These references do not validate the bundled model.
