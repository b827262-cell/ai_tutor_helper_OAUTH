#!/bin/bash
# Face Mosaic Tool - Batch Video Launcher
# Double-click to start (first time: run "chmod +x START_Mac.command" in Terminal)

cd "$(dirname "$0")"
PORT=8787

echo "================================================"
echo "  Face Mosaic Tool - Batch Video"
echo "================================================"
echo ""

if command -v python3 &>/dev/null; then
    PYTHON=python3
elif command -v python &>/dev/null; then
    PYTHON=python
else
    echo "[ERROR] Python not found!"
    echo "Install from: https://www.python.org/downloads/"
    read -p "Press Enter to exit..."
    exit 1
fi

echo "[OK] Starting local server on port $PORT..."
$PYTHON -m http.server $PORT --bind 127.0.0.1 &
SERVER_PID=$!
sleep 1

echo "[OK] Server running at http://localhost:$PORT"
echo "[OK] Opening Batch Video tool..."
open "http://localhost:$PORT/face-mosaic-batch-v2.html"

echo ""
echo "================================================"
echo "  Tool is open in your browser."
echo "  Press Enter to stop the server and exit."
echo "================================================"
read -p ""

kill $SERVER_PID 2>/dev/null
echo "Server stopped. Goodbye!"
