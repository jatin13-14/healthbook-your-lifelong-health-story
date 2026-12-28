import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportBlob, reportRequest } from "@/lib/api";
import type { HealthRecord } from "@/hooks/useHealthRecords";

type Block = { id: string; page: number; text: string; bbox: [number, number, number, number]; confidence: number | null; review_required: boolean };
type Scan = { page: number; width: number; height: number; method: string; blocks: Block[]; state: string };
type Meta = { pages: number; source_languages: string[]; languages: Record<string, string>; translation_configured: boolean; cached: [string, number][]; extension: string };
type Translation = { translations: Record<string, string>; status: string; message: string };
type Answer = { evidence: Block[]; translation: Translation; pages_scanned: number[]; total_pages: number; method: string; message: string; status: string };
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
  const [selected, setSelected] = useState<Block | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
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
    return () => { controller.abort(); work.current?.abort(); answerWork.current?.abort(); };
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
      .then(data => { if (!controller.signal.aborted) setScan(data); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [record.id, meta, page, source, scanned]);

  useEffect(() => {
    setTranslated({}); setTranslationStatus("");
    if (!scan || language === "en" || !meta) return;
    if (!meta.translation_configured) { setTranslationStatus("Local translation model is not configured. Showing source text."); return; }
    const controller = new AbortController();
    const run = async () => {
      let missing = false;
      setTranslationStatus("Translating extracted text locally…");
      for (let i = 0; i < scan.blocks.length; i += 12) {
        const result = await reportRequest<Translation>(record.id, "scan/translation/", {
          source_language: source, language, page: scan.page, ids: scan.blocks.slice(i, i + 12).map(b => b.id)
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
  }, [scan, language, record.id, source, meta]);

  useEffect(() => {
    answerWork.current?.abort(); setAnswer(null); setAsking(false);
  }, [language, source, record.id]);

  useEffect(() => {
    if (!scanned.length || progress) return;
    const controller = new AbortController();
    answerWork.current?.abort(); answerWork.current = controller;
    setAsking(true); setAnswer(null);
    reportRequest<Answer>(record.id, "scan/question/", { source_language: source, language, question: "", selected_ids: [] }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setAnswer(result); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); })
      .finally(() => { if (!controller.signal.aborted) setAsking(false); });
    return () => controller.abort();
  }, [record.id, source, language, scanned.length, progress]);

  const changeSource = (value: string) => {
    setSource(value); setScan(null); setSelected(null); setTranslated({});
    setScanned(cachedPages.current.get(value) || []);
  };

  const scanPages = async (all: boolean) => {
    if (!meta || work.current) return;
    const controller = new AbortController(); work.current = controller;
    setError(""); setAnswer(null);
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

  const ask = async (summary = false) => {
    if (!summary && !question.trim() && !selected) return;
    answerWork.current?.abort();
    const controller = new AbortController(); answerWork.current = controller;
    setAsking(true); setError(""); setAnswer(null);
    try {
      const result = await reportRequest<Answer>(record.id, "scan/question/", {
        source_language: source, language, question: summary ? "" : question,
        selected_ids: !summary && selected ? [selected.id] : [],
      }, controller.signal);
      if (!controller.signal.aborted) setAnswer(result);
    } catch (e) { if (!controller.signal.aborted) setError(errorText(e)); }
    finally { if (!controller.signal.aborted) setAsking(false); }
  };

  const download = async () => {
    try {
      const blob = await reportBlob(record.id, "original/");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = `original-report${meta?.extension || ""}`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(errorText(e)); }
  };

  const selectBlock = (block: Block) => { setSelected(block); setAnswer(null); };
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
              {scan && <p className="text-xs text-muted-foreground">{scan.method === "ocr" ? "OCR" : "Embedded PDF text"} · {scan.blocks.length} text regions · all unverified. Amber = low OCR confidence. No automatic interpretation of X-rays, scans or anatomical drawings.</p>}
              {scan?.state === "unreadable" && <p role="alert" className="text-sm text-amber-700">No readable text. Refer to the original and ask your clinician.</p>}
              {translationStatus && <p role="status" className="text-sm text-muted-foreground">{translationStatus}</p>}
              {selected && <div className="rounded-md border border-primary p-3"><p className="font-medium text-sm">Selected region · {selected.id}</p><p className="whitespace-pre-wrap break-words text-sm">{translated[selected.id] || selected.text}</p>{translated[selected.id] && <p className="mt-1 text-xs text-muted-foreground">Source: {selected.text}</p>}<Button variant="ghost" size="sm" onClick={() => setSelected(null)}>Clear selection</Button></div>}
              <div className="max-h-52 space-y-1 overflow-auto">
                {scan?.blocks.map((block, index) => <button key={block.id} onClick={() => selectBlock(block)} className={`block w-full rounded border p-2 text-left text-sm break-words ${selected?.id === block.id ? "border-primary" : ""}`}><span className="text-xs text-muted-foreground">{index + 1} · {block.confidence === null ? "PDF text" : `${Math.round(block.confidence * 100)}% OCR`}</span><div>{translated[block.id] || block.text}</div>{translated[block.id] && <div className="text-xs text-muted-foreground">Source: {block.text}</div>}</button>)}
              </div>
            </div>
          </div>
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Report highlights & questions</h3><Button variant="outline" disabled={asking || !scanned.length || !!progress} onClick={() => ask(true)}>Find report highlights</Button></div>
          <p className="text-sm text-muted-foreground">Results cite scanned text only. They may be incomplete or inaccurate and cannot diagnose or recommend treatment. For medical decisions, consult your clinician.</p>
          <label className="block text-sm font-medium" htmlFor="report-question">Ask about {selected ? `selected region ${selected.id}` : "this report"}</label>
          <div className="flex flex-wrap gap-2"><input id="report-question" className="min-w-0 flex-1 rounded border bg-background p-2" maxLength={1000} placeholder="What does the report say about this finding?" value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !asking && scanned.length && !progress) ask(); }} /><Button disabled={asking || !scanned.length || !!progress || (!question.trim() && !selected)} onClick={() => ask()}>{asking ? "Finding evidence…" : "Find evidence"}</Button></div>
          {answer && <div className="space-y-2" aria-live="polite">
            <p className="text-sm font-medium">{answer.message}</p><p className="text-xs text-muted-foreground">Coverage: {answer.pages_scanned.length} / {answer.total_pages} pages processed · {answer.method === "local_model" ? "Local AI selected excerpts" : "Extractive retrieval"}</p>
            {answer.translation.status !== "source" && <p className="text-xs text-muted-foreground">{answer.translation.message}</p>}
            {answer.evidence.map(b => <div key={b.id} className="rounded-lg border p-3 text-sm break-words"><Button variant="link" className="h-auto p-0" disabled={!!progress} onClick={() => { setPage(b.page); if (page === b.page) selectBlock(b); }}>Page {b.page} · {b.id}</Button><p>{answer.translation.translations[b.id] || b.text}</p>{answer.translation.translations[b.id] && <p className="text-xs text-muted-foreground">Source: {b.text}</p>}</div>)}
          </div>}
        </div>
      </>}
    </section>
  );
}
