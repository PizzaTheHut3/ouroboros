#!/bin/sh
# Ouroboros on a Mac or Linux: double-click (Mac) or run `sh start-ouroboros.command`.
# Serves the app folder at http://localhost:5174/ with Python 3 and opens it. Ctrl+C or close the window to stop.
cd "$(dirname "$0")/app" || exit 1
PORT=5174
URL="http://localhost:$PORT/"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is needed to run Ouroboros here (python3 not found)."
  exit 1
fi
( sleep 1
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
  else echo "Open $URL in Chrome or Edge."; fi ) &
echo "Ouroboros is running at $URL - keep this window open while you use it."
exec python3 -m http.server "$PORT" --bind 127.0.0.1
