#!/bin/bash
set -e

PLIST_NAME="com.claude-timeline.sync"
PLIST_DEST="$HOME/Library/LaunchAgents/${PLIST_NAME}.plist"
STATE_DIR="$HOME/.claude-timeline"

echo "claude-timeline uninstall"
echo "========================="
echo ""

# Unload launchd job
if [ -f "$PLIST_DEST" ]; then
    echo "Unloading launchd job..."
    launchctl bootout "gui/$(id -u)/$PLIST_NAME" 2>/dev/null || true
    rm "$PLIST_DEST"
    echo "Removed $PLIST_DEST"
else
    echo "No launchd job found."
fi

# Optionally remove state
if [ -d "$STATE_DIR" ]; then
    echo ""
    read -p "Remove state and config at $STATE_DIR? [y/N] " remove_state
    if [[ "$remove_state" =~ ^[Yy] ]]; then
        rm -rf "$STATE_DIR"
        echo "Removed $STATE_DIR"
    else
        echo "Kept $STATE_DIR"
    fi
fi

echo ""
echo "Uninstall complete. The claude-timeline source code was not removed."
