"""Structural protocols for substituting fakes in place of AriaSystem."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, List, Optional, Protocol

if TYPE_CHECKING:
    from aria.core.config import AriaConfig
    from aria.core.events import EventBus
    from aria.engine._stubs import InferenceEngine
    from aria.security.capabilities import CapabilityPolicy
    from aria.sessions.session import SessionStore
    from aria.tools._stubs import BaseTool
    from aria.tools.storage._stubs import MemoryBackend
    from aria.traces.collector import TraceCollector
    from aria.traces.store import TraceStore


class OrchestratorDeps(Protocol):
    """Minimum surface of AriaSystem that QueryOrchestrator depends on.

    Tests can satisfy this with a lightweight class — no need to construct
    the full AriaSystem dataclass or materialize every subsystem.
    """

    config: AriaConfig
    bus: EventBus
    engine: InferenceEngine
    engine_key: str
    model: str
    agent_name: str
    tools: List[BaseTool]
    memory_backend: Optional[MemoryBackend]
    capability_policy: Optional[CapabilityPolicy]
    rate_limiter: Optional[Any]
    session_store: Optional[SessionStore]
    trace_store: Optional[TraceStore]
    trace_collector: Optional[TraceCollector]  # written by _run_agent

    # Optional attribute (getattr with default) — declared for type clarity.
    _skill_few_shot_examples: Any
