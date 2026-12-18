"""Right Shift on its own = "ARIA, I'm talking to you".

A tap of the right Shift key (pressed and released alone, within about half a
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

log = logging.getLogger("ultron.desktop")

VK_RSHIFT = 0xA1
# Keys that turn the tap into a shortcut or typing: every key except the two Shifts
# and the generic Shift code (0x10), which is down whenever right Shift is.
_OTHER_KEYS = [vk for vk in range(0x01, 0xFF) if vk not in (0x10, 0xA0, VK_RSHIFT)]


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


def watch(on_tap: Callable[[], None], poll: float = 0.015) -> threading.Thread | None:
    """Start the background watcher (Windows). Returns None elsewhere."""
    if sys.platform != "win32":
        return None
    import ctypes

    state = ctypes.windll.user32.GetAsyncKeyState
    det = TapDetector()

    def loop() -> None:
        while True:
            try:
                rshift = bool(state(VK_RSHIFT) & 0x8000)
                other = rshift and any(state(vk) & 0x8000 for vk in _OTHER_KEYS)
                if det.feed(time.monotonic(), rshift, other):
                    log.info("Right Shift tap: talk to ARIA")
                    on_tap()
            except Exception:
                log.warning("Hotkey watcher error", exc_info=True)
                time.sleep(1)
            time.sleep(poll)

    t = threading.Thread(target=loop, daemon=True, name="aria-hotkey")
    t.start()
    return t
