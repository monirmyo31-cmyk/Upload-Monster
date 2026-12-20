#!/usr/bin/env bash
# Pull the latest code for the deployed branch and restart. Run as root on the server.
set -euo pipefail
APP_DIR=/opt/upload-monster
BRANCH="$(git -C "$APP_DIR" rev-parse --abbrev-ref HEAD)"
git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
git -C "$APP_DIR" checkout -q -B "$BRANCH" FETCH_HEAD
(cd "$APP_DIR/voicemail-assistant" && npm ci --omit=dev)
systemctl restart voicemail-assistant
systemctl --no-pager status voicemail-assistant | head -5
