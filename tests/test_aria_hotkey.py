"""Right Shift tap detection for ARIA's push-to-talk."""

from aria.aria_hotkey import TapDetector


def run(events):
    det, taps = TapDetector(), []
    for t, down, other in events:
        if det.feed(t, down, other):
            taps.append(t)
    return taps


def test_clean_tap():
    assert run([(0.0, True, False), (0.1, True, False), (0.15, False, False)]) == [0.15]


def test_long_hold_is_not_a_tap():
    assert run([(0.0, True, False), (0.9, False, False)]) == []


def test_typing_a_capital_is_not_a_tap():
    assert run([(0.0, True, False), (0.05, True, True), (0.1, False, False)]) == []


def test_shortcut_already_held_is_not_a_tap():
    assert run([(0.0, True, True), (0.1, False, False)]) == []


def test_double_tap_counts_once_within_cooldown():
    ev = [(0.0, True, False), (0.05, False, False), (0.1, True, False), (0.15, False, False),
          (1.0, True, False), (1.05, False, False)]
    assert run(ev) == [0.05, 1.05]


def test_idle_polls_do_nothing():
    assert run([(t / 10, False, False) for t in range(20)]) == []


def test_desktop_recognises_the_aria_page(monkeypatch):
    from aria import aria_desktop

    class R:
        text = "<html><head><title>ARIA</title></head></html>"

    monkeypatch.setattr(aria_desktop.httpx, "get", lambda *a, **k: R())
    assert aria_desktop._is_hud(5173)


def test_transcribe_keeps_to_hebrew_or_english():
    from types import SimpleNamespace

    from aria import aria_desktop

    calls = []

    class STT:
        def transcribe(self, audio, language=None, **kw):
            calls.append(language)
            if language is None:
                info = SimpleNamespace(language="nn", all_language_probs=[("nn", 0.4), ("he", 0.3), ("en", 0.1)])
                return [SimpleNamespace(text="noise")], info
            return [SimpleNamespace(text=f"in {language}")], SimpleNamespace(language=language)

    assert aria_desktop.transcribe(STT(), None, None) == "in he"
    assert calls == [None, "he"]
    calls.clear()
    assert aria_desktop.transcribe(STT(), None, "en") == "in en" and calls == ["en"]


def test_holding_the_key_alone_is_hold_to_talk():
    from aria.aria_hotkey import TapDetector

    d = TapDetector()
    d.feed(0.0, True, False)
    assert not d.holding(0.3)  # still could be a tap
    assert d.holding(0.9)  # held alone past a tap: talk while held
    d.feed(1.0, True, True)  # a letter while held: typing capitals
    assert not d.holding(1.1)
    assert d.feed(1.5, False, False) is False  # a long hold is never also a tap
