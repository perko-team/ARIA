"""Right (or Left, in ARIA's settings) Shift on its own = "ARIA, I'm talking to you".

A tap of the chosen Shift key (pressed and released alone, within about half a
second) pops ARIA's orb up and starts listening, with no wake word. Holding it
to type capitals, or pressing it together with any other key, does nothing.

Windows only: polls GetAsyncKeyState every 15 ms. No keyboard hook is installed
and no keys are recorded; only the Shift and modifier states are read.
"""

from __future__ import annotations

import logging
import sys
import threading
import time
from typing import Callable

log = logging.getLogger("aria.desktop")

VK_RSHIFT = 0xA1
VK_LSHIFT = 0xA0
KEYS = {"right": VK_RSHIFT, "left": VK_LSHIFT, "rctrl": 0xA3, "ralt": 0xA5}
NAMES = {"right": "right Shift", "left": "left Shift", "rctrl": "right Ctrl", "ralt": "right Alt"}
# Codes that are down whenever the chosen key is (its generic code; AltGr also holds left Ctrl).
_SHADOWS = {0xA1: {0x10}, 0xA0: {0x10}, 0xA3: {0x11}, 0xA5: {0x12, 0x11, 0xA2}}
# Keys that turn the tap into a shortcut or typing: every key except the two Shifts
# and the generic Shift code (0x10), which is down whenever right Shift is.
# Only real keys count: mouse buttons, letters, digits, F-keys, Ctrl/Alt/Win, punctuation.
# (Vendor and IME codes some keyboards report as permanently "down" are left out.)
_OTHER_KEYS = [
    *range(0x01, 0x07),  # mouse buttons
    *range(0x08, 0x10), 0x11, 0x12, *range(0x13, 0x15), 0x1B,  # Backspace..Enter, Ctrl, Alt, Esc
    *range(0x20, 0x2F),  # Space, navigation
    *range(0x30, 0x3A), *range(0x41, 0x5B), 0x5B, 0x5C,  # digits, letters, Win keys
    *range(0x60, 0x88),  # numpad, F1-F24
    *range(0xA2, 0xA6),  # left/right Ctrl and Alt
    *range(0xBA, 0xC1), *range(0xDB, 0xE0), 0xE2,  # punctuation
]


class TapDetector:
    """Feed it the key state each poll; it answers True once per clean tap."""

    def __init__(self, max_hold: float = 0.6, cooldown: float = 0.35):
        self.max_hold = max_hold
        self.cooldown = cooldown
        self.down_at: float | None = None
        self.spoiled = False
        self.last_tap = -1e9

    def feed(self, now: float, rshift_down: bool, other_down: bool) -> bool:
        if rshift_down:
            if self.down_at is None:
                self.down_at = now
                self.spoiled = other_down  # Ctrl/Alt/a letter already held: a shortcut
            elif other_down:
                self.spoiled = True
            return False
        if self.down_at is None:
            return False
        held, self.down_at = now - self.down_at, None
        tap = (
            not self.spoiled
            and held <= self.max_hold
            and now - self.last_tap >= self.cooldown
        )
        if tap:
            self.last_tap = now
        return tap

    def holding(self, now: float) -> bool:
        """The key is still down, alone, past a tap's length: hold-to-talk."""
        return self.down_at is not None and not self.spoiled and now - self.down_at > self.max_hold


def watch(
    on_tap: Callable[[], None],
    key: Callable[[], str] = lambda: "right",
    poll: float = 0.02,
    on_hold: Callable[[bool | None], None] | None = None,
) -> threading.Thread | None:
    """Start the background watcher (Windows). Returns None elsewhere.
    `key()` names the Shift to watch ("right", "left" or "off"); it is read every poll,
    so a change in ARIA's settings applies at once. Holding the key alone calls
    on_hold(True) and, on release, on_hold(False): talk while it is held."""
    if sys.platform != "win32":
        return None
    import ctypes

    state = ctypes.windll.user32.GetAsyncKeyState
    state.restype = ctypes.c_short
    det = TapDetector()

    def loop() -> None:
        log.info("Hotkey ready: tap %s to talk to ARIA", NAMES.get(key(), key()))
        was_down = held_talk = False
        while True:
            try:
                vk = KEYS.get(key())
                if vk is None:  # hotkey off
                    time.sleep(0.25)
                    continue
                rshift = bool(state(vk) & 0x8000)
                skip = _SHADOWS.get(vk, set()) | {vk}
                held = [k for k in _OTHER_KEYS if k not in skip and state(k) & 0x8000] if rshift else []
                other = bool(held)
                if rshift and not was_down:
                    log.info("Key down%s", f" with key(s) {[hex(k) for k in held]}" if held else "")
                was_down = rshift
                now = time.monotonic()
                if on_hold and not held_talk and det.holding(now):
                    held_talk = True
                    log.info("Hotkey held: listening until it is released")
                    on_hold(True)
                if held_talk and (not rshift or other):
                    held_talk = False
                    on_hold(None if other else False)  # None: it became a shortcut, drop it
                if det.feed(now, rshift, other):
                    log.info("Hotkey tap: talk to ARIA")
                    on_tap()
            except Exception:
                log.warning("Hotkey watcher error", exc_info=True)
                time.sleep(1)
            time.sleep(poll)

    t = threading.Thread(target=loop, daemon=True, name="aria-hotkey")
    t.start()
    return t
