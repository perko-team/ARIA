"""MCP (Model Context Protocol) layer for Aria."""

from aria.mcp.client import MCPClient
from aria.mcp.protocol import MCPError, MCPNotification, MCPRequest, MCPResponse
from aria.mcp.server import MCPServer
from aria.mcp.transport import (
    InProcessTransport,
    MCPTransport,
    SSETransport,
    StdioTransport,
    StreamableHTTPTransport,
)

__all__ = [
    "MCPClient",
    "MCPError",
    "MCPNotification",
    "MCPRequest",
    "MCPResponse",
    "MCPServer",
    "MCPTransport",
    "InProcessTransport",
    "SSETransport",
    "StdioTransport",
    "StreamableHTTPTransport",
]
