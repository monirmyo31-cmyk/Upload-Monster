#!/bin/bash
# Double-click on a Mac to start Upload Monster.
cd "$(dirname "$0")/server" || exit 1
command -v node >/dev/null || { echo "Install Node.js LTS from https://nodejs.org, then run this again."; open https://nodejs.org; exit 1; }
[ -d node_modules ] || npm install --omit=dev
[ -f .env ] || { cp .env.example .env; open -e .env; echo "Paste your photo reading key into server/.env and restart to turn on photo reading."; }
(sleep 1; open http://localhost:8080) &
node server.mjs
