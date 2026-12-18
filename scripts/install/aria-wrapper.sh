#!/usr/bin/env bash
# aria-wrapper.sh — symlinked to ~/.local/bin/aria.
# Activates the managed venv and execs the real aria CLI.

OPENJARVIS_HOME="${OPENJARVIS_HOME:-$HOME/.openjarvis}"
VENV="$OPENJARVIS_HOME/.venv"

if [[ ! -d "$VENV" ]]; then
    echo "aria: venv not found at $VENV" >&2
    echo "Re-run the installer: curl -fsSL https://codeWithNitish01.github.io/OpenAria/install.sh | bash" >&2
    exit 1
fi

exec "$VENV/bin/aria" "$@"
