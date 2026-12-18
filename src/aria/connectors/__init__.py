"""Data source connectors for Deep Research."""

from aria.connectors._stubs import (
    Attachment,
    BaseConnector,
    Document,
    SyncStatus,
)
from aria.connectors.store import KnowledgeStore

__all__ = ["Attachment", "BaseConnector", "Document", "KnowledgeStore", "SyncStatus"]

# Auto-register built-in connectors
import aria.connectors.obsidian  # noqa: F401

try:
    import aria.connectors.gmail  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.gmail_imap  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.gdrive  # noqa: F401
except ImportError:
    pass  # httpx may not be installed

try:
    import aria.connectors.notion  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.granola  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.gcontacts  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.imessage  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.apple_notes  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.apple_music  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.apple_contacts  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.apple_calendar  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.slack_connector  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.outlook  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.imap  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.gcalendar  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.dropbox  # noqa: F401
except ImportError:
    pass  # httpx may not be installed

try:
    import aria.connectors.whatsapp  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.oura  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.apple_health  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.strava  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.spotify  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.google_tasks  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.weather  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.github_notifications  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.hackernews  # noqa: F401
except ImportError:
    pass

try:
    import aria.connectors.news_rss  # noqa: F401
except ImportError:
    pass
