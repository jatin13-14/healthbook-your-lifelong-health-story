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

## Phase 2 — detailed multilingual report understanding

The Dec 28 screenshot showed that the split viewer and region labels already worked, but the page displayed “Local translation model is not configured” and the question about the report summary returned no matching excerpts. The old keyword-based endpoint was not a natural-language explanation engine.

### New flow (existing report viewer)

- Scan the current page (or all pages). The original panel, byte download, existing OCR boxes and language selector are unchanged.
- The right panel automatically requests a structured explanation of the scanned page in the selected output language. Choose **All scanned pages** for sequential per-page summaries and a report-wide overview. Only processed pages are included: the UI shows scanned coverage and pages represented in the AI input. Long reports use bounded sampled evidence for the overall answer; individual summaries are available for all scanned pages.
- The backend uses native PDF text or OCR for PDF/image input. The optional local vision-language model receives the rendered page and detects document categories and visual elements (handwritten labels, table, diagram, medical image, stamp). It may return a *tentative literal transcription*, cached separately from OCR boxes by page/model. Visual candidates cite the whole source page, not a fabricated bounding box.
- The user can ask in Hindi, Bhojpuri, English or other supported input languages. The answer is requested in the selected output language irrespective of question language. A clicked OCR region or visual reading scopes the question to that page/source. Changing language automatically regenerates both summary and the last answer.
- Regional text headings are localized for English, Hindi and Bhojpuri. Other output languages use the AI's target-language content, not fully localized UI chrome. OCR label translation is optional so the summary is not delayed by dozens of separate translation requests.
- Every explanation section cites known source IDs. Unknown references, newly introduced numeric values/units, and obvious wrong-script target-language outputs are rejected. These checks are not a substitute for medical or linguistic validation; source text may be misread, and text generation may misinterpret even correct citations. Visual-only/low-confidence evidence is flagged. No autonomous interpretation of medical imaging, diagnosis, treatment decision or recommendation. Written advice may be described as documented, not endorsed. If no reliable answer, the system abstains.

### Mac setup (local model required)

Ollama must run locally. For the 8 GB Apple Silicon Mac, begin with the small Qwen3-VL 2B model, a candidate for testing—not clinically validated. Ollama lists the download at approximately 1.9 GB. Confirm your available disk and update Ollama to a version supporting Qwen3-VL (at least 0.12.7).

    ollama serve
    # In another terminal:
    ollama pull qwen3-vl:2b
    ollama list

The backend automatically discovers the exact locally installed qwen3-vl:2b tag using the loopback Ollama API. No API key and no cloud API is required; do not configure cloud tags or remote Ollama endpoints. If you previously set an old text model in backend/.env, use:

    OLLAMA_REPORT_MODEL=qwen3-vl:2b
    OLLAMA_REPORT_VISION_MODEL=qwen3-vl:2b

Reuse one model for both tasks, keep Ollama local; if available configure OLLAMA_NO_CLOUD=1 in the Ollama server environment. A single model request runs at a time to reduce memory pressure. Page-level visual readings reuse the DB cache across languages. Long PDFs can take minutes; stop the summary queue or select the current page to reduce latency. In-flight local inference may finish after cancellation.

    git fetch origin
    git switch feature/healthbook-ocr-integration
    git pull --ff-only
    cd backend
    source .venv/bin/activate
    pip install -r requirements.txt
    python manage.py migrate
    python manage.py runserver 8001

In another terminal at the root: `npm ci`, then `npm run dev -- --port 8081`. Open the report, scan, select Hindi, and ask "रिपोर्ट क्या कहना चाहती है?" Select an annotation and ask "इस हिस्से का मतलब क्या है?" Repeat with Bhojpuri. Existing uploads can reuse OCR cache; no re-upload needed unless legacy paths are unavailable.

### Owner-scoped APIs

- POST scan/understanding/ — page, source_language, language. Returns structured sections, classification, visual candidates, IDs, status and coverage. The page must already have OCR cached.
- POST scan/answer/ — question, language, source_language, optional selected_ids and page. Retrieves across scanned OCR plus previously generated page-level vision candidates; generic summaries use a page-balanced sample; a question can use multilingual query expansion. Unscanned pages are never presented as reviewed.
- GET scan/ — now reports actual local model availability (ai.ready, ai.vision_ready), rather than assuming an environment variable means the model is running.

### Validation

Synthetic tests exercise Hindi/Bhojpuri summary and question contract, visual read caching, citations and numeric guards, missing-model state, source-region scope and cross-patient access. Frontend tests cover summary language switching, unchanged original, natural-language Hindi questions and re-answering on language change. Model outputs in these tests are mocked; actual local Qwen inference, recognition quality on handwritten cardiology documents, translation accuracy and target-Mac latency still require manual acceptance testing. Never deploy these explanations as clinical advice. No real patient report content is committed.
