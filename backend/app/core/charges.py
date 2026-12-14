"""Conservative one-to-one charge/discharge matching.

Lender or borrower names alone never release a charge. Unknown references,
conflicting parcel identifiers, negated releases and ambiguous matches abstain.
These are screening rules, not authoritative register verification.
"""
import re
import unicodedata


def _digits(text):
    return "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in str(text or ""))


def canonical(value) -> str:
    value = _digits(value)
    return re.sub(r"[^\w/\-]", "", unicodedata.normalize("NFKC", str(value or "")).upper())


def reference_tokens(text: str) -> set:
    return {canonical(m) for m in re.findall(r"(?<![\w/-])([A-Z]{2,}[-/][A-Z0-9]+(?:[-/][A-Z0-9]+)+)(?![\w/-])",
                                           _digits(text).upper())}


# --- Entry classification -------------------------------------------------
#
# An encumbrance entry is classified into exactly one of:
#   NO_CHARGE   explicit absence of any charge ("Nil encumbrances recorded")
#   RELEASED    a charge is recorded as discharged/closed
#   OUTSTANDING a charge exists (alone, or with an explicit lack of discharge)
#   AMBIGUOUS   anything else; callers must treat it as NOT suppressing a charge
#
# A word such as "nil", "none" or "ಇಲ್ಲ" is NOT evidence of absence on its own:
# "none of the loans discharged" and "ಬಿಡುಗಡೆ ದಾಖಲೆ ಇಲ್ಲ" ("no release document")
# both describe a charge that still stands.
NO_CHARGE, RELEASED, OUTSTANDING, AMBIGUOUS = "no_charge", "released", "outstanding", "ambiguous"

_CHARGE_NOUNS = (r"(?:encumbrances?|charges?|mortgages?|liens?|loans?|dues|hypothecation)")
# Evidence a charge is present or still standing.
_POSITIVE_CHARGE = (
    r"\boutstanding\b|\bsubsisting\b|\bremain(?:s|ing)?\b|\bcontinu(?:es|ing)\b|\bexists?\b|\bexisting\b",
    r"\bnot\s+(?:been\s+)?(?:discharged|released|repaid|satisfied|closed|cleared)\b",
    r"\bno\s+(?:discharge|release|repayment|satisfaction|closure|noc)\b",
    r"\b(?:undischarged|unreleased|unpaid|unsatisfied)\b",
    r"\bnone\s+of\b",
    r"\bpending\b|\bawaiting\b",
    r"ಇದೆ", r"ಬಾಕಿ", r"ಬಿಡುಗಡೆ\s*(?:ದಾಖಲೆ\s*)?ಇಲ್ಲ", r"ತೀರಿಸಲಾಗಿಲ್ಲ", r"ಬಿಡುಗಡೆಯಾಗಿಲ್ಲ",
)
# Explicit absence: the whole entry must be one of these shapes, with only
# harmless filler left over. Anchored, so incidental words cannot trigger it.
_NIL_ENTRY = re.compile(
    r"^\W*(?:"
    r"(?:nil|none|no)\s*(?:" + _CHARGE_NOUNS + r")?(?:\s*(?:or|and|/|,)\s*" + _CHARGE_NOUNS + r")*"
    r"|(?:not|never)\s+(?:encumbered|mortgaged)"
    r"|(?:free|clear)\s+(?:from|of)\s+(?:all\s+)?" + _CHARGE_NOUNS +
    r"|(?:there\s+(?:is|are)\s+)?no\s+" + _CHARGE_NOUNS + r"(?:\s*(?:or|and|/|,)\s*" + _CHARGE_NOUNS + r")*"
    r")(?:\s+(?:is|are|was|were|found|recorded|registered|noted|reported|against\s+(?:the\s+)?(?:land|property|parcel|survey|rtc)|on\s+record|as\s+on\s+date|"
    r"for\s+(?:the\s+)?(?:period|years?)[\w\s\-/]*))*\W*$"
)
_NIL_KANNADA = re.compile(
    r"^\W*(?:ಯಾವುದೇ\s*)?(?:ಅಡಮಾನ|ಋಣಭಾರ|ಭಾರ|ಸಾಲ|ಋಣ)\s*(?:ಅಥವಾ\s*(?:ಅಡಮಾನ|ಋಣಭಾರ|ಭಾರ|ಸಾಲ)\s*)?ಇಲ್ಲ(?:ವೆಂದು\s*ದಾಖಲಾಗಿದೆ)?\W*$"
)
_RELEASE_WORDS = re.compile(r"\b(discharged|released|satisfied|loan closed|repaid|no dues)\b|ಸಾಲ ತೀರಿಸಲಾಗಿದೆ")


def _positive_charge_evidence(body: str) -> bool:
    return any(re.search(p, body) for p in _POSITIVE_CHARGE)


def split_clauses(text: str) -> list:
    """Split a compound entry so each charge is judged on its own clause.

    Only entries naming two or more distinct references are split; a single
    charge described across several clauses stays one unit.
    """
    if len(reference_tokens(str(text or ""))) < 2:
        return [str(text or "").strip()] if str(text or "").strip() else []
    parts = re.split(r"[;,\n]|\b(?:but|while|whereas|however)\b|ಆದರೆ", str(text or ""), flags=re.I)
    return [p.strip() for p in parts if p and p.strip()]


def is_release(text: str) -> bool:
    body = _digits(str(text or "")).lower()
    if _positive_charge_evidence(body):
        return False
    return bool(_RELEASE_WORDS.search(body))


def is_nil_entry(text: str) -> bool:
    """True only for an explicit statement that NO charge exists.

    An empty entry is not evidence either way, so it is treated as nil only so
    that blank cells are skipped; it cannot clear a charge elsewhere. Anything
    that also carries positive-charge wording ("outstanding", "none of the
    loans discharged", "mortgage exists, no release document") is not nil.
    """
    body = _digits(str(text or "")).strip().lower()
    if not body:
        return True
    if reference_tokens(body) or _positive_charge_evidence(body) or _RELEASE_WORDS.search(body):
        return False
    return bool(_NIL_ENTRY.match(body) or _NIL_KANNADA.match(body))


def classify_entry(text: str) -> str:
    body = _digits(str(text or "")).strip().lower()
    if is_nil_entry(body) and body:
        return NO_CHARGE
    if is_release(body):
        return RELEASED
    if _positive_charge_evidence(body) or reference_tokens(body):
        return OUTSTANDING
    if re.search(_CHARGE_NOUNS + r"|ಅಡಮಾನ|ಸಾಲ", body):
        return AMBIGUOUS
    return AMBIGUOUS


def compatible(charge: dict, discharge: dict) -> bool:
    # A strong reference is mandatory, even if there is only one charge.
    refs = set(charge.get("references") or ())
    if not refs or not refs.intersection(discharge.get("references") or ()):
        return False
    for key in ("parcel", "lender", "borrower"):
        a, b = canonical(charge.get(key)), canonical(discharge.get(key))
        if a and b and a != b:
            return False
    a, b = charge.get("date"), discharge.get("date")
    if a and b and b < a:
        return False
    return True


def matched_charges(charges: list, discharges: list) -> set:
    """Only unambiguous releases clear charges; duplicate representations dedupe.

    A release entry must identify exactly one distinct charge. Multiple explicit
    release entries may live in one document, but a single ambiguous entry is
    never reused to release multiple obligations.
    """
    cleared = set()
    for release in discharges:
        candidates = {c["key"] for c in charges if compatible(c, release)}
        if len(candidates) == 1:
            cleared.update(candidates)
    return cleared
