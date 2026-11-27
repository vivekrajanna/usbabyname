"""Pure-Python phonetic encoding & Sound-Alike edge similarity engine."""

import re
from typing import Dict, List, Tuple


SOUNDEX_MAP = {
    "B": "1", "F": "1", "P": "1", "V": "1",
    "C": "2", "G": "2", "J": "2", "K": "2", "Q": "2", "S": "2", "X": "2", "Z": "2",
    "D": "3", "T": "3",
    "L": "4",
    "M": "5", "N": "5",
    "R": "6",
}

PHONETIC_SUFFIXES = [
    ("aiden", ("aiden", "ayden", "aden", "edan", "yden")),
    ("leigh", ("leigh", "ley", "lee", "lie", "ly")),
    ("anna", ("anna", "iana", "ianna", "ana", "ina", "ena")),
    ("tin", ("tin", "ten", "tina", "tine", "tyn")),
    ("son", ("son", "sen", "syn", "zon")),
    ("lyn", ("lyn", "lynn", "lin", "line")),
    ("elle", ("elle", "ella", "el", "ell")),
    ("iel", ("iel", "ael", "ial", "eal")),
    ("er", ("er", "or", "ar")),
    ("an", ("an", "en", "in", "on", "yn")),
]


def soundex(name: str) -> str:
    """Classic American Soundex code (4 chars)."""
    clean = re.sub(r"[^A-Za-z]", "", name or "").upper()
    if not clean:
        return "0000"
    first = clean[0]
    digits: List[str] = []
    prev = SOUNDEX_MAP.get(first, "")
    for ch in clean[1:]:
        code = SOUNDEX_MAP.get(ch, "")
        if code and code != prev:
            digits.append(code)
        prev = code
    return (first + "".join(digits) + "000")[:4]


def phonetic_key(name: str) -> str:
    """Normalized phonetic skeleton (Metaphone-inspired) capturing English spelling variants."""
    s = re.sub(r"[^a-z]", "", (name or "").lower())
    if not s:
        return ""
    # Common English phonetic normalizations (Ashley/Ashleigh, Christine/Kristen, Micheal/Michael, etc.)
    replacements = [
        (r"^kn", "n"),
        (r"^wr", "r"),
        (r"^ph", "f"),
        (r"ph", "f"),
        (r"ck", "k"),
        (r"c(?=[eiy])", "s"),
        (r"c", "k"),
        (r"q", "k"),
        (r"x", "ks"),
        (r"eigh$", "i"),
        (r"igh", "i"),
        (r"sh", "X"),
        (r"ch", "X"),
        (r"th", "0"),
        (r"y$", "i"),
        (r"ee$", "i"),
        (r"ie$", "i"),
        (r"ey$", "i"),
        (r"ae", "e"),
        (r"ea", "e"),
        (r"y", "i"),
    ]
    for pat, rep in replacements:
        s = re.sub(pat, rep, s)
    # Collapse repeated letters
    s = re.sub(r"(.)\1+", r"\1", s)
    # Keep leading vowel if any, drop internal vowels for consonant skeleton
    if len(s) > 1:
        s = s[0] + re.sub(r"[aeiou]", "", s[1:])
    return s[:6].upper()


def suffix_family(name: str) -> str:
    low = re.sub(r"[^a-z]", "", (name or "").lower())
    for fam, variants in PHONETIC_SUFFIXES:
        for v in variants:
            if len(low) > len(v) + 1 and low.endswith(v):
                return fam
    return ""


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def sound_similarity(name_a: str, name_b: str) -> Tuple[float, str]:
    """Return (similarity_score_0_to_1, reason_label) between two names."""
    a = name_a.lower()
    b = name_b.lower()
    if a == b:
        return 1.0, "Identical"

    pk_a, pk_b = phonetic_key(a), phonetic_key(b)
    sx_a, sx_b = soundex(a), soundex(b)
    sf_a, sf_b = suffix_family(a), suffix_family(b)

    max_len = max(len(a), len(b), 1)
    edit_sim = 1.0 - (levenshtein(a, b) / float(max_len))
    pk_max = max(len(pk_a), len(pk_b), 1)
    pk_sim = 1.0 - (levenshtein(pk_a, pk_b) / float(pk_max))

    score = 0.0
    reason = ""

    if pk_a and pk_a == pk_b:
        score = max(score, 0.88 + 0.12 * edit_sim)
        reason = f"Sound-alike twins ({pk_a})"
    elif sx_a == sx_b and edit_sim >= 0.45:
        score = max(score, 0.72 + 0.22 * edit_sim)
        reason = f"Shared phonetic family ({sx_a})"
    elif pk_sim >= 0.67 and a[:2] == b[:2]:
        score = max(score, 0.68 + 0.24 * edit_sim)
        reason = f"Similar opening sound ({a[:2].upper()}-)"
    elif sf_a and sf_a == sf_b and (edit_sim >= 0.42 or a[0] == b[0]):
        score = max(score, 0.64 + 0.2 * edit_sim)
        reason = f"Shared -{sf_a} ending"
    elif edit_sim >= 0.68:
        score = max(score, edit_sim)
        reason = "Close spelling variant"

    return round(min(1.0, score), 3), reason
