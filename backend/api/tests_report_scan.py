import io
import os
import shutil
import tempfile
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image, ImageDraw, ImageFont
from rest_framework.test import APIClient

from .models import Patient, ReportScanPage
from .report_language import translate
from .report_ocr import clip_box, extract_page, page_count, parse_tsv, ranked_evidence


def synthetic_png():
    im = Image.new("RGB", (1600, 500), "white")
    draw = ImageDraw.Draw(im)
    font = ImageFont.load_default(size=48)
    draw.text((50, 70), "SYNTHETIC TEST REPORT", font=font, fill="black")
    draw.text((50, 160), "Result: 123.4 mg/dL", font=font, fill="black")
    draw.text((50, 250), "No abnormal finding recorded", font=font, fill="black")
    output = io.BytesIO()
    im.save(output, format="PNG")
    return output.getvalue()


class ExtractionTests(TestCase):
    def test_normalized_box(self):
        self.assertEqual(clip_box(-5, 10, 20, 20, 100, 100), [0, .1, .15, .2])
        self.assertIsNone(clip_box(110, 0, 20, 20, 100, 100))

    def test_tsv_keeps_lowest_word_confidence(self):
        header = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
        rows = "5\t1\t1\t1\t1\t1\t10\t10\t20\t10\t99\t123.4\n5\t1\t1\t1\t1\t2\t35\t10\t20\t10\t45\tmg/dL\n"
        b = parse_tsv(header + rows, 100, 100)[0]
        self.assertEqual(b["text"], "123.4 mg/dL")
        self.assertEqual(b["confidence"], .45)

    def test_translation_rejects_changed_value(self):
        with patch("api.report_language.model_json", return_value={"translations": {"p1-b1": "परिणाम 124.4 mg/dL"}}):
            result = translate([{"id": "p1-b1", "text": "Result 123.4 mg/dL"}], "hi")
        self.assertEqual(result["translations"], {})
        self.assertEqual(result["status"], "partial")

    def test_translation_preserves_exact_numeric_value(self):
        with patch("api.report_language.model_json", return_value={"translations": {"p1-b1": "परिणाम 123.4 mg/dL"}}):
            result = translate([{"id": "p1-b1", "text": "Result 123.4 mg/dL"}], "hi")
        self.assertEqual(result["status"], "review_required")
        self.assertIn("p1-b1", result["translations"])

    def test_unconfigured_model_does_not_fake_translation(self):
        with patch.dict(os.environ, {"OLLAMA_REPORT_MODEL": ""}):
            self.assertEqual(translate([{"id": "p1-b1", "text": "Result"}], "bho")["status"], "unavailable")

    def test_unrelated_question_abstains(self):
        self.assertEqual(ranked_evidence([{"text": "Result 123.4 mg/dL"}], "What is my MRI?"), [])

    @unittest.skipUnless(shutil.which("tesseract") and "eng" in subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True).stdout, "English Tesseract OCR not installed")
    def test_real_ocr_image_and_scanned_pdf(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "fixture.png"
            p.write_bytes(synthetic_png())
            pdf = Path(d) / "fixture.pdf"
            with Image.open(p) as im:
                im.convert("RGB").save(pdf, "PDF", resolution=150)
            for path in (p, pdf):
                self.assertEqual(page_count(path), 1)
                output = extract_page(path, 1)
                self.assertTrue(output["blocks"])
                self.assertIn("123.4", " ".join(b["text"] for b in output["blocks"]))
                self.assertTrue(all(b["review_required"] for b in output["blocks"]))
                for b in output["blocks"]:
                    x, y, w, h = b["bbox"]
                    self.assertTrue(0 <= x < 1 and 0 <= y < 1 and 0 < w <= 1 and 0 < h <= 1)


class ReportAPITests(TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        env = patch.dict(os.environ, {"REPORT_PRIVATE_ROOT": self.temp.name, "OLLAMA_REPORT_MODEL": ""})
        env.start()
        self.addCleanup(env.stop)
        self.alice, self.bob = [User.objects.create_user(username=n) for n in ("alice", "bob")]
        self.pa, self.pb = [Patient.objects.create(user=u, first_name=u.username, last_name="Test",
                             dob="1990-01-01", gender="other", age="36", contact="") for u in (self.alice, self.bob)]
        self.client = APIClient()
        self.client.force_authenticate(self.alice)
        self.png = synthetic_png()
        response = self.client.post("/api/health-records/upload/", {"file": SimpleUploadedFile("test.png", self.png, content_type="image/png")}, format="multipart")
        self.assertEqual(response.status_code, 201, response.data)
        self.ref = response.data["file_url"]
        r = self.client.post("/api/health-records/", {"user_id": str(self.pb.uuid), "title": "Synthetic", "type": "Lab Report",
                          "record_date": "2026-12-28", "file_url": self.ref}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["user_id"], str(self.pa.uuid))
        self.pk = r.data["id"]
        self.base = f"/api/health-records/{self.pk}/"

    def test_original_bytes_and_preview(self):
        r = self.client.get(self.base + "original/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), self.png)
        self.assertIn("no-store", r["Cache-Control"])
        self.assertEqual(self.client.get(self.base + "scan/").data["pages"], 1)
        self.assertEqual(self.client.get(self.base + "scan/pages/1/image/").status_code, 200)

    def test_cross_patient_isolation(self):
        self.client.force_authenticate(self.bob)
        self.assertEqual(self.client.get("/api/health-records/", {"user_id": str(self.pa.uuid)}).data, [])
        for endpoint in ("original/", "scan/", "scan/pages/1/image/"):
            self.assertEqual(self.client.get(self.base + endpoint).status_code, 404)
        for endpoint in ("scan/pages/1/", "scan/translation/", "scan/question/"):
            self.assertEqual(self.client.post(self.base + endpoint, {}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(self.base).status_code, 404)
        r = self.client.post("/api/health-records/", {"title": "Bad", "type": "Lab Report", "record_date": "2026-12-28", "file_url": self.ref}, format="json")
        self.assertEqual(r.status_code, 404)

    def test_unauthenticated_denied(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.base + "scan/").status_code, (401, 403))

    def test_upload_rejects_invalid_content(self):
        r = self.client.post("/api/health-records/upload/", {"file": SimpleUploadedFile("bad.pdf", b"not a PDF")}, format="multipart")
        self.assertEqual(r.status_code, 400)

    def test_cached_scan_and_citations(self):
        block = {"id": "p1-b1", "page": 1, "text": "Result: 123.4 mg/dL", "bbox": [.1,.1,.5,.1], "review_required": True, "confidence": .9}
        payload = {"page": 1, "width": 1600, "height": 500, "method": "ocr", "blocks": [block], "state": "review_required"}
        with patch("api.report_views.extract_page", return_value=payload) as extractor:
            for _ in range(2):
                self.assertEqual(self.client.post(self.base + "scan/pages/1/", {}, format="json").data, payload)
            self.assertEqual(extractor.call_count, 1)
        self.assertEqual(ReportScanPage.objects.count(), 1)
        r = self.client.post(self.base + "scan/question/", {"question": "What is the result?"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["evidence"], [block])
        self.assertEqual(r.data["pages_scanned"], [1])
        r = self.client.post(self.base + "scan/question/", {"question": "MRI?"}, format="json")
        self.assertEqual(r.data["status"], "insufficient_evidence")
        r = self.client.post(self.base + "scan/translation/", {"page": 1, "ids": ["p999-b1"], "language": "hi"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.delete(self.base).status_code, 204)
        self.assertEqual(ReportScanPage.objects.count(), 0)
