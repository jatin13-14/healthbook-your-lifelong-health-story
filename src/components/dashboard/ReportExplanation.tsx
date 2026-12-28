import { Button } from "@/components/ui/button";

export type Source = { id: string; page: number; text: string; bbox: [number, number, number, number] | null; confidence: number | null; origin: "ocr" | "vision_candidate"; review_required: boolean };
export type Explanation = { status: string; language: string; message: string; error_code?: string | null; fallback_language?: string | null; sections: { kind: string; text: string; source_ids: string[]; uncertain: boolean }[]; evidence: Source[]; included_pages: number[]; pages_scanned: number[]; total_pages: number; model: string };
export type PageExplanation = Explanation & { page: number; kind: string; elements: string[]; visual_hypotheses?: string[]; visual_status: string; visual_candidates: Source[]; text_regions: number; source_method: string };
const en = {
  summary: "Detailed report summary", page: "Current page", all: "All scanned pages", retry: "Refresh summary",
  processing: "Understanding report…", scanFirst: "Scan a page to understand its contents.",
  ask: "Ask about this report", selected: "Ask about selected region", askButton: "Ask question",
  asking: "Preparing answer…", placeholder: "What does this report mean? Explain this section…",
  noModel: "Local AI is unavailable. Start Ollama and install the configured local report model, then refresh. Raw source text is not a translated summary.",
  visual: "Possible visual transcription — verify on original", textRegions: "OCR text regions",
  visualHypotheses: "Unverified visual model guesses — check the original",
  type: "Likely document type", elements: "Detected page elements", visionUnavailable: "Visual model not available; only text evidence was processed.",
  review: "Unverified AI explanation. It describes report content, not a diagnosis or treatment recommendation.",
  raw: "Original source excerpts (not translated answers)", coverage: "Scanned pages", considered: "Pages represented in model input",
  uncertain: "Uncertain reading — verify the original", source: "Source", noSource: "No dependable source text found.",
  pageLabel: "Page", stop: "Stop summary", labels: "Translate OCR labels", setup: "Local AI setup needed",
  overview: "Overview", recorded_finding: "Recorded findings", reported_plan: "What the report records or recommends",
  term_explanation: "Meaning of written terms", unclear: "Unclear information",
  laboratory: "Laboratory report", imaging_report: "Imaging report", cardiology_report: "Cardiology document",
  prescription: "Prescription", discharge_summary: "Discharge summary", procedure_report: "Procedure report",
  medical_document: "Medical document", unknown: "Unknown",
  printed_text: "Printed text", handwriting: "Handwriting", table: "Table", diagram: "Diagram", medical_image: "Medical image",
  stamp: "Stamp", signature: "Signature", unreadable: "Unreadable areas",
};
type Labels = typeof en;
const hi: Labels = {
  summary: "रिपोर्ट का विस्तृत सारांश", page: "वर्तमान पृष्ठ", all: "सभी स्कैन किए गए पृष्ठ", retry: "सारांश दोबारा बनाएँ",
  processing: "रिपोर्ट समझी जा रही है…", scanFirst: "रिपोर्ट समझने के लिए एक पृष्ठ स्कैन करें।",
  ask: "इस रिपोर्ट के बारे में पूछें", selected: "चुने गए हिस्से के बारे में पूछें", askButton: "सवाल पूछें",
  asking: "जवाब तैयार हो रहा है…", placeholder: "यह रिपोर्ट क्या कहना चाहती है? इस हिस्से का मतलब क्या है?",
  noModel: "स्थानीय AI उपलब्ध नहीं है। Ollama चालू करें और कॉन्फ़िगर किया गया स्थानीय रिपोर्ट मॉडल स्थापित करें। मूल OCR पाठ अनुवादित सारांश नहीं है।",
  visual: "चित्र से संभावित लिखावट — मूल रिपोर्ट से पुष्टि करें", textRegions: "OCR पाठ क्षेत्र",
  visualHypotheses: "चित्र मॉडल के अपुष्ट अनुमान — मूल रिपोर्ट से जाँचें",
  type: "संभावित रिपोर्ट का प्रकार", elements: "पृष्ठ पर पहचाने गए हिस्से", visionUnavailable: "चित्र-पहचान मॉडल उपलब्ध नहीं है; केवल पाठ के स्रोत इस्तेमाल हुए हैं।",
  review: "AI का अपुष्ट स्पष्टीकरण। यह रिपोर्ट में लिखी बातों का वर्णन है, निदान या इलाज की सलाह नहीं।",
  raw: "मूल स्रोत पाठ (अनुवादित जवाब नहीं)", coverage: "स्कैन किए गए पृष्ठ", considered: "AI को दिए गए स्रोतों के पृष्ठ",
  uncertain: "अस्पष्ट पढ़ाई — मूल रिपोर्ट से पुष्टि करें", source: "स्रोत", noSource: "भरोसेमंद स्रोत पाठ नहीं मिला।",
  pageLabel: "पृष्ठ", stop: "सारांश रोकें", labels: "OCR लेबल का अनुवाद करें", setup: "स्थानीय AI सेटअप आवश्यक",
  overview: "रिपोर्ट के बारे में", recorded_finding: "रिपोर्ट में लिखे निष्कर्ष", reported_plan: "रिपोर्ट में लिखी सलाह या योजना",
  term_explanation: "लिखे हुए शब्दों का अर्थ", unclear: "अस्पष्ट जानकारी",
  laboratory: "लैब रिपोर्ट", imaging_report: "इमेजिंग रिपोर्ट", cardiology_report: "हृदय संबंधी रिपोर्ट",
  prescription: "दवा की पर्ची", discharge_summary: "अस्पताल से छुट्टी का सारांश", procedure_report: "प्रक्रिया की रिपोर्ट",
  medical_document: "चिकित्सीय दस्तावेज़", unknown: "अज्ञात",
  printed_text: "छपा हुआ पाठ", handwriting: "हाथ की लिखावट", table: "तालिका", diagram: "चित्र", medical_image: "मेडिकल इमेज",
  stamp: "मोहर", signature: "हस्ताक्षर", unreadable: "अपठनीय भाग",
};
const bho: Labels = {
  summary: "रिपोर्ट के विस्तार से सारांश", page: "ई पन्ना", all: "सभ स्कैन भइल पन्ना", retry: "सारांश फेर बनाईं",
  processing: "रिपोर्ट समझल जा रहल बा…", scanFirst: "रिपोर्ट समझे खातिर पन्ना स्कैन करीं।",
  ask: "ई रिपोर्ट के बारे में पूछीं", selected: "चुनल हिस्सा के बारे में पूछीं", askButton: "सवाल पूछीं",
  asking: "जवाब बन रहल बा…", placeholder: "ई रिपोर्ट का कहत बा? ई हिस्सा के मतलब का बा?",
  noModel: "लोकल AI उपलब्ध नइखे। Ollama चालू करीं आ कॉन्फ़िगर कइल लोकल रिपोर्ट मॉडल लगाईं। मूल OCR अनुवादित सारांश नइखे।",
  visual: "चित्र से संभावित लिखावट — मूल रिपोर्ट से मिलाईं", textRegions: "OCR लिखावट वाला हिस्सा",
  visualHypotheses: "चित्र मॉडल के अपुष्ट अनुमान — मूल रिपोर्ट से मिलाईं",
  type: "रिपोर्ट के संभावित किसिम", elements: "पन्ना पर मिलल हिस्सा", visionUnavailable: "चित्र पढ़े वाला मॉडल उपलब्ध नइखे; खाली लिखावट के इस्तेमाल भइल बा।",
  review: "AI के अपुष्ट समझावन बा। ई रिपोर्ट में लिखल बात बतावत बा, निदान भा इलाज के सलाह नइखे।",
  raw: "मूल स्रोत के लिखावट (अनुवादित जवाब ना)", coverage: "स्कैन भइल पन्ना", considered: "AI के दिहल स्रोत वाला पन्ना",
  uncertain: "लिखावट साफ नइखे — मूल रिपोर्ट से मिलाईं", source: "स्रोत", noSource: "भरोसेमंद लिखावट ना मिलल।",
  pageLabel: "पन्ना", stop: "सारांश रोकीं", labels: "OCR लेबल के अनुवाद करीं", setup: "लोकल AI सेटअप जरूरी",
  overview: "रिपोर्ट के बारे में", recorded_finding: "रिपोर्ट में लिखल निष्कर्ष", reported_plan: "रिपोर्ट में लिखल सलाह भा योजना",
  term_explanation: "लिखल शब्द के मतलब", unclear: "असाफ जानकारी",
  laboratory: "लैब रिपोर्ट", imaging_report: "इमेजिंग रिपोर्ट", cardiology_report: "दिल से जुड़ल रिपोर्ट",
  prescription: "दवाई के पर्ची", discharge_summary: "अस्पताल से छुट्टी के सारांश", procedure_report: "प्रक्रिया के रिपोर्ट",
  medical_document: "चिकित्सा के कागज", unknown: "पता नइखे",
  printed_text: "छपल लिखावट", handwriting: "हाथ के लिखावट", table: "तालिका", diagram: "चित्र", medical_image: "मेडिकल इमेज",
  stamp: "मोहर", signature: "हस्ताक्षर", unreadable: "ना पढ़ाए वाला हिस्सा",
};
export function reportLabels(language: string): Labels { return language === "hi" ? hi : language === "bho" ? bho : en; }
function label(labels: Labels, key: string) { return labels[key as keyof Labels] || key.replace(/_/g, " "); }

export function ExplanationContent({ result, language, onSource }: { result: Explanation; language: string; onSource: (source: Source) => void }) {
  const t = reportLabels(language);
  const get = (id: string) => result.evidence.find(b => b.id === id);
  return <div className="space-y-3 text-sm" aria-live="polite">
    <p className={result.status === "review_required" ? "rounded-md border bg-muted/30 p-2 text-xs" : "rounded-md border border-amber-500/50 bg-amber-50 p-2 text-amber-900"}>{result.message}</p>
    {result.error_code && <p className="text-xs text-muted-foreground">Status: {result.error_code}</p>}
    {result.sections.map((section, i) => <article key={i} className="space-y-2 rounded-lg border p-3">
      <h4 className="font-semibold text-foreground">{label(t, section.kind)}</h4>
      <p className="whitespace-pre-wrap break-words leading-relaxed">{section.text}</p>
      {section.uncertain && <p className="text-xs font-medium text-amber-700">{t.uncertain}</p>}
      <div className="space-y-1 border-t pt-2">
        {section.source_ids.map(id => { const b = get(id); return b && <div key={id} className="rounded bg-muted/40 p-2">
          <Button variant="link" className="h-auto p-0 text-xs" onClick={() => onSource(b)}>{t.source}: {t.pageLabel} {b.page} · {b.id}{b.origin === "vision_candidate" ? " · visual" : ""}</Button>
          <p className="text-xs text-muted-foreground break-words whitespace-pre-wrap">{b.text}</p>
        </div>; })}
      </div>
    </article>)}
    {result.sections.length === 0 && result.evidence.length > 0 && <details className="rounded border p-2">
      <summary className="cursor-pointer font-medium">{t.raw}</summary>
      {result.evidence.map(b => <div key={b.id} className="border-b py-2 last:border-b-0"><Button variant="link" className="h-auto p-0 text-xs" onClick={() => onSource(b)}>{t.pageLabel} {b.page} · {b.id}</Button><p className="text-xs break-words">{b.text}</p></div>)}
    </details>}
    {result.sections.length === 0 && !result.evidence.length && <p className="text-xs text-muted-foreground">{t.noSource}</p>}
    <p className="text-xs text-muted-foreground">{t.coverage}: {result.pages_scanned.length}/{result.total_pages} · {t.considered}: {result.included_pages.join(", ") || "—"}</p>
  </div>;
}

export function PageSummary({ result, language, onSource }: { result: PageExplanation; language: string; onSource: (source: Source) => void }) {
  const t = reportLabels(language);
  return <div className="space-y-3 rounded-lg border p-3">
    <div className="flex flex-wrap items-center justify-between gap-1"><h4 className="font-semibold">{t.pageLabel} {result.page}</h4><span className="rounded border px-2 py-1 text-xs">{label(t, result.kind)}</span></div>
    <p className="text-xs text-muted-foreground">{t.type}: {label(t, result.kind)} · {result.text_regions} {t.textRegions}</p>
    {result.elements.length > 0 && <div><p className="text-xs font-medium">{t.elements}</p><div className="mt-1 flex flex-wrap gap-1">{result.elements.map(e => <span key={e} className="rounded bg-muted px-2 py-1 text-xs">{label(t, e)}</span>)}</div></div>}
    {result.visual_status !== "review_required" && <p className="text-xs text-muted-foreground">{t.visionUnavailable}</p>}
    {!!result.visual_hypotheses?.length && <details className="rounded border border-amber-500/50 p-2">
      <summary className="cursor-pointer text-xs font-medium">{t.visualHypotheses}</summary>
      <div className="mt-2 flex flex-wrap gap-1">{result.visual_hypotheses.map((e, i) => <span key={`${e}-${i}`} className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">{label(t, e)}</span>)}</div>
    </details>}
    <ExplanationContent result={result} language={language} onSource={onSource} />
    {result.visual_candidates.length > 0 && <details className="rounded border border-amber-500/50 p-2">
      <summary className="cursor-pointer text-sm font-medium">{t.visual}</summary>
      {result.visual_candidates.map(b => <div key={b.id} className="border-b py-2 text-xs last:border-b-0"><Button variant="link" className="h-auto p-0 text-xs" onClick={() => onSource(b)}>{t.pageLabel} {b.page} · {b.id}</Button><p className="break-words">{b.text}</p></div>)}
    </details>}
  </div>;
}
