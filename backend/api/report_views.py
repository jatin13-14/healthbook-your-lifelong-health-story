"""Authenticated, local-only access to report originals and extracted evidence."""
import hashlib
import io
import os
import re
import uuid
from pathlib import Path
from django.conf import settings
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import HealthRecord, ReportScanPage, ReportVisualPage
from .report_ocr import FORMATS, ScanError, page_count, render_page, extract_page, ranked_evidence, installed_languages
from .report_language import LANGUAGES, translate, select_evidence, model_status, LanguageUnavailable
from .report_understanding import document_kind, visual_page, attach_visual, explain

MAX_BYTES = 64 * 1024 * 1024
LANG_RE = re.compile(r"[a-z]{3}(?:\+[a-z]{3}){0,2}")
NAME_RE = re.compile(r"[0-9a-f]{32}\.(?:pdf|jpg|jpeg|png|webp)")


def owner(request):
    patient = getattr(request.user, "patient_profile", None)
    if not patient:
        raise PermissionDenied("An authenticated patient profile is required.")
    return patient.uuid


def root():
    directory = Path(os.environ.get("REPORT_PRIVATE_ROOT", str(settings.BASE_DIR / "private_reports"))).resolve()
    if directory.is_relative_to(Path(settings.MEDIA_ROOT).resolve()):
        raise ValidationError("Private report storage must be outside public media.")
    return directory


def new_attachment(request, upload):
    patient = owner(request)
    extension = Path(upload.name).suffix.lower()
    if extension not in FORMATS or not 0 < upload.size <= MAX_BYTES:
        raise ValidationError("Upload a PDF, JPG, PNG or WEBP up to 64 MiB.")
    directory = root() / str(patient)
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if directory.resolve() != directory:
        raise ValidationError("Invalid storage directory.")
    name = uuid.uuid4().hex + extension
    path = directory / name
    try:
        with path.open("xb") as dest:
            os.chmod(path, 0o600)
            total = 0
            for chunk in upload.chunks():
                total += len(chunk)
                if total > MAX_BYTES:
                    raise ValidationError("Document exceeds 64 MiB.")
                dest.write(chunk)
        page_count(path)
    except (ScanError, ValidationError) as exc:
        path.unlink(missing_ok=True)
        raise ValidationError(str(exc)) from exc
    except OSError as exc:
        path.unlink(missing_ok=True)
        raise ValidationError("Could not store document.") from exc
    return f"private:{patient}/{name}"


def resolve_attachment(patient, ref, record=None):
    prefix = f"private:{patient}/"
    if isinstance(ref, str) and ref.startswith(prefix) and NAME_RE.fullmatch(ref[len(prefix):]):
        directory = root() / str(patient)
        path = directory / ref[len(prefix):]
        if directory.resolve() != directory or path.resolve() != path:
            raise NotFound("Document unavailable.")
    elif (settings.DEBUG and record and isinstance(ref, str)
          and ref.startswith("/media/health_records/")
          and NAME_RE.fullmatch(ref.removeprefix("/media/health_records/"))
          and not HealthRecord.objects.filter(file_url=ref).exclude(user_id=patient).exists()):
        directory = Path(settings.MEDIA_ROOT).resolve() / "health_records"
        path = directory / ref.removeprefix("/media/health_records/")
        if path.resolve() != path:
            raise NotFound("Document unavailable.")
    else:
        raise NotFound("Document unavailable. Re-upload legacy or external documents to scan securely.")
    if not path.is_file() or not 0 < path.stat().st_size <= MAX_BYTES:
        raise NotFound("Document unavailable or exceeds 64 MiB.")
    return path


def owned_record(request, pk):
    return get_object_or_404(HealthRecord, pk=pk, user_id=owner(request))


def source(request, pk):
    record = owned_record(request, pk)
    path = resolve_attachment(record.user_id, record.file_url, record)
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    return record, path, digest


def lang(request):
    value = request.data.get("source_language", "eng")
    if not isinstance(value, str) or not LANG_RE.fullmatch(value):
        raise ValidationError("Invalid source OCR language.")
    return value


def target(request):
    value = request.data.get("language", "en")
    if not isinstance(value, str) or value not in LANGUAGES:
        raise ValidationError("Unsupported translation language.")
    return value


def no_store(response):
    response["Cache-Control"] = "private, no-store"
    return response


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def original(request, pk):
    record = owned_record(request, pk)
    path = resolve_attachment(record.user_id, record.file_url, record)
    return no_store(FileResponse(path.open("rb"), as_attachment=True,
                                 filename="original-report" + path.suffix, content_type=FORMATS[path.suffix]))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def metadata(request, pk):
    record, path, digest = source(request, pk)
    try:
        count = page_count(path)
    except ScanError as exc:
        raise ValidationError(str(exc)) from exc
    try:
        languages = sorted(installed_languages() - {"osd"})
    except ScanError:
        languages = []
    cached = list(ReportScanPage.objects.filter(record=record, source_sha256=digest)
                  .values_list("source_language", "page"))
    status = model_status()
    return no_store(Response({"pages": count, "source_sha256": digest, "source_languages": languages,
                     "languages": LANGUAGES, "translation_configured": status["ready"], "ai": status,
                     "cached": cached, "extension": path.suffix}))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def page_image(request, pk, page):
    record = owned_record(request, pk)
    path = resolve_attachment(record.user_id, record.file_url, record)
    try:
        image, _ = render_page(path, page)
    except ScanError as exc:
        raise ValidationError(str(exc)) from exc
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return no_store(HttpResponse(buf.getvalue(), content_type="image/png"))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def scan_page(request, pk, page):
    record, path, digest = source(request, pk)
    language = lang(request)
    if not 1 <= page <= 60:
        raise ValidationError("Invalid page.")
    lookup = dict(record=record, source_sha256=digest, source_language=language, page=page)
    cached = ReportScanPage.objects.filter(**lookup).first()
    if cached:
        return no_store(Response(cached.payload))
    try:
        payload = extract_page(path, page, language)
    except ScanError as exc:
        raise ValidationError(str(exc)) from exc
    cached, _ = ReportScanPage.objects.get_or_create(**lookup, defaults={"payload": payload})
    return no_store(Response(cached.payload))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def translation(request, pk):
    record, _, digest = source(request, pk)
    language = lang(request)
    target_language = target(request)
    page, ids = request.data.get("page"), request.data.get("ids")
    if type(page) is not int or not isinstance(ids, list) or len(ids) > 12 or any(not isinstance(i, str) for i in ids):
        raise ValidationError("Supply a scanned page and up to 12 source IDs.")
    cached = get_object_or_404(ReportScanPage, record=record, source_sha256=digest,
                               source_language=language, page=page)
    blocks = {b["id"]: b for b in cached.payload["blocks"]}
    if any(i not in blocks for i in ids):
        raise ValidationError("Unknown source ID.")
    return no_store(Response(translate([blocks[i] for i in dict.fromkeys(ids)], target_language)))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def question(request, pk):
    record, path, digest = source(request, pk)
    language = lang(request)
    target_language = target(request)
    query = request.data.get("question", "")
    selected = request.data.get("selected_ids", [])
    if not isinstance(query, str) or len(query) > 1000 or not isinstance(selected, list) or len(selected) > 20 or any(not isinstance(i, str) for i in selected):
        raise ValidationError("Invalid question or selected source IDs.")
    scans = list(ReportScanPage.objects.filter(record=record, source_sha256=digest, source_language=language).order_by("page"))
    all_blocks = [b for scan in scans for b in scan.payload["blocks"]]
    lookup = {b["id"]: b for b in all_blocks}
    if any(i not in lookup for i in selected):
        raise ValidationError("Unknown source ID.")
    candidates = [lookup[i] for i in dict.fromkeys(selected)] if selected else ranked_evidence(all_blocks, query.strip() or None)
    if query.strip():
        if not candidates and not selected and os.environ.get("OLLAMA_REPORT_MODEL"):
            # Multilingual questions may have no lexical overlap with English sources.
            # Limit context and abstain if the model is unavailable.
            candidates = all_blocks[:24]
            evidence, method = select_evidence(query.strip(), candidates, fallback=False)
        else:
            evidence, method = select_evidence(query.strip(), candidates)
    else:
        evidence, method = candidates[:5], "extractive"
    try:
        total = page_count(path)
    except ScanError as exc:
        raise ValidationError(str(exc)) from exc
    return no_store(Response({"evidence": evidence, "method": method,
                     "translation": translate(evidence, target_language),
                     "pages_scanned": [s.page for s in scans], "total_pages": total,
                     "status": "review_required" if evidence else "insufficient_evidence",
                     "message": "Related source excerpts only; not a diagnosis or treatment recommendation." if evidence
                     else "No reliable matching excerpts found in scanned pages. Scan more pages or select a text region."}))


def get_visual(scan, path, status, *, create=False):
    """Cache page-level visual candidates independently of the selected output language."""
    if not status["vision_ready"]:
        return None, "unavailable"
    key = "v2:" + status["vision_model"]
    cached = ReportVisualPage.objects.filter(scan=scan, model_key=key).first()
    if cached:
        return cached.payload, "review_required"
    if not create:
        return None, "not_processed"
    try:
        payload = visual_page(path, scan.page, status["vision_model"])
    except (ScanError, LanguageUnavailable):
        return None, "unavailable"
    cached, _ = ReportVisualPage.objects.get_or_create(scan=scan, model_key=key, defaults={"payload": payload})
    return cached.payload, "review_required"


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def understanding(request, pk):
    """Return a source-linked, target-language explanation for a scanned page."""
    record, path, digest = source(request, pk)
    language, target_language = lang(request), target(request)
    page = request.data.get("page")
    if type(page) is not int or not 1 <= page <= 60:
        raise ValidationError("Select a scanned page.")
    scan = get_object_or_404(ReportScanPage, record=record, source_sha256=digest,
                             source_language=language, page=page)
    status = model_status()
    visual, visual_status = get_visual(scan, path, status, create=True)
    blocks = attach_visual(scan.payload["blocks"], visual, page)
    result = explain(blocks, target_language, ready=status["ready"])
    kind = document_kind(scan.payload["blocks"])
    elements = []
    if scan.payload.get("method") == "embedded" and scan.payload.get("blocks"):
        elements.append("printed_text")
    if any(b.get("confidence") is not None and b.get("confidence", 1) < .5 for b in scan.payload.get("blocks", [])):
        elements.append("unreadable")
    return no_store(Response({**result, "language": target_language, "page": page, "kind": kind,
                              "elements": elements,
                              "visual_hypotheses": visual["elements"] if visual else [],
                              "visual_status": visual_status, "visual_candidates": [b for b in blocks if b["origin"] == "vision_candidate"],
                              "text_regions": len(scan.payload["blocks"]), "source_method": scan.payload["method"],
                              "model": status["model"], "total_pages": page_count(path),
                              "pages_scanned": list(ReportScanPage.objects.filter(record=record, source_sha256=digest,
                                            source_language=language).order_by("page").values_list("page", flat=True))}))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def answer_report(request, pk):
    record, path, digest = source(request, pk)
    language, target_language = lang(request), target(request)
    query, selected = request.data.get("question", ""), request.data.get("selected_ids", [])
    scoped_page = request.data.get("page")
    if (not isinstance(query, str) or len(query) > 1000 or not isinstance(selected, list) or len(selected) > 20
        or any(not isinstance(i, str) for i in selected) or (not query.strip() and not selected)
        or (scoped_page is not None and (type(scoped_page) is not int or not 1 <= scoped_page <= 60))):
        raise ValidationError("Enter a question or select a source region.")
    scans = list(ReportScanPage.objects.filter(record=record, source_sha256=digest, source_language=language).order_by("page"))
    status = model_status()
    blocks = []
    for scan in scans:
        if scoped_page is not None and scan.page != scoped_page:
            continue
        # Q&A reads already-processed vision candidates. Never run 60 image model
        # calls from a single HTTP question; the page summary prepares these.
        visual, _ = get_visual(scan, path, status)
        blocks.extend(attach_visual(scan.payload["blocks"], visual, scan.page))
    if any(i not in {b["id"] for b in blocks} for i in selected):
        raise ValidationError("Unknown or out-of-scope region.")
    if not query.strip():
        query = "Explain the selected visible text."
    answer = explain(blocks, target_language, query=query, selected=selected, ready=status["ready"])
    return no_store(Response({**answer, "language": target_language, "model": status["model"],
                             "pages_scanned": [s.page for s in scans], "total_pages": page_count(path)}))
