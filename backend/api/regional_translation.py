"""Regional translation adapters for already verified, evidence-linked English facts.

This module never discovers facts. Hindi uses the configured local report model only
for translation; Bhojpuri is deliberately limited to reviewed deterministic templates.
"""
import re

from .report_language import (LANGUAGES, NUMBERS, UNITS, ABBREVIATION_RE, PROTECTED_RE, NEGATION_RE,
                              BHO_MARKER_RE, LanguageUnavailable, model_json,
                              has_negation)

HINDI_TRANSLATION_PROMPT = (
    "Translate only the supplied verified English report explanation into natural Hindi. "
    "Use Devanagari. This is translation, not a request to answer or infer anything. "
    "Preserve negation, uncertainty, and meaning. "
    "Do not add medical findings, advice, values, units, abbreviations, or citations. "
    "Return only the required JSON object."
)
VALUE_UNIT_RE = re.compile(
    r"(?<!\w)[+-]?\d+(?:[.,]\d+)*(?:\s*%)?\s*(?:mg/dL|g/dL|mmHg|mmol/L|ng/mL|mL|min|mcg|mg|IU|bpm|cm|mm|fL|pg|U/L|mEq/L|cells/uL|thou/uL|mil/uL|x10\^\d+/L)(?!\w)", re.I)
TERM_ABBREVIATION_RE = re.compile(
    r"(?<!\w)(?:ha?emoglobin|hemoglobin|white blood cell(?:s)?|red blood cell(?:s)?|platelets?|glucose|creatinine)"
    r"\s*\((?:HbA1c|MCHC|MCV|MCH|Hb|RBC|WBC|CBC|ESR|CRP|BP|SpO2|BMI)\)(?!\w)", re.I)

# Reviewed, intentionally small glossary. Values and medical terms stay in the source form.
BHOJPURI_GLOSSARY = {
    "report": "रिपोर्ट",
    "recorded": "दर्ज",
    "result": "जाँच के नतीजा",
    "low": "दिहल सीमा से कम",
    "high": "दिहल सीमा से बेसी",
    "within_range": "दिहल सीमा के भीतर",
    "no_diagnosis": "कवनो निदान दर्ज नइखे",
    "not_reported": "रिपोर्ट में दर्ज नइखे",
    "is_written": "लिखल बा",
    "review": "मूल रिपोर्ट से मिलान करीं",
}

_DIAGNOSIS_ABSENT = re.compile(
    r"\b(?:no diagnosis (?:is )?(?:provided|recorded|documented|mentioned)|"
    r"(?:the )?(?:synthetic )?report (?:explicitly )?states that no diagnosis is (?:provided|recorded|documented|mentioned))\b", re.I)
_VALUE = re.compile(
    r"(?P<term>ha?emoglobin|hb|wbc|rbc|platelets?|glucose|creatinine|sodium|potassium|result)"
    r"(?:\s*\((?P<abbr>HbA1c|MCHC|MCV|MCH|Hb|RBC|WBC|CBC|ESR|CRP|BP|SpO2|BMI)\))?"
    r"(?:\s+(?:result|level|value|count))?\s*(?:is|was|of|:)?\s*"
    r"(?P<value>[+-]?\d+(?:[.,]\d+)*)\s*(?P<unit>mg/dL|g/dL|mmHg|mmol/L|ng/mL|"
    r"mL|min|mcg|mg|IU|bpm|cm|mm|fL|pg|U/L|mEq/L|cells/uL|thou/uL|mil/uL|%)"
    r"(?P<tail>[^.]{0,100})", re.I)
_LOW = re.compile(r"\b(?:low|below|decreased|reduced)\b", re.I)
_HIGH = re.compile(r"\b(?:high|above|increased|elevated)\b", re.I)
_NORMAL = re.compile(r"\b(?:within (?:the )?(?:stated )?range|within range|normal)\b", re.I)
_PRESCRIPTION_LIST = re.compile(
    r"^(?:the report )?(?:lists|records|mentions)\s+(.{2,100}?)\s*[.]?$", re.I)
_DISCHARGE_DATE = re.compile(r"^(?:the )?discharge date\s*(?:is|was|:)?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})[.]?$", re.I)
_HINDI_CONCEPTS = {
    "diagnosis": (r"\bdiagnos\w*\b", r"निदान"),
    "infection": (r"\binfection\w*\b", r"संक्रमण"),
    "cancer": (r"\bcancer\b", r"कैंसर"),
    "tumor": (r"\btumou?r\b", r"ट्यूमर|गांठ"),
    "fracture": (r"\bfracture\b", r"फ्रैक्चर"),
    "pneumonia": (r"\bpneumonia\b", r"निमोनिया"),
    "diabetes": (r"\bdiabet(?:es|ic)\b", r"मधुमेह|डायबिटीज"),
    "hypertension": (r"\bhypertension\b", r"उच्च रक्तचाप"),
    "positive": (r"\bpositive\b", r"सकारात्मक"),
    "negative": (r"\bnegative\b", r"नकारात्मक"),
    "low": (r"\b(?:low|below|decreased|reduced)\b", r"कम|से नीचे"),
    "high": (r"\b(?:high|above|increased|elevated)\b", r"अधिक|ऊँचा|बढ़ा हुआ"),
}


def _source_tokens(text, sources):
    allowed = {m.group(0).casefold(): m.group(0)
               for source in sources for m in PROTECTED_RE.finditer(source)}
    found = [m.group(0) for m in PROTECTED_RE.finditer(text)]
    return allowed, found


def _validate(text, sources, language):
    allowed, found = _source_tokens(text, sources)
    if any(token.casefold() not in allowed for token in found):
        return "protected_token_not_in_evidence"
    source_text = " ".join(sources)
    for number in NUMBERS.findall(text):
        if number not in NUMBERS.findall(source_text):
            return "numeric_value_not_in_evidence"
    for unit in UNITS.findall(text):
        if unit.casefold() not in {u.casefold() for u in UNITS.findall(source_text)}:
            return "unit_not_in_evidence"
    if NEGATION_RE.search(" ".join(sources)) and not has_negation(text, language):
        return "negation_not_preserved"
    return None


def _same_protected_content(source, translated):
    if NUMBERS.findall(source) != NUMBERS.findall(translated):
        return "numeric_value_changed"
    if [u.casefold() for u in UNITS.findall(source)] != [u.casefold() for u in UNITS.findall(translated)]:
        return "unit_changed"
    if [a.casefold() for a in ABBREVIATION_RE.findall(source)] != [a.casefold() for a in ABBREVIATION_RE.findall(translated)]:
        return "abbreviation_changed"
    return None


def translate_hindi(text, sources):
    """Use the local configured model for translation only; never create facts here."""
    allowed, _ = _source_tokens(text, sources)
    source_text = " ".join(sources)
    for source in sources:
        for pattern in (VALUE_UNIT_RE, TERM_ABBREVIATION_RE):
            for match in pattern.finditer(source):
                allowed[match.group(0).casefold()] = match.group(0)
    stopwords = {"the", "this", "that", "report", "synthetic", "prescription", "summary",
                 "hospital", "it", "he", "she", "they", "we", "i", "a", "an", "possible",
                 "positive", "negative", "low", "high", "recorded", "reference", "range"}
    source_terms = {}
    for match in re.finditer(r"(?<!\w)[A-Z][A-Za-z0-9+-]{2,}(?!\w)", text):
        term = match.group(0)
        if term.casefold() in stopwords:
            continue
        source_match = re.search(r"(?<!\w)" + re.escape(term) + r"(?!\w)", source_text, re.I)
        if source_match:
            source_terms[term.casefold()] = source_match.group(0)
    allowed.update(source_terms)
    terms = sorted({re.escape(term) for term in source_terms.values()}, key=len, reverse=True)
    composite = [re.escape(m.group(0)) for m in TERM_ABBREVIATION_RE.finditer(text)
                 if m.group(0).casefold() in allowed]
    value_units = [re.escape(m.group(0)) for m in VALUE_UNIT_RE.finditer(text)
                   if m.group(0).casefold() in allowed]
    special = sorted(set(composite + value_units), key=len, reverse=True)
    alternatives = [f"(?:{'|'.join(special)})"] if special else []
    alternatives.append(f"(?:{PROTECTED_RE.pattern})")
    if terms:
        alternatives.append(f"(?<![\\w])(?:{'|'.join(terms)})(?![\\w])")
    protected_re = re.compile("|".join(alternatives), re.I)
    items = []

    def protect(match):
        token = allowed.get(match.group(0).casefold())
        if token is None:
            return match.group(0)
        marker = f"ZXQ{len(items):03d}QXZ"
        items.append((marker, token))
        return marker

    prepared = protected_re.sub(protect, text)
    try:
        placeholder_rule = ("Copy each listed placeholder exactly once, in the same order: " +
                            ", ".join(marker for marker, _ in items) + ". " if items else
                            "No placeholders are present; do not emit any ZXQ placeholder. ")
        result = model_json(HINDI_TRANSLATION_PROMPT + placeholder_rule, {"text": prepared},
                            schema={"type": "object", "properties": {"text": {"type": "string", "maxLength": 1200}},
                                    "required": ["text"]}, max_tokens=600)
    except LanguageUnavailable as exc:
        return None, exc.code
    translated = result.get("text")
    if not isinstance(translated, str) or not translated.strip():
        return None, "translation_empty"
    markers = re.findall(r"ZXQ\d{3}QXZ", translated)
    expected_markers = [marker for marker, _ in items]
    if markers != expected_markers or re.search(r"ZXQ", re.sub(r"ZXQ\d{3}QXZ", "", translated)):
        return None, "protected_token_changed"
    for marker, token in items:
        translated = translated.replace(marker, token)
    if not any("\u0900" <= c <= "\u097f" and c.isalpha() for c in translated):
        return None, "requested_script_missing"
    source_meaning = (text + " " + " ".join(sources)).casefold()
    for name, (english_pattern, hindi_pattern) in _HINDI_CONCEPTS.items():
        if re.search(hindi_pattern, translated, re.I) and not re.search(english_pattern, source_meaning, re.I):
            return None, "unsupported_medical_finding"
    if _validate(translated, sources, "hi"):
        return None, _validate(translated, sources, "hi")
    error = _same_protected_content(text, translated)
    if error:
        return None, error
    return translated, None


def translate_bhojpuri(text, sources):
    """Translate only a narrow set of reviewed report statements, deterministically."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    cleaned = re.sub(r"[.!?]+$", "", cleaned).strip()
    if _DIAGNOSIS_ABSENT.fullmatch(cleaned) or re.fullmatch(
            r"(?:(?:the|this|synthetic|pathology)\s+){0,4}report (?:does not|doesn't|did not) (?:record|provide|contain|mention) a diagnosis", cleaned, re.I):
        output = "रिपोर्ट में कवनो निदान दर्ज नइखे।"
    else:
        medication = _PRESCRIPTION_LIST.fullmatch(cleaned)
        date = _DISCHARGE_DATE.fullmatch(cleaned)
        if medication and re.search(r"\b(?:prescription|medication|medicine|rx|dosage)\b", " ".join(sources), re.I):
            payload = medication.group(1).strip()
            if _validate(payload, sources, "bho"):
                return None, "protected_token_not_in_evidence"
            output = f"रिपोर्ट में {payload} लिखल बा।"
        elif date:
            date_text = date.group(1)
            if date_text not in " ".join(sources):
                return None, "protected_token_not_in_evidence"
            output = f"छुट्टी के तारीख {date_text} रिपोर्ट में लिखल बा।"
        else:
            value = _VALUE.search(cleaned)
            if not value:
                return None, "bhojpuri_template_unavailable"
            term = value.group("term")
            abbreviation = value.group("abbr")
            value_text, unit = value.group("value"), value.group("unit")
            # Only retain terms and values present verbatim in cited OCR evidence.
            source_text = " ".join(sources)
            if term.casefold() not in source_text.casefold() or value_text not in source_text or unit.casefold() not in source_text.casefold():
                return None, "protected_token_not_in_evidence"
            if _LOW.search(value.group("tail")):
                conclusion = BHOJPURI_GLOSSARY["low"] + " बा"
            elif _HIGH.search(value.group("tail")):
                conclusion = BHOJPURI_GLOSSARY["high"] + " बा"
            elif _NORMAL.search(value.group("tail")):
                conclusion = BHOJPURI_GLOSSARY["within_range"] + " बा"
            else:
                conclusion = "रिपोर्ट में लिखल बा"
            label = term + (f" ({abbreviation})" if abbreviation else "")
            output = f"{label} के मान {value_text} {unit} {conclusion}।"
    error = _validate(output, sources, "bho")
    if error:
        return None, error
    error = _same_protected_content(text, output)
    if error:
        return None, error
    if not BHO_MARKER_RE.search(output):
        return None, "bhojpuri_template_invalid"
    return output, None


def translate_regional(text, sources, language):
    if language == "hi":
        return translate_hindi(text, sources)
    if language == "bho":
        return translate_bhojpuri(text, sources)
    raise LanguageUnavailable(f"No regional translator is configured for {LANGUAGES.get(language, language)}.",
                              "translation_engine_unavailable")
