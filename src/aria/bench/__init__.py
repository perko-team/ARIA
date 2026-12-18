"""Benchmarking framework for Aria inference engines."""

from __future__ import annotations

from aria.bench._stubs import BaseBenchmark, BenchmarkResult, BenchmarkSuite
from aria.core.registry import BenchmarkRegistry


def ensure_registered() -> None:
    """Ensure all benchmark implementations are registered."""
    from aria.bench.energy import ensure_registered as _reg_energy
    from aria.bench.latency import ensure_registered as _reg_latency
    from aria.bench.throughput import ensure_registered as _reg_throughput

    _reg_latency()
    _reg_throughput()
    _reg_energy()


# Trigger registration on import
ensure_registered()

__all__ = [
    "BaseBenchmark",
    "BenchmarkRegistry",
    "BenchmarkResult",
    "BenchmarkSuite",
    "ensure_registered",
]
