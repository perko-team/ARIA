"""ARIA's desktop status island: a black pill at the top centre of the screen, like a
phone's Dynamic Island. Small while ARIA rests; it widens to show what she is doing
(listening, thinking, speaking), what she heard, and a live voice meter.

Pure drawing (Pillow), so it can be checked anywhere; the window lives in aria_desktop.
"""

from __future__ import annotations

import math
import re
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont

H = 38  # pill height at 100% display scale
W_MAX = 460  # widest the pill gets
PAD = 16
KEY = (1, 2, 3)  # see-through colour of the window behind the pill

LABEL = {
    "starting": "Starting",
    "idle": "ARIA",
    "paused": "Mic off",
    "error": "Mic problem",
    "hearing": "Listening",
    "follow": "Listening",
    "thinking": "Thinking",
    "speaking": "Speaking",
}
DOT = {
    "starting": (92, 95, 102),
    "idle": (92, 95, 102),
    "paused": (92, 95, 102),
    "error": (229, 86, 111),
    "hearing": (229, 72, 77),
    "follow": (229, 72, 77),
    "speaking": (76, 179, 240),
}
ACCENT = (76, 179, 240)
WORDS = ("thinking", "speaking")  # states that show what she heard
METER = ("hearing", "follow", "speaking")
_HEBREW = re.compile(r"[\u0590-\u05ff]")


@lru_cache(maxsize=8)
def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    names = (
        ("segoeuisb.ttf", "seguisb.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf")
        if bold
        else ("segoeui.ttf", "arial.ttf", "DejaVuSans.ttf")
    )
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


@lru_cache(maxsize=1)
def _bidi() -> bool:
    from PIL import features

    return bool(features.check("raqm"))  # raqm lays out right-to-left text itself


def visual(text: str) -> str:
    """Pillow without libraqm draws Hebrew left to right; then reverse Hebrew for display."""
    return text[::-1] if _HEBREW.search(text) and not _bidi() else text


def fit(text: str, f: ImageFont.FreeTypeFont, width: float) -> str:
    """Cut text to a width, with an ellipsis."""
    if f.getlength(text) <= width:
        return text
    while text and f.getlength(text + "…") > width:
        text = text[:-1]
    return text.rstrip() + "…" if text else ""


def target_width(state: str, heard: str, k: float = 1.0) -> int:
    """How wide the pill wants to be for this state."""
    f = font(round(13 * k), bold=True)
    w = PAD * k * 2 + 16 * k + f.getlength(LABEL.get(state, "ARIA"))
    if state in METER:
        w += 34 * k
    if heard and state in WORDS:
        w += 12 * k + min(font(round(13 * k)).getlength(heard), 260 * k)
    return round(min(w, W_MAX * k))


def render(state: str, width: int, heard: str, level: float, tick: int, k: float = 1.0) -> Image.Image:
    """One frame: the window's full width (W_MAX), the pill centred in it at `width`."""
    W, h = round(W_MAX * k), round(H * k)
    img = Image.new("RGB", (W, h), KEY)
    d = ImageDraw.Draw(img)
    x0 = (W - width) // 2
    d.rounded_rectangle((x0, 0, x0 + width - 1, h - 1), radius=h // 2, fill=(0, 0, 0), outline=(38, 40, 44))
    x, cy = x0 + PAD * k, h / 2
    bold, regular = font(round(13 * k), bold=True), font(round(13 * k))
    right = x0 + width - PAD * k

    # the lead: a dot, or three bouncing dots while she thinks
    if state == "thinking":
        for i in range(3):
            dy = 2.5 * k * math.sin(tick / 3 - i * 0.9)
            r = 2 * k
            cx = x + i * 5.5 * k + r
            d.ellipse((cx - r, cy - r + dy, cx + r, cy + r + dy), fill=ACCENT)
        x += 18 * k
    else:
        r = 4 * k
        d.ellipse((x, cy - r, x + 2 * r, cy + r), fill=DOT.get(state, DOT["idle"]))
        x += 2 * r + 8 * k

    label = LABEL.get(state, "ARIA")
    if state == "thinking":  # a light that sweeps across the word
        base = Image.new("L", img.size, 0)
        ImageDraw.Draw(base).text((x, cy), label, font=bold, anchor="lm", fill=255)
        span = bold.getlength(label)
        sweep = x - 20 * k + (tick * 4 * k) % (span + 40 * k)
        shade = Image.new("RGB", img.size, (138, 141, 147))
        lit = ImageDraw.Draw(shade)
        for dx in range(round(-16 * k), round(16 * k)):
            a = 1 - abs(dx) / (16 * k)
            c = tuple(round(138 + (255 - 138) * a) for _ in range(3))
            lit.line((sweep + dx, 0, sweep + dx, h), fill=c)
        img.paste(shade, (0, 0), base)
    else:
        d.text((x, cy), label, font=bold, anchor="lm", fill=(255, 255, 255))
    x += bold.getlength(label) + 12 * k

    if state in METER:  # five bars that follow the voice
        right -= 26 * k
        shape = (0.55, 0.85, 1, 0.8, 0.6)
        for i, s in enumerate(shape):
            wob = 0.65 + 0.35 * math.sin(tick / 2.2 + i * 1.7)
            bh = max(0.18, min(1.0, level * 1.6) * s * wob) * 16 * k
            bx = right + 6 * k + i * 5 * k
            d.rounded_rectangle((bx, cy - bh / 2, bx + 3 * k, cy + bh / 2), radius=1.5 * k, fill=ACCENT)
        right -= 6 * k

    if heard and state in WORDS and right - x > 30 * k:
        text = fit(heard, regular, right - x)
        d.text((x, cy), visual(text), font=regular, anchor="lm", fill=(180, 180, 180))
    return img
