"""Tests for speech configuration."""

from aria.core.config import SpeechConfig, AriaConfig


def test_speech_config_defaults():
    cfg = SpeechConfig()
    assert cfg.backend == "auto"
    assert cfg.model == "base"
    assert cfg.language == ""
    assert cfg.device == "auto"
    assert cfg.compute_type == "float16"


def test_aria_config_has_speech():
    cfg = AriaConfig()
    assert hasattr(cfg, "speech")
    assert isinstance(cfg.speech, SpeechConfig)
    assert cfg.speech.backend == "auto"


def test_aria_system_has_speech_backend():
    """AriaSystem has a speech_backend attribute."""
    from aria.system import AriaSystem

    assert "speech_backend" in AriaSystem.__dataclass_fields__
