#!/usr/bin/env bash
set -e

# Simple launcher for the YOLO tester UI
export FLASK_APP=app.py
export FLASK_RUN_HOST=0.0.0.0

# Find an open port starting from $PORT or 5000
BASE_PORT=${PORT:-5000}
AVAILABLE_PORT=$(BASE_PORT=$BASE_PORT python3 - <<'PY'
import socket, os
base = int(os.environ.get("BASE_PORT", "5000"))
port = base
while True:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("0.0.0.0", port))
            print(port)
            break
        except OSError:
            port += 1
PY
)
export FLASK_RUN_PORT=$AVAILABLE_PORT
echo "Starting Flask on port ${FLASK_RUN_PORT}..."

# Start server in background and wait until it's reachable before opening browser
python3 -m flask run &
FLASK_PID=$!

python3 - <<'PY'
import os, socket, time, sys
port = int(os.environ.get("FLASK_RUN_PORT", "5000"))
deadline = time.time() + 15
while time.time() < deadline:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            sys.exit(0)
    time.sleep(0.3)
print("Server did not become ready in time, continuing without auto-open.")
PY

# Try to open the browser automatically (after readiness check)
if command -v open >/dev/null 2>&1; then
  open "http://localhost:${FLASK_RUN_PORT}" || true
else
  python3 - <<PY || true
import webbrowser, os
webbrowser.open(f"http://localhost:{os.environ.get('FLASK_RUN_PORT','5000')}")
PY
fi

wait $FLASK_PID
