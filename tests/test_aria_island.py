"""The desktop status island draws every state and grows when ARIA is busy."""

import pytest

aria_island = pytest.importorskip("aria.aria_island")  # needs Pillow (the aria-desktop extra)


def test_island_grows_and_draws_every_state():
    idle = aria_island.target_width("idle", "", 1.0)
    busy = aria_island.target_width("thinking", "Remind me to call Dana at six", 1.0)
    assert idle < busy <= aria_island.W_MAX
    for state in aria_island.LABEL:
        img = aria_island.render(state, aria_island.target_width(state, "hello", 1.0), "hello", 0.4, 7, 1.0)
        assert img.size == (aria_island.W_MAX, aria_island.H)
        assert img.getpixel((aria_island.W_MAX // 2, aria_island.H // 2)) != aria_island.KEY


def test_long_text_is_cut_and_hebrew_is_reversed_for_drawing():
    f = aria_island.font(13)
    assert aria_island.fit("x" * 400, f, 100).endswith("…")
    assert aria_island.visual("שלום") == ("שלום" if aria_island._bidi() else "םולש")
    assert aria_island.visual("hello") == "hello"
