import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MedicalReportScanner from "@/components/dashboard/MedicalReportScanner";
import { reportBlob, reportRequest } from "@/lib/api";

vi.mock("@/lib/api", () => ({ reportBlob: vi.fn(), reportRequest: vi.fn() }));
const record = { id: "test-report", title: "Synthetic sample", type: "Lab Report", user_id: "patient", record_date: "2026-12-28", created_at: "2026-12-28", description: null, file_url: "private:fixture" };
const block = { id: "p1-b1", page: 1, text: "Result: 123.4 mg/dL", bbox: [.1,.2,.5,.1], confidence: .6, review_required: true };
const scan = { page: 1, width: 1000, height: 500, blocks: [block], method: "ocr", state: "review_required" };

beforeEach(() => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:unchanged-original"), revokeObjectURL: vi.fn() }));
  vi.mocked(reportBlob).mockResolvedValue(new Blob(["fixture"], { type: "image/png" }));
  vi.mocked(reportRequest).mockImplementation(async (_id, path, body) => {
    if (path === "scan/") return { pages: 1, languages: { en: "English", hi: "Hindi", bho: "Bhojpuri" }, source_languages: ["eng", "hin"], cached: [], extension: ".png", translation_configured: true } as never;
    if (path.includes("/pages/")) return scan as never;
    if (path.includes("translation")) return { translations: { "p1-b1": "परिणाम: 123.4 mg/dL" }, status: "review_required", message: "Unverified" } as never;
    if (path.includes("question")) return { evidence: [block], translation: { translations: {}, status: "source", message: "" }, pages_scanned: [1], total_pages: 1, method: "extractive", message: "Related source excerpts only", status: "review_required" } as never;
    throw new Error("Unexpected path " + path + String(body));
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Report scanner", () => {
  it("keeps the original preview unchanged when right-side language changes", async () => {
    render(<MedicalReportScanner record={record} onBack={() => {}} />);
    const original = await screen.findByAltText("Original report page 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan report page" }));
    await screen.findByRole("button", { name: /Region 1: Result/ });
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Region 1: परिणाम/ })).toBeInTheDocument());
    expect(original).toHaveAttribute("src", "blob:unchanged-original");
    expect(reportBlob).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Amber = low OCR confidence/)).toBeInTheDocument();
  });
  it("links question to a selected region", async () => {
    render(<MedicalReportScanner record={record} onBack={() => {}} />);
    await screen.findByAltText("Original report page 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan report page" }));
    fireEvent.click(await screen.findByRole("button", { name: /Region 1: Result/ }));
    fireEvent.change(screen.getByLabelText("Ask about selected region p1-b1"), { target: { value: "What is the result?" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Find evidence" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Find evidence" }));
    await waitFor(() => expect(reportRequest).toHaveBeenCalledWith("test-report", "scan/question/", expect.objectContaining({ selected_ids: ["p1-b1"], question: "What is the result?" }), expect.any(AbortSignal)));
    expect(await screen.findByText("Related source excerpts only")).toBeInTheDocument();
  });
});
