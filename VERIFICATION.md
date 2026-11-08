# WithLove product verification

The user journey is: enter clinical and lifestyle inputs in the Emergent UI, submit to the Python API, receive a real model output, save under an account, reopen the saved input snapshot, export or print a report, and manage the account's data.

Latest test result, 8 November 2026: **31 backend tests passed, 17 frontend tests passed, production compilation passed, and the real HTTP product flow passed.** Theme persistence, system appearance changes, submission retry keys, account isolation and concurrent retries are included. The live homepage and theme startup script returned HTTP 200, and readiness reported ready. Results are recorded in `test_reports/product_verification.json`. These checks establish the local software flows, subject to the limits below.

## API coverage

| API | Purpose | Verification |
| --- | --- | --- |
| GET /api/ | Service identity | Real HTTP |
| GET /api/health | Model and assistant mode | Real HTTP and API tests |
| GET /api/ready | Model and database readiness | Real HTTP and degraded-state API tests |
| GET /api/feature-info | 26-field form schema | Real HTTP and UI/API tests |
| POST /api/predict | Guest or saved assessment | Real model, invalid values, zero preservation, expired session, unavailable model |
| POST /api/auth/register | Create account and session | Real HTTP, duplicate email, password hashing, UI flow |
| POST /api/auth/login | Resume account | Real HTTP, incorrect password, journal persistence |
| GET /api/auth/me | Current session | Real HTTP and expired-session tests |
| POST /api/auth/logout | End session | Real HTTP and UI flow |
| GET /api/assessments | Private paginated journal | Real HTTP, ownership, pagination, UI flow |
| DELETE /api/assessments/{id} | Remove a saved report | Real HTTP, ownership, UI confirmation flow |
| DELETE /api/auth/account | Remove account, sessions and reports | Real HTTP and database cascade checks |
| POST /api/chat | Educational or configured AI assistant | Real HTTP educational mode; provider success/failure and opt-in sharing tested with mocks |

## Reliability refinements

- Frontend requests stop after 40 seconds with a retryable message. Network failures have a readable connection error.
- Resetting or signing in invalidates pending UI assessment responses. A response cannot repopulate a cleared report.
- An expired account session cannot silently convert a submission into an unsaved guest assessment. The API clears the stale cookie and returns 401; the UI preserves entered inputs and prompts sign-in.
- Validation errors omit submitted values and internal validator context. Passwords and medical inputs are not reflected in error payloads.
- The legacy disease-risk input is fixed to zero and cannot be overridden by API clients.
- API errors, including origin and size rejections, receive no-store and security headers.
- Database errors return a generic retryable 503. Readiness verifies both model availability and initialized storage.
- Signed-in submissions use account-scoped idempotency keys. Sequential or concurrent retries create one report, while a reused key with changed inputs returns 409. Guest submissions create no saved retry records. The new table is created automatically alongside the existing schema without rewriting account or report data.
- Light, dark and system themes share surface tokens across cards, forms, chat, dialogs and history. The preference persists across navigation/reload and follows system changes in system mode. An external same-origin startup script resolves appearance before React loads; print reports retain a light background.
- The seven checked text/background token pairs (primary and secondary text, accent text in both themes, and primary button text) have contrast ratios from 4.66:1 to 15.09:1. This is a token check; rendered visual accessibility remains subject to browser review.

## Repeatable checks

Run from the project directory:

```text
.venv\Scripts\python.exe -m pytest
set CI=true
npm.cmd --prefix frontend test -- --watchAll=false --runInBand
npm.cmd --prefix frontend run build
.venv\Scripts\python.exe scripts\verify_product.py
```

The HTTP script launches a separate loopback server with a temporary database, synthetic identities and disabled AI credentials. It checks static assets as well as API operations and removes its server and test database afterwards.

## Practical limits

- React DOM tests verify interaction and rendered data; they do not replace real-browser rendering checks.
- Browser access was unavailable and the native browser was minimized without a supported restore action. Mobile rendering, WebGL interactions, and browser PDF saving remain unverified. The print action and report snapshot are covered by UI tests.
- Live AI requires private configuration. No provider request is claimed from mock tests.
- Docker packaging is supplied but has not been built here. Cloud deployment, recovery/email verification, multi-instance storage and shared rate limits remain outside the verified local product.
- The supplied model remains clinically unvalidated. Software flow verification does not validate its medical accuracy.
