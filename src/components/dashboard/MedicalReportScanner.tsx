import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Languages, Loader2, ScanSearch, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAuthToken } from "@/lib/api";

type Language = "en" | "hi" | "bho";
type Annotation = {
  id: string;
  label: string;
  explanation: string;
  x: number;
  y: number;
  confidence?: number;
};
type ScanPage = {
  page_number: number;
  page_image_url: string;
  annotations: Annotation[];
};
type ScanResult = {
  status: "completed" | "processing";
  page_count: number;
  pages: ScanPage[];
  summary?: string;
  important_findings?: string[];
  care_points?: string[];
  disclaimer?: string;
};

const languageNames: Record<Language, string> = {
  en: "English",
  hi: "हिन्दी",
  bho: "भोजपुरी",
};

export default function MedicalReportScanner({
  recordId,
  title,
  fileUrl,
  onClose,
}: {
  recordId: string;
  title: string;
  fileUrl: string;
  onClose: () => void;
}) {
  const [language, setLanguage] = useState<Language>("en");
  const [pageNumber, setPageNumber] = useState(1);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const currentPage = useMemo(
    () => scan?.pages.find((page) => page.page_number === pageNumber) ?? scan?.pages[0],
    [scan, pageNumber],
  );

  async function runScan(selectedLanguage: Language) {
    setLoading(true);
    setError("");
    try {
      const token = getAuthToken();
      const response = await fetch(
        `${import.meta.env.VITE_API_BASE_URL || ""}/api/health-records/${encodeURIComponent(recordId)}/scan/?language=${selectedLanguage}`,
        { method: "POST", headers: token ? { Authorization: `Token ${token}` } : {} },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.detail || "Report scanning is not available yet. The HealthBook scan API needs to be connected.");
      }
      setScan(payload as ScanResult);
      setPageNumber(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to scan this report.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (scan) runScan(language);
    // Language changes should request translated annotations from the backend.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const pdfUrl = `${fileUrl}#page=${pageNumber}&toolbar=0&navpanes=0`;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-background">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Smart Report Scanner</p>
          <h2 className="truncate font-semibold">{title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <Languages className="h-4 w-4 text-muted-foreground" />
          <Select value={language} onValueChange={(value) => setLanguage(value as Language)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="hi">हिन्दी</SelectItem>
              <SelectItem value="bho">भोजपुरी</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close scanner"><X className="h-4 w-4" /></Button>
        </div>
      </header>

      {!scan && (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-lg space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary"><ScanSearch className="h-7 w-7" /></div>
            <h3 className="text-xl font-semibold">Understand your medical report</h3>
            <p className="text-sm text-muted-foreground">HealthBook will preserve the original report and create a synchronized annotated view with translated labels and a plain-language summary.</p>
            {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-left text-sm text-destructive"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</div>}
            <Button onClick={() => runScan(language)} disabled={loading}>
              {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Scanning report…</> : <><ScanSearch className="mr-2 h-4 w-4" />Scan Report</>}
            </Button>
            <p className="text-xs text-muted-foreground">Medical analysis is informational and must be confirmed by your treating clinician.</p>
          </div>
        </div>
      )}

      {scan && (
        <>
          <div className="flex items-center justify-between border-b px-4 py-2">
            <Badge variant="secondary">Page {pageNumber} of {scan.page_count}</Badge>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={pageNumber <= 1} onClick={() => setPageNumber((n) => Math.max(1, n - 1))}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
              <Button size="sm" variant="outline" disabled={pageNumber >= scan.page_count} onClick={() => setPageNumber((n) => Math.min(scan.page_count, n + 1))}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
            </div>
          </div>
          <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-2">
            <section className="flex min-h-[55vh] flex-col overflow-hidden rounded-lg border">
              <div className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">Original document · unchanged</div>
              <iframe title="Original medical report" src={pdfUrl} className="min-h-[55vh] flex-1 bg-white" />
            </section>
            <section className="flex min-h-[55vh] flex-col overflow-hidden rounded-lg border">
              <div className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">Scanned document · {languageNames[language]}</div>
              {currentPage ? (
                <div className="min-h-0 flex-1 overflow-auto bg-muted/20 p-3">
                  <div className="relative mx-auto w-fit max-w-full">
                    <img src={currentPage.page_image_url} alt={`Scanned original page ${pageNumber}`} className="block h-auto max-h-[75vh] max-w-full object-contain" />
                    {currentPage.annotations.map((item, index) => (
                      <div key={item.id} className="absolute z-10" style={{ left: `${item.x}%`, top: `${item.y}%`, transform: "translate(-50%, -50%)" }}>
                        <span className="flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-white bg-primary px-2 text-xs font-bold text-primary-foreground shadow-lg">{index + 1}</span>
                        <div className="mt-1 max-w-48 rounded-md border bg-background/95 p-2 text-xs shadow-lg">
                          <p className="font-semibold">{item.label}</p>
                          <p className="mt-1 text-muted-foreground">{item.explanation}</p>
                          {typeof item.confidence === "number" && item.confidence < 0.8 && <p className="mt-1 text-amber-600">Needs verification</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                  {currentPage.annotations.length === 0 && <p className="mt-3 text-center text-sm text-muted-foreground">No confident annotations were found on this page.</p>}
                </div>
              ) : <p className="p-6 text-sm text-muted-foreground">Page preview is not available.</p>}
            </section>
          </main>
          <section className="max-h-[28vh] overflow-auto border-t bg-card p-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div><h3 className="mb-1 text-sm font-semibold">Report summary</h3><p className="text-sm text-muted-foreground">{scan.summary || "No summary was returned."}</p></div>
              <div><h3 className="mb-1 text-sm font-semibold">Important findings</h3><ul className="list-inside list-disc text-sm text-muted-foreground">{(scan.important_findings || []).map((finding, i) => <li key={i}>{finding}</li>)}</ul></div>
              <div><h3 className="mb-1 text-sm font-semibold">Things to discuss with your doctor</h3><ul className="list-inside list-disc text-sm text-muted-foreground">{(scan.care_points || []).map((point, i) => <li key={i}>{point}</li>)}</ul></div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{scan.disclaimer || "AI-generated explanations may be incomplete or incorrect. Confirm findings with your treating clinician; do not use this summary as a diagnosis."}</p>
            {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
          </section>
        </>
      )}
    </div>
  );
}
