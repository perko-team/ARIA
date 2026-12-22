"""The status file the island program (AriaIsland.exe) reads."""

from aria.aria_desktop import island_text


def _parse(text: str) -> dict[str, str]:
    return dict(line.split("=", 1) for line in text.splitlines())


def test_island_file_carries_state_words_and_visibility():
    f = _parse(island_text("thinking", "Remind me\nto call   Dana", 0.0, True))
    assert f == {"state": "thinking", "heard": "Remind me to call Dana", "level": "0.00", "show": "1", "quit": "0"}


def test_words_only_while_she_works_and_a_quit_signal():
    f = _parse(island_text("idle", "old question", 0.42, False, quit_=True))
    assert f["heard"] == "" and f["level"] == "0.42" and f["show"] == "0" and f["quit"] == "1"
    assert _parse(island_text("", "", 0, True))["state"] == "starting"
