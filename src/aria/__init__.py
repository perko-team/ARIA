"""Aria — modular AI assistant backend with composable intelligence primitives."""

from __future__ import annotations

from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as _pkg_version
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from aria.sdk import MemoryHandle, SystemBuilder, Aria, AriaSystem

import os as _os


def _legacy_env() -> None:
    """Older key files and shells use ULTRON_* names; read them as ARIA_*."""
    for k, v in list(_os.environ.items()):
        if k.startswith("ULTRON_"):
            _os.environ.setdefault("ARIA_" + k[7:], v)


_legacy_env()

try:
    __version__ = _pkg_version("openjarvis")
except PackageNotFoundError:  # pragma: no cover — uninstalled source tree
    __version__ = "0.0.0+unknown"

__all__ = ["Aria", "AriaSystem", "MemoryHandle", "SystemBuilder", "__version__"]

_SDK_EXPORTS = {"Aria", "AriaSystem", "MemoryHandle", "SystemBuilder"}


def __getattr__(name: str) -> Any:
    """Load SDK exports lazily so lightweight CLI diagnostics can start safely."""
    if name not in _SDK_EXPORTS:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")

    from aria import sdk

    value = getattr(sdk, name)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | _SDK_EXPORTS)
