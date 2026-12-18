"""Skill source resolvers — Hermes, OpenClaw, generic GitHub."""

from aria.skills.sources.base import ResolvedSkill, SourceResolver
from aria.skills.sources.github import GitHubResolver
from aria.skills.sources.hermes import HERMES_REPO_URL, HermesResolver
from aria.skills.sources.openclaw import OPENCLAW_REPO_URL, OpenClawResolver

__all__ = [
    "GitHubResolver",
    "HERMES_REPO_URL",
    "HermesResolver",
    "OPENCLAW_REPO_URL",
    "OpenClawResolver",
    "ResolvedSkill",
    "SourceResolver",
]
