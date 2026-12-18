"""External-framework subprocess backends (Hermes Agent, OpenClaw)."""

from aria.evals.backends.external.hermes_agent import HermesBackend
from aria.evals.backends.external.openclaw import OpenClawBackend

__all__ = ["HermesBackend", "OpenClawBackend"]
