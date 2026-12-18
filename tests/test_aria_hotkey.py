"""Right Shift tap detection for ARIA's push-to-talk."""

from ultron.aria_hotkey import TapDetector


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
    from ultron import ultron_desktop

    class R:
        text = "<html><head><title>ARIA</title></head></html>"

    monkeypatch.setattr(ultron_desktop.httpx, "get", lambda *a, **k: R())
    assert ultron_desktop._is_hud(5173)
