import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MedicalReportScanner from "@/components/dashboard/MedicalReportScanner";
import { reportBlob, reportRequest } from "@/lib/api";

vi.mock("@/lib/api", () => ({ reportBlob: vi.fn(), reportRequest: vi.fn() }));
const record = { id: "test-report", title: "Synthetic sample", type: "Lab Report", user_id: "patient", record_date: "2026-12-28", created_at: "2026-12-28", description: null, file_url: "private:fixture" };
const block = { id: "p1-b1", page: 1, text: "Result: 123.4 mg/dL", bbox: [.1,.2,.5,.1], confidence: .6, review_required: true, origin: "ocr" };
const scan = { page: 1, width: 1000, height: 500, blocks: [block], method: "ocr", state: "review_required" };
function response(language: string, question = false) {
  const text = language === "hi" ? (question ? "जवाब: रिपोर्ट में परिणाम लिखा है।" : "रिपोर्ट में एक जाँच का परिणाम लिखा है।")
    : language === "bho" ? "रिपोर्ट में जाँच के परिणाम लिखल बा।" : question ? "Answer: the report records a result." : "The report records a lab result.";
  return { status: "review_required", language, message: "Unverified report content", sections: [{ kind: "recorded_finding", text, source_ids: ["p1-b1"], uncertain: true }],
    evidence: [block], included_pages: [1], pages_scanned: [1], total_pages: 1, model: "test-local-model",
    page: 1, kind: "laboratory", elements: ["table"], visual_status: "review_required", visual_candidates: [], text_regions: 1, source_method: "ocr" };
}
beforeEach(() => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:unchanged-original"), revokeObjectURL: vi.fn() }));
  vi.mocked(reportBlob).mockResolvedValue(new Blob(["fixture"], { type: "image/png" }));
  vi.mocked(reportRequest).mockImplementation(async (_id, path, body) => {
    if (path === "scan/") return { pages: 1, languages: { en: "English", hi: "Hindi", bho: "Bhojpuri" }, source_languages: ["eng", "hin"], cached: [], extension: ".png", translation_configured: true } as never;
    if (path.includes("/pages/")) return scan as never;
    if (path.includes("translation")) return { translations: { "p1-b1": "परिणाम: 123.4 mg/dL" }, status: "review_required", message: "Unverified" } as never;
    if (path.includes("understanding")) return response((body as { language: string }).language) as never;
    if (path.includes("answer")) return response((body as { language: string }).language, true) as never;
    throw new Error("Unexpected path " + path);
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Report scanner", () => {
  it("automatically updates detailed summary when Hindi/Bhojpuri selected; left stays unchanged", async () => {
    render(<MedicalReportScanner record={record} onBack={() => {}} />);
    const original = await screen.findByAltText("Original report page 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan report page" }));
    await screen.findByText("The report records a lab result.");
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi" } });
    expect(await screen.findByText("रिपोर्ट में एक जाँच का परिणाम लिखा है।")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "bho" } });
    expect(await screen.findByText("रिपोर्ट में जाँच के परिणाम लिखल बा।")).toBeInTheDocument();
    expect(original).toHaveAttribute("src", "blob:unchanged-original");
    expect(reportBlob).toHaveBeenCalledTimes(1);
  });
  it("sends selected region and target language, and updates the answer on language change", async () => {
    render(<MedicalReportScanner record={record} onBack={() => {}} />);
    await screen.findByAltText("Original report page 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan report page" }));
    fireEvent.click(await screen.findByRole("button", { name: /Region 1: Result/ }));
    fireEvent.change(screen.getByLabelText("Ask about selected region p1-b1"), { target: { value: "What does this section mean?" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask question" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Ask question" }));
    expect(await screen.findByText("Answer: the report records a result.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi" } });
    expect(await screen.findByText("जवाब: रिपोर्ट में परिणाम लिखा है।")).toBeInTheDocument();
    await waitFor(() => expect(reportRequest).toHaveBeenCalledWith("test-report", "scan/answer/", expect.objectContaining({ selected_ids: ["p1-b1"], page: 1, language: "hi", question: "What does this section mean?" }), expect.any(AbortSignal)));
  });
  it("sends a Hindi question about the whole report without requiring lexical English matching", async () => {
    render(<MedicalReportScanner record={record} onBack={() => {}} />);
    await screen.findByAltText("Original report page 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan report page" }));
    await screen.findByText("The report records a lab result.");
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi" } });
    fireEvent.change(screen.getByLabelText("इस रिपोर्ट के बारे में पूछें"), { target: { value: "रिपोर्ट क्या कहना चाहती है?" } });
    fireEvent.click(screen.getByRole("button", { name: "सवाल पूछें" }));
    expect(await screen.findByText("जवाब: रिपोर्ट में परिणाम लिखा है।")).toBeInTheDocument();
    expect(reportRequest).toHaveBeenCalledWith("test-report", "scan/answer/", expect.objectContaining({ selected_ids: [], language: "hi", question: "रिपोर्ट क्या कहना चाहती है?" }), expect.any(AbortSignal));
  });
});
