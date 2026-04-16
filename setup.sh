#!/bin/bash
set -e

INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)"
PLIST_NAME="com.claude-timeline.sync"
PLIST_DEST="$HOME/Library/LaunchAgents/${PLIST_NAME}.plist"
STATE_DIR="$HOME/.claude-timeline"
LOG_DIR="$STATE_DIR/logs"

echo "claude-timeline setup"
echo "====================="
echo ""

# Check prerequisites
check_cmd() {
    if ! command -v "$1" &>/dev/null; then
        echo "Error: $1 is not installed or not in PATH."
        echo "  $2"
        exit 1
    fi
}

check_cmd bun "Install bun: https://bun.sh"
check_cmd claude "Install Claude Code: https://docs.anthropic.com/en/docs/claude-code"

# Install dependencies
echo "Installing dependencies..."
cd "$INSTALL_DIR"
bun install --silent

# Create state/log directories
mkdir -p "$LOG_DIR"

# Configure calendar
CONFIG_FILE="$STATE_DIR/config.json"
if [ -f "$CONFIG_FILE" ]; then
    echo ""
    echo "Existing config found at $CONFIG_FILE"
    cat "$CONFIG_FILE"
    echo ""
    read -p "Keep existing config? [Y/n] " keep_config
    if [[ "$keep_config" =~ ^[Nn] ]]; then
        rm "$CONFIG_FILE"
    fi
fi

if [ ! -f "$CONFIG_FILE" ]; then
    echo ""
    echo "Google Calendar setup"
    echo "---------------------"
    echo "You need a Google Calendar ID to post events to."
    echo "To find it: Google Calendar → Settings → (your calendar) → 'Integrate calendar' → Calendar ID"
    echo "Tip: Create a dedicated 'Claude' calendar to keep work logs separate."
    echo ""
    read -p "Calendar ID: " cal_id
    if [ -z "$cal_id" ]; then
        echo "Error: Calendar ID is required."
        exit 1
    fi

    # Detect timezone
    default_tz=$(readlink /etc/localtime 2>/dev/null | sed 's|.*/zoneinfo/||' || echo "America/Chicago")
    read -p "Timezone [$default_tz]: " tz
    tz="${tz:-$default_tz}"

    cat > "$CONFIG_FILE" <<EOF
{
  "calendarId": "$cal_id",
  "timeZone": "$tz",
  "calendarName": "Claude"
}
EOF
    echo "Config written to $CONFIG_FILE"
fi

# Generate and install launchd plist
echo ""
echo "Installing launchd job..."

sed \
    -e "s|__INSTALL_DIR__|$INSTALL_DIR|g" \
    -e "s|__HOME__|$HOME|g" \
    -e "s|__PATH__|$PATH|g" \
    "$INSTALL_DIR/com.claude-timeline.sync.plist" > "$PLIST_DEST"

# Unload if already loaded
launchctl bootout "gui/$(id -u)/$PLIST_NAME" 2>/dev/null || true

# Load the plist
launchctl bootstrap "gui/$(id -u)" "$PLIST_DEST"

echo "Installed to $PLIST_DEST"
echo "Scheduled to run daily at 2:17am (runs on wake if laptop was asleep)."

# Test the CLI
echo ""
echo "Testing CLI..."
BLOCK_COUNT=$(bun "$INSTALL_DIR/src/index.ts" 2>/dev/null | python3 -c "import json,sys; print(len(json.load(sys.stdin)))")
echo "Found $BLOCK_COUNT unprocessed time blocks."

echo ""
echo "Setup complete!"
echo ""
echo "IMPORTANT: Google Calendar MCP authentication"
echo "----------------------------------------------"
echo "The scheduled agent uses Claude Code's Google Calendar MCP server."
echo "You must authenticate it once by running Claude Code interactively:"
echo "  1. Run: claude"
echo "  2. Type: /mcp"
echo "  3. Select 'claude.ai Google Calendar' and complete the OAuth flow"
echo ""
echo "Useful commands:"
echo "  Manual run:    launchctl kickstart gui/$(id -u)/$PLIST_NAME"
echo "  View logs:     cat $LOG_DIR/sync.log"
echo "  View errors:   cat $LOG_DIR/sync.err"
echo "  Usage stats:   cat $STATE_DIR/usage.json"
echo "  Uninstall:     bash $INSTALL_DIR/uninstall.sh"
