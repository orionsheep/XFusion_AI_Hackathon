import re
import unicodedata


_PUNCT_RE = re.compile(r"[\s\W_]+", re.UNICODE)


def normalize_text(value: object) -> str:
    """Normalize mixed Chinese/English answer text for robust comparison."""
    if value is None:
        return ""
    text = str(value)
    text = unicodedata.normalize("NFKC", text)
    text = text.lower()
    return _PUNCT_RE.sub("", text)


def normalize_choice(value: object) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        raw = value
    else:
        raw = re.split(r"[,，、\s]+", str(value))
    choices = []
    for item in raw:
        item = str(item).strip().upper()
        if item:
            choices.append(item)
    return choices
