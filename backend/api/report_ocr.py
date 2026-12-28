"""Local report extraction. Source pixels and evidence are never rewritten."""
import csv
import io
import os
import re
import shutil
import subprocess
import threading
from collections import defaultdict
from contextlib import contextmanager
from pathlib import Path

import pypdfium2 as pdfium
from pypdfium2 import raw
from PIL import Image, ImageOps

MAX_PAGES = 60
MAX_PIXELS = 12_000_000
OCR_SLOTS = threading.BoundedSemaphore(1)  # Keep OCR memory bounded on an 8 GB Mac.
PDF_LOCK = threading.Lock()  # PDFium is not thread-safe.
FORMATS = {".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
           ".png": "image/png", ".webp": "image/webp"}
IMAGE_FORMATS = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP"}


class ScanError(Exception):
    pass


@contextmanager
def document(path):
    """Close PDFium objects after every operation; serialize PDFium calls."""
    with PDF_LOCK:
        try:
            doc = pdfium.PdfDocument(str(path))
        except Exception as exc:
            raise ScanError("Unable to open PDF. Check whether it is damaged or password protected.") from exc
        try:
            yield doc
        finally:
            doc.close()


def open_image(path):
    try:
        with Image.open(path) as im:
            if im.format != IMAGE_FORMATS.get(Path(path).suffix.lower()):
                raise ScanError("Image content does not match its file extension.")
            if im.width * im.height > MAX_PIXELS:
                raise ScanError("Image is too large (maximum 12 megapixels).")
            if getattr(im, "n_frames", 1) != 1:
                raise ScanError("Animated or multi-frame images are not supported.")
            return ImageOps.exif_transpose(im).convert("RGB")
    except ScanError:
        raise
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ScanError("Unable to read the image.") from exc


def page_count(path):
    if Path(path).suffix.lower() == ".pdf":
        with document(path) as doc:
            count = len(doc)
            if not 1 <= count <= MAX_PAGES:
                raise ScanError(f"PDF must contain between 1 and {MAX_PAGES} pages.")
            return count
    open_image(path)
    return 1


def clip_box(x, y, w, h, width, height):
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(width, x + w), min(height, y + h)
    if x1 <= x0 or y1 <= y0:
        return None
    return [round(x0 / width, 6), round(y0 / height, 6),
            round((x1 - x0) / width, 6), round((y1 - y0) / height, 6)]


def embedded_blocks(page, bitmap):
    # A substantial embedded text layer is used only for text-only pages.
    # Pages with image objects (mixed or scanned reports) are OCRed in full.
    if any(obj.type == raw.FPDF_PAGEOBJ_IMAGE for obj in page.get_objects()):
        return []
    tp = page.get_textpage()
    try:
        if len(tp.get_text_bounded().strip()) < 40:
            return []
        conv = bitmap.get_posconv(page)
        result = []
        for i in range(tp.count_rects()):
            l, b, r, t = tp.get_rect(i)
            content = tp.get_text_bounded(l, b, r, t).strip()
            points = [conv.to_bitmap(x, y) for x, y in ((l, b), (l, t), (r, b), (r, t))]
            xs, ys = zip(*points)
            bbox = clip_box(min(xs), min(ys), max(xs)-min(xs), max(ys)-min(ys),
                            bitmap.width, bitmap.height)
            if content and bbox:
                result.append({"text": content, "bbox": bbox, "confidence": None})
        return result
    finally:
        tp.close()


def render_page(path, number, extract=False):
    """Return an original-color, upright page plus optional embedded evidence."""
    if Path(path).suffix.lower() != ".pdf":
        if number != 1:
            raise ScanError("Page does not exist.")
        return open_image(path), []
    with document(path) as doc:
        if not 1 <= number <= len(doc) <= MAX_PAGES:
            raise ScanError("Page does not exist or report exceeds the page limit.")
        page = doc[number - 1]
        try:
            w, h = page.get_size()
            if w <= 0 or h <= 0:
                raise ScanError("Invalid PDF page dimensions.")
            scale = min(300 / 72, (MAX_PIXELS / (w * h)) ** 0.5 * 0.99)
            if scale <= 0 or max(w, h) * scale > 18000:
                raise ScanError("Unsupported PDF page dimensions.")
            bitmap = page.render(scale=scale)
            try:
                blocks = embedded_blocks(page, bitmap) if extract else []
                return bitmap.to_pil().convert("RGB"), blocks
            finally:
                bitmap.close()
        finally:
            page.close()


def parse_tsv(tsv, width, height):
    groups = defaultdict(list)
    for row in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE):
        try:
            word = (row["text"] or "").strip()
            conf = float(row["conf"])
            x, y, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
            if not word or conf < 0 or not clip_box(x, y, w, h, width, height):
                continue
            key = tuple(row[k] for k in ("block_num", "par_num", "line_num"))
            groups[key].append((word, conf, x, y, w, h))
        except (ValueError, TypeError, KeyError):
            continue
    blocks = []
    for words in groups.values():
        x, y = min(w[2] for w in words), min(w[3] for w in words)
        r, b = max(w[2]+w[4] for w in words), max(w[3]+w[5] for w in words)
        box = clip_box(x, y, r-x, b-y, width, height)
        if box:
            # Minimum token confidence makes critical low-quality digits visible.
            blocks.append({"text": " ".join(w[0] for w in words), "bbox": box,
                           "confidence": round(min(w[1] for w in words) / 100, 3)})
    return blocks


def installed_languages():
    if not shutil.which("tesseract"):
        raise ScanError("Tesseract is not installed. Install it and restart Django.")
    try:
        run = subprocess.run(["tesseract", "--list-langs"], capture_output=True, timeout=5, check=True, text=True)
        return set(run.stdout.splitlines()[1:])
    except (OSError, subprocess.SubprocessError) as exc:
        raise ScanError("Unable to detect installed Tesseract languages.") from exc


def ocr_image(im, source_language="eng"):
    languages = source_language.split("+")
    if not set(languages).issubset(installed_languages()):
        raise ScanError("The selected OCR language pack is not installed.")
    grayscale = ImageOps.grayscale(im)
    passes = [(grayscale, "3"), (ImageOps.autocontrast(grayscale), "11")]
    best = []
    def score(blocks):
        return sum(len(b["text"]) * max(0, b["confidence"]) for b in blocks)
    for pixels, psm in passes:
        buf = io.BytesIO()
        pixels.save(buf, format="PNG")
        try:
            run = subprocess.run(
                ["tesseract", "stdin", "stdout", "-l", source_language, "--psm", psm, "tsv"],
                input=buf.getvalue(), capture_output=True, timeout=45, check=True,
                env={**os.environ, "OMP_THREAD_LIMIT": "2"},
            )
        except subprocess.TimeoutExpired as exc:
            if best:
                break
            raise ScanError("OCR timed out on this page. Retry or use a clearer scan.") from exc
        except (OSError, subprocess.CalledProcessError) as exc:
            if best:
                break
            raise ScanError("Tesseract could not process this page.") from exc
        blocks = parse_tsv(run.stdout.decode("utf-8", errors="replace"), im.width, im.height)
        if score(blocks) > score(best):
            best = blocks
        if len(best) >= 5 and sum(b["confidence"] >= .80 for b in best) / len(best) >= .75:
            break
    return best


def extract_page(path, number, source_language="eng"):
    if not OCR_SLOTS.acquire(timeout=2):
        raise ScanError("Another page is being scanned. Please retry shortly.")
    try:
        im, blocks = render_page(path, number, extract=True)
        method = "embedded" if blocks else "ocr"
        if not blocks:
            blocks = ocr_image(im, source_language)
    finally:
        OCR_SLOTS.release()
    evidence = []
    for index, block in enumerate(blocks, 1):
        if len(block["text"]) > 4000:
            raise ScanError("An extracted text block exceeds the supported limit.")
        evidence.append({**block, "id": f"p{number}-b{index}",
                         "page": number, "review_required": True})
    return {"page": number, "width": im.width, "height": im.height,
            "method": method, "blocks": evidence,
            "state": "review_required" if evidence else "unreadable"}


def tokens(text):
    return set(re.findall(r"\w+", text.casefold()))


def ranked_evidence(blocks, question=None, limit=8):
    """Extractive fallback; never invent clinical facts or claim an answer."""
    if question:
        terms = tokens(question) - {"what", "is", "the", "my", "a", "of", "in", "this", "report", "does", "mean", "and", "का", "क्या", "है"}
        if not terms:
            return []
        return sorted([b for b in blocks if terms & tokens(b["text"])],
                      key=lambda b: -len(terms & tokens(b["text"])))[:limit]
    key = re.compile(r"\b(impression|conclusion|finding|diagnosis|result|summary|pending|low|high)\b", re.I)
    relevant = []
    for i, block in enumerate(blocks):
        if key.search(block["text"]):
            relevant.append(block)
            # A findings heading alone is often not useful; include the next line on the same page.
            if i + 1 < len(blocks) and blocks[i + 1]["page"] == block["page"]:
                relevant.append(blocks[i + 1])
    return list({b["id"]: b for b in relevant}.values())[:limit]  # Don't equate the first lines of a report with its findings.
