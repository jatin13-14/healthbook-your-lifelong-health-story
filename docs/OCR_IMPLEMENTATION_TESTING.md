# HealthBook — OCR implementation and testing

## What changed

The scanner is integrated into the existing React/Vite dashboard and Django REST API, not a new application. Open **Health Records → View report → Scan report page**. The left panel is an original-color page rendering. **Original file** downloads the identical uploaded bytes. The right panel uses the same image with numbered, clickable text bounding boxes; translations and extracted text never modify the left preview. Scan all pages sequentially or stop issuing requests, navigate one page at a time, and inspect report highlights or ask a question about the whole scanned report or one selected text region.

### Confirmed versus unverified hypotheses

* Confirmed in the previous main code: 15 MiB upload cap; no backend OCR endpoints, document-relative evidence, or source-grounded question endpoint. The earlier scanner feature branch did not include matching backend OCR integration. The supplied Fortis PDF is 58,896,288 bytes and 24 pages; the old upload cap would reject it.
* Confirmed in the new smoke test before the final concurrency tuning: Fortis pages 1, 2, 13 and 24 generated respectively 37, 52, 131 and 244 OCR regions. Regions with minimum token confidence below 0.80: 23, 44, 39 and 98. This is evidence of uncertainty, not a measured character accuracy rate. Per-page times on the test host were 5.89, 5.85, 8.63 and 13.93 seconds, not measured on the user's Mac.
* Potential causes of errors: handwriting, page rotation, low contrast, labels inside graphics, medical abbreviations, mixed columns, small type and wrong OCR language packs. Verify against a manually transcribed, de-identified reference. OCR confidence is not calibrated clinical confidence.
* The first version does not analyze pathology in X-rays, CT images, angiography or heart diagrams. It extracts visible text only; unlabeled anatomy must remain unidentified, not guessed.

## Architecture and API

* Upload: PDF/JPG/JPEG/PNG/WEBP, 64 MiB, at most 60 PDF pages, 12 megapixel image/rendering budget. Original stored outside public media with an opaque private attachment reference scoped to the authenticated patient. Existing legacy local media is read only in DEBUG with a record ownership check; re-upload or securely migrate existing originals before production. Direct legacy report media URL is blocked by Django. The server must also block such URLs at reverse proxy/CDN level.
* Extraction: PDFium renders original color, uses embedded text when substantial and page has no embedded image objects, otherwise Tesseract OCR with grayscale/contrast and fallback layout mode. Normalized page-relative coordinates and minimum-word OCR confidence identify evidence. Cache by record, SHA-256, source OCR language and page. Text layer is unverified too. Cache is deleted with record; original file retention/cleanup remains an explicit operational task.
* Local translation: English/source is the default, regional output language choices include Hindi, Bhojpuri, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu and Assamese. Hindi OCR pack reads Devanagari (not proof of Bhojpuri language accuracy). OCR and output language are separate. Ollama only on loopback; no cloud PHI transfer. Missing/invalid model output retains source text. Numbers and selected units must match exactly; this does not verify negation, terminology or meaning. Always show unverified status.
* Highlights: extractive candidate lines and nearby lines, not generated diagnosis or medical advice. Questions retrieve original evidence; optional local model chooses existing IDs, never supplies unsupported medical claims. Coverage shown; insufficient evidence abstains. Translations should be evaluated with native-language reviewers; no claim of fluent clinical translation.

| Method | Endpoint (relative to /api/health-records/:id/) | Purpose |
|---|---|---|
| GET | original/ | Owner-scoped original bytes |
| GET | scan/ | Page count, language packs, cache status |
| GET | scan/pages/:page/image/ | Original page rendering |
| POST | scan/pages/:page/ | Extract/cache a page; source_language |
| POST | scan/translation/ | page, source_language, language, ids (max 12) |
| POST | scan/question/ | source_language, language, question, selected_ids |

Token authentication required; owner derived from authenticated Django patient. No file URL supplied by caller is fetched over network.

## Local Mac testing (existing clone)

Open the repository in a terminal. Before switching branches, commit or stash your own uncommitted changes.

    git fetch origin
    git switch feature/healthbook-ocr-integration
    brew install tesseract
    brew install tesseract-lang  # only if extra packs needed; can be large
    tesseract --list-langs

Use existing Python 3.12+ environment (Django 6 requirement), no heavy model required for English OCR. Keep at least 2 GB free for dependencies and scratch files. In the backend terminal:

    cd backend
    source .venv/bin/activate  # or create with python3.12 -m venv .venv
    python -m pip install -r requirements.txt
    python manage.py migrate
    python manage.py test api.tests_report_scan
    python manage.py runserver 127.0.0.1:8001

In app-root terminal:

    npm ci
    npm test
    npm run dev -- --host 127.0.0.1 --port 8081

Open http://127.0.0.1:8081, sign in with existing patient account, upload the original report, then open report and scan pages. Inspect page 1, page 2, charts, results and diagrams individually.

For optional local translation/evidence selection, start Ollama in another terminal and choose an already installed model from 'ollama list'. Set OLLAMA_REPORT_MODEL to its actual installed name before Django starts (e.g. through backend/.env). The user's small qwen3:0.6b model is only a smoke-test candidate; do not use it for medical translation without evaluation. OCR stays operational without Ollama. Do not download large models on the 8 GB Mac without checking available disk and memory first.

## Acceptance gates before production (proposed, not achieved)

| Test | Release gate |
|---|---|
| Original document | SHA-256 of download equals original for every fixture; displayed page/rotation matches selected page |
| Auth boundary | zero cross-patient reads/writes/deletes or public report URLs |
| Printed legible PDF corpus | >= 98% character accuracy on de-identified, independently labelled text; 100% preservation or explicit rejection for critical numeric values, units and signs |
| Handwriting, diagrams, poor scans | 100% of unreadable/unsupported examples flagged; no unsupported anatomical or pathology labels |
| Region matching | >= 95% of sampled visible text regions with intersection-over-union >= 0.7 |
| Hindi/Bhojpuri/other target languages | clinician + native-language review of medical meaning, negation, units and numbers; 100% of critical terminology preserved or rejected; unsupported model/language shown unavailable |
| Q&A | 100% answers linked to actual source blocks and correct pages; unrelated questions abstain; no invented clinical statements |
| Performance | Test all 24 Fortis pages on the target Mac; target p95 OCR <= 30 sec/page, peak process RSS <= 1.5 GB; no OOM, no huge page batch in memory |
| Regression | Django check, all backend/frontend tests, typecheck and production build pass |

## Next integration phase, Codex-ready prompts

1. "In the existing HealthBook repo, add a de-identified golden OCR corpus with native PDFs, scan-only and mixed PDFs, rotated pages, multi-column lab tables and Devanagari. Measure CER/WER, exact critical-value preservation and box IoU; retain original source IDs. Never commit real patient documents."
2. "Improve orientation, deskew and table row/column parsing while preserving transform mappings to the original page. Reject uncertain digit/unit parsing and never infer missing values. Add regression tests."
3. "Implement reviewed regional translation with native speakers and clinical validation, including Bhojpuri. Preserve source IDs, numeric values, units, laterality and negation. Show unavailable on failure; do not label any unverified medical interpretation as fact."
4. "Move OCR to bounded authenticated background jobs with per-patient throttles, cancel/retry, encrypted private storage, lifecycle controls, safe audit logging and deployment tests. Migrate old reports safely; never expose media routes. Add validated citations to contextual explanations only; do not auto-diagnose imagery."
