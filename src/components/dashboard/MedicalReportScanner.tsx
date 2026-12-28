import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportBlob, reportRequest } from "@/lib/api";
import type { HealthRecord } from "@/hooks/useHealthRecords";
import { ExplanationContent, PageSummary, reportLabels, type Explanation, type PageExplanation, type Source } from "./ReportExplanation";

type Block = { id: string; page: number; text: string; bbox: [number, number, number, number]; confidence: number | null; review_required: boolean };
type Scan = { page: number; width: number; height: number; method: string; blocks: Block[]; state: string };
type Meta = { pages: number; source_languages: string[]; languages: Record<string, string>; translation_configured: boolean; ai?: { ready: boolean; vision_ready: boolean; model: string; vision_model: string; message: string }; cached: [string, number][]; extension: string };
type Translation = { translations: Record<string, string>; status: string; message: string };
type Submitted = { question: string; selected_ids: string[]; page?: number; nonce: number };
const errorText = (e: unknown) => e instanceof Error ? e.message : "Request failed. Please retry.";
const labels: Record<string, string> = { en: "English / source", hi: "हिन्दी", bho: "भोजपुरी", bn: "বাংলা", mr: "मराठी", ta: "தமிழ்", te: "తెలుగు", gu: "ગુજરાતી", kn: "ಕನ್ನಡ", ml: "മലയാളം", pa: "ਪੰਜਾਬੀ", or: "ଓଡ଼ିଆ", ur: "اردو", as: "অসমীয়া" };
const sourceLabels: Record<string, string> = { eng: "English", hin: "Hindi", ben: "Bengali", mar: "Marathi", tam: "Tamil", tel: "Telugu", guj: "Gujarati", kan: "Kannada", mal: "Malayalam", pan: "Punjabi", ori: "Odia", urd: "Urdu", asm: "Assamese" };

export default function MedicalReportScanner({ record, onBack }: { record: HealthRecord; onBack: () => void }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [page, setPage] = useState(1);
  const [image, setImage] = useState("");
  const [scan, setScan] = useState<Scan | null>(null);
  const [source, setSource] = useState("eng");
  const [language, setLanguage] = useState("en");
  const [translated, setTranslated] = useState<Record<string, string>>({});
  const [translationStatus, setTranslationStatus] = useState("");
  const [selected, setSelected] = useState<Block | Source | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Explanation | null>(null);
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const [summaries, setSummaries] = useState<PageExplanation[]>([]);
  const [overall, setOverall] = useState<Explanation | null>(null);
  const [summaryScope, setSummaryScope] = useState<"page" | "all">("page");
  const [summaryBusy, setSummaryBusy] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [translateLabels, setTranslateLabels] = useState(false);
  const summaryCache = useRef(new Map<string, PageExplanation>());
  const summaryWork = useRef<AbortController | null>(null);
  const pendingSource = useRef<Source | null>(null);
  const t = reportLabels(language);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [asking, setAsking] = useState(false);
  const [scanned, setScanned] = useState<number[]>([]);
  const cachedPages = useRef(new Map<string, number[]>());
  const work = useRef<AbortController | null>(null);
  const answerWork = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    reportRequest<Meta>(record.id, "scan/", undefined, controller.signal).then(m => {
      setMeta(m);
      cachedPages.current = new Map();
      for (const [lang, n] of m.cached) cachedPages.current.set(lang, [...(cachedPages.current.get(lang) || []), n]);
      setScanned(cachedPages.current.get("eng") || []);
    }).catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => { controller.abort(); work.current?.abort(); answerWork.current?.abort(); summaryWork.current?.abort(); };
  }, [record.id]);

  useEffect(() => {
    if (!meta) return;
    const controller = new AbortController();
    let url = "";
    setImage(""); setScan(null); setSelected(null); setError("");
    reportBlob(record.id, `scan/pages/${page}/image/`, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob); setImage(url);
    }).catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [record.id, page, meta]);

  useEffect(() => {
    if (!meta || !scanned.includes(page)) return;
    const controller = new AbortController();
    reportRequest<Scan>(record.id, `scan/pages/${page}/`, { source_language: source }, controller.signal)
      .then(data => { if (!controller.signal.aborted) {
        setScan(data);
        if (pendingSource.current) { setSelected(pendingSource.current.origin === "vision_candidate" ? pendingSource.current : data.blocks.find(b => b.id === pendingSource.current?.id) || null); pendingSource.current = null; }
      } })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [record.id, meta, page, source, scanned]);

  useEffect(() => {
    setTranslated({}); setTranslationStatus("");
  }, [scan, language, source]);

  useEffect(() => {
    if (!scan || language === "en" || !meta || summaryBusy || (!translateLabels && !selected)) return;
    const controller = new AbortController();
    const run = async () => {
      const blocks = translateLabels ? scan.blocks : scan.blocks.filter(b => b.id === selected?.id);
      if (!blocks.length) return;
      let missing = false;
      setTranslationStatus("Translating selected OCR text locally…");
      for (let i = 0; i < blocks.length; i += 12) {
        const result = await reportRequest<Translation>(record.id, "scan/translation/", {
          source_language: source, language, page: scan.page, ids: blocks.slice(i, i + 12).map(b => b.id)
        }, controller.signal);
        if (controller.signal.aborted) return;
        setTranslated(prev => ({ ...prev, ...result.translations }));
        if (result.status === "unavailable" || result.status === "partial") missing = true;
        if (result.status === "unavailable") { setTranslationStatus(result.message); return; }
      }
      setTranslationStatus(missing ? "Some translations were rejected. Untranslated lines remain in the source language." : "Machine translation — compare with original before relying on it.");
    };
    run().catch(e => { if (!controller.signal.aborted) setTranslationStatus(errorText(e)); });
    return () => controller.abort();
  }, [scan, language, record.id, source, meta, selected?.id, translateLabels, summaryBusy]);

  useEffect(() => {
    summaryWork.current?.abort();
    setSummaries([]); setOverall(null); setSummaryError(""); setSummaryBusy("");
    const pages = (summaryScope === "all" ? [...scanned] : scanned.includes(page) ? [page] : []).sort((a,b) => a-b);
    if (!pages.length || progress) return;
    const controller = new AbortController(); summaryWork.current = controller;
    const run = async () => {
      for (const n of pages) {
        if (controller.signal.aborted) break;
        const key = [record.id, source, language, n].join(":");
        setSummaryBusy(`${t.processing} ${t.pageLabel} ${n}`);
        let result = summaryCache.current.get(key);
        if (!result) {
          result = await reportRequest<PageExplanation>(record.id, "scan/understanding/", { source_language: source, language, page: n }, controller.signal);
          if (controller.signal.aborted) return;
          if (result.status === "review_required") summaryCache.current.set(key, result);
        }
        setSummaries(prev => [...prev, result!]);
      }
      if (!controller.signal.aborted && summaryScope === "all" && pages.length > 1) {
        setSummaryBusy(t.processing);
        const result = await reportRequest<Explanation>(record.id, "scan/answer/", { source_language: source, language,
          question: "Summarize the entire scanned report. Explain the recorded content and uncertainties.", selected_ids: [] }, controller.signal);
        if (!controller.signal.aborted) setOverall(result);
      }
    };
    run().catch(e => { if (!controller.signal.aborted) setSummaryError(errorText(e)); })
      .finally(() => { if (!controller.signal.aborted) setSummaryBusy(""); });
    return () => controller.abort();
  }, [record.id, source, language, page, scanned, progress, summaryScope, refresh, t.processing, t.pageLabel]);

  useEffect(() => {
    answerWork.current?.abort(); setAnswer(null); setAsking(false);
    if (!submitted) return;
    const controller = new AbortController(); answerWork.current = controller;
    setAsking(true);
    reportRequest<Explanation>(record.id, "scan/answer/", { source_language: source, language,
      question: submitted.question, selected_ids: submitted.selected_ids, page: submitted.page }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setAnswer(result); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); })
      .finally(() => { if (!controller.signal.aborted) setAsking(false); });
    return () => controller.abort();
  }, [submitted, record.id, source, language]);

  const changeSource = (value: string) => {
    setSource(value); setScan(null); setSelected(null); setTranslated({}); setSubmitted(null);
    setScanned(cachedPages.current.get(value) || []);
  };

  const scanPages = async (all: boolean) => {
    if (!meta || work.current) return;
    const controller = new AbortController(); work.current = controller;
    setError(""); setAnswer(null); setSubmitted(null);
    if (all) setSummaryScope("all");
    try {
      const pages = all ? Array.from({ length: meta.pages }, (_, i) => i + 1) : [page];
      for (const n of pages) {
        setProgress(`Scanning page ${n} of ${meta.pages}…`);
        const result = await reportRequest<Scan>(record.id, `scan/pages/${n}/`, { source_language: source }, controller.signal);
        if (controller.signal.aborted) break;
        const done = cachedPages.current.get(source) || [];
        if (!done.includes(n)) { const next = [...done, n]; cachedPages.current.set(source, next); setScanned(next); }
        if (n === page) setScan(result);
      }
    } catch (e) { if (!controller.signal.aborted) setError(errorText(e)); }
    finally { if (work.current === controller) { work.current = null; setProgress(""); } }
  };

  const ask = () => {
    if (!question.trim() && !selected) return;
    // A clicked region is anchored to its exact page and nearby OCR context.
    setError("");
    setSubmitted({ question, selected_ids: selected ? [selected.id] : [], page: selected?.page, nonce: Date.now() });
  };

  const refreshSummary = () => {
    summaryCache.current.clear(); setRefresh(n => n + 1);
  };

  const jumpToSource = (b: Source) => {
    if (b.page === page) {
      setSelected(b.origin === "vision_candidate" ? b : scan?.blocks.find(x => x.id === b.id) || null);
    } else {
      pendingSource.current = b;
      setPage(b.page);
    }
  };

  const download = async () => {
    try {
      const blob = await reportBlob(record.id, "original/");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = `original-report${meta?.extension || ""}`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(errorText(e)); }
  };

  const selectBlock = (block: Block) => { setSelected(block); setSubmitted(null); setAnswer(null); };
  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to health records"><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1"><h2 className="font-heading text-lg font-bold break-words">{record.title}</h2><p className="text-sm text-muted-foreground">Report viewer and source-linked scanner</p></div>
        <Button variant="outline" onClick={download}><Download className="mr-2 h-4 w-4" /> Original file</Button>
      </header>
      {error && <div role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error}</div>}
      {!meta && !error && <p role="status" className="flex gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading report…</p>}
      {meta && <>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
          <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1 || !!progress} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm font-medium">Page {page} / {meta.pages}</span>
          <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= meta.pages || !!progress} onClick={() => setPage(p => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
          <label className="text-sm">OCR source <select className="ml-1 max-w-36 rounded border bg-background p-2" value={source} disabled={!!progress} onChange={e => changeSource(e.target.value)}>
            <option value="eng">English</option>
            {meta.source_languages.filter(l => l !== "eng").map(l => <option key={l} value={l}>{sourceLabels[l] || l}</option>)}
            {meta.source_languages.includes("hin") && <option value="eng+hin">English + Hindi / Bhojpuri script</option>}
          </select></label>
          <Button disabled={!!progress || !image} onClick={() => scanPages(false)}><ScanLine className="mr-2 h-4 w-4" /> Scan report page</Button>
          <Button variant="outline" disabled={!!progress} onClick={() => scanPages(true)}>Scan all pages</Button>
          {progress && <><span role="status" className="text-sm">{progress}</span><Button size="sm" variant="ghost" onClick={() => work.current?.abort()}>Stop after current request</Button></>}
          <span className="text-xs text-muted-foreground">{scanned.length} / {meta.pages} pages processed</span>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border bg-card">
            <div className="border-b p-3 font-semibold">Original report · unchanged</div>
            <div className="max-h-[70vh] overflow-auto bg-muted/40 p-2">
              {image ? <img src={image} alt={`Original report page ${page}`} className="block h-auto w-full" /> : <p className="p-4 text-sm">Loading original page…</p>}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
              <h3 className="font-semibold">Scanned report & annotations</h3>
              <label className="text-sm">Language <select className="ml-1 rounded border bg-background p-2" value={language} onChange={e => setLanguage(e.target.value)}>{Object.entries(meta.languages).map(([id, name]) => <option key={id} value={id}>{labels[id] || name}</option>)}</select></label>
            </div>
            <div className="max-h-[70vh] overflow-auto bg-muted/40 p-2">
              {image && <div className="relative">
                <img src={image} alt={`Source with selectable text regions, page ${page}`} className="block h-auto w-full" />
                {scan?.blocks.map((block, index) => <button key={block.id} type="button"
                  title={translated[block.id] || block.text} aria-label={`Region ${index + 1}: ${translated[block.id] || block.text}`}
                  onClick={() => selectBlock(block)}
                  className={`absolute border focus:z-10 focus:outline focus:outline-2 ${selected?.id === block.id ? "border-blue-600 bg-blue-500/25" : block.confidence !== null && block.confidence < .8 ? "border-amber-600 bg-amber-400/10" : "border-teal-600 bg-teal-500/10"}`}
                  style={{ left: `${block.bbox[0]*100}%`, top: `${block.bbox[1]*100}%`, width: `${block.bbox[2]*100}%`, height: `${block.bbox[3]*100}%` }}>
                  <span className="absolute -top-2 -left-1 rounded bg-background px-0.5 text-[9px] leading-none text-foreground">{index + 1}</span>
                </button>)}
              </div>}
            </div>
            <div className="space-y-2 p-3">
              {!scan && <p className="text-sm text-muted-foreground">Scan this page to extract text. Selecting a region links it to the source.</p>}
              {scan && <p className="text-xs text-muted-foreground">{scan.method === "ocr" ? "OCR" : "Embedded PDF text"} · {scan.blocks.length} text regions · all unverified. Amber = low OCR confidence. Visual readings are tentative; no automatic image diagnosis.</p>}
              {scan?.state === "unreadable" && <p role="alert" className="text-sm text-amber-700">No readable text. Refer to the original and ask your clinician.</p>}
              {language !== "en" && scan && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={translateLabels} onChange={e => setTranslateLabels(e.target.checked)} />{t.labels}</label>}
              {translationStatus && <p role="status" className="text-sm text-muted-foreground">{translationStatus}</p>}
              {selected && <div className="rounded-md border border-primary p-3"><p className="font-medium text-sm">Selected region · {selected.id}</p><p className="whitespace-pre-wrap break-words text-sm">{translated[selected.id] || selected.text}</p>{translated[selected.id] && <p className="mt-1 text-xs text-muted-foreground">Source: {selected.text}</p>}<Button variant="ghost" size="sm" onClick={() => { setSelected(null); setSubmitted(null); }}>Clear selection</Button></div>}
              <section className="space-y-3 border-t pt-3" aria-label={t.summary}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{t.summary}</h3>
                  <select aria-label="Summary scope" className="rounded border bg-background p-2 text-xs" value={summaryScope} onChange={e => setSummaryScope(e.target.value as "page" | "all")}>
                    <option value="page">{t.page}</option><option value="all">{t.all}</option>
                  </select>
                </div>
                <p className="text-xs text-muted-foreground">{t.review}</p>
                {!scanned.length && <p className="text-sm text-muted-foreground">{t.scanFirst}</p>}
                {summaryBusy && <div className="flex flex-wrap items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /><span role="status" className="text-xs">{summaryBusy}</span><Button size="sm" variant="ghost" onClick={() => { summaryWork.current?.abort(); setSummaryBusy(""); }}>{t.stop}</Button></div>}
                {summaryError && <p role="alert" className="text-sm text-destructive">{summaryError}</p>}
                {scanned.length > 0 && <Button size="sm" variant="outline" disabled={!!progress || !!summaryBusy} onClick={refreshSummary}>{t.retry}</Button>}
                {summaries.some(s => s.status === "unavailable") && <p className="rounded border border-amber-500/50 bg-amber-50 p-2 text-xs text-amber-900">{t.noModel}</p>}
                {overall && <div className="rounded-lg border p-3"><h4 className="mb-2 font-semibold">{t.all} · {t.summary}</h4><ExplanationContent result={overall} language={language} onSource={jumpToSource} /></div>}
                {summaries.map(s => <PageSummary key={s.page} result={s} language={language} onSource={jumpToSource} />)}
              </section>
              {scan && <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">{t.raw}</summary><div className="mt-2 max-h-52 space-y-1 overflow-auto">
                {scan?.blocks.map((block, index) => <button key={block.id} onClick={() => selectBlock(block)} className={`block w-full rounded border p-2 text-left text-sm break-words ${selected?.id === block.id ? "border-primary" : ""}`}><span className="text-xs text-muted-foreground">{index + 1} · {block.confidence === null ? "PDF text" : `${Math.round(block.confidence * 100)}% OCR`}</span><div>{translated[block.id] || block.text}</div>{translated[block.id] && <div className="text-xs text-muted-foreground">Source: {block.text}</div>}</button>)}
              </div></details>}
            </div>
          </div>
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">{t.ask}</h3>
          <p className="text-sm text-muted-foreground">{t.review}</p>
          <label className="block text-sm font-medium" htmlFor="report-question">{selected ? `${t.selected} ${selected.id}` : t.ask}</label>
          <div className="flex flex-wrap gap-2"><input id="report-question" className="min-w-0 flex-1 rounded border bg-background p-2" maxLength={1000} placeholder={t.placeholder} value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !asking && scanned.length && !progress) ask(); }} /><Button disabled={asking || !scanned.length || !!progress || (!question.trim() && !selected)} onClick={ask}>{asking ? t.asking : t.askButton}</Button></div>
          {answer && <ExplanationContent result={answer} language={language} onSource={jumpToSource} />}

        </div>
      </>}
    </section>
  );
}
