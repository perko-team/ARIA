"""Operators — persistent, scheduled autonomous agents."""

from aria.operators.loader import load_operator
from aria.operators.manager import OperatorManager
from aria.operators.types import OperatorManifest

__all__ = ["OperatorManifest", "OperatorManager", "load_operator"]
