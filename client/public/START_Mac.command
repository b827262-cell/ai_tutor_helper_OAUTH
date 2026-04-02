#!/bin/bash
# Face Mosaic Tool - Mac Launcher
# Double-click to start (first time: run "chmod +x START_Mac.command" in Terminal)

cd "$(dirname "$0")"
PORT=8787

echo "================================================"
echo "  Face Mosaic Tool - Offline Version"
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
echo ""
echo "Choose a tool:"
echo "  1. Live Camera  (face-mosaic-demo.html)"
echo "  2. Batch Video  (face-mosaic-batch-v2.html)"
echo ""
read -p "Enter 1 or 2 (default: 1): " choice

if [ "$choice" = "2" ]; then
    PAGE="face-mosaic-batch-v2.html"
else
    PAGE="face-mosaic-demo.html"
fi

open "http://localhost:$PORT/$PAGE"

echo ""
echo "================================================"
echo "  Tool is open in your browser."
echo "  Press Enter to stop the server and exit."
echo "================================================"
read -p ""

kill $SERVER_PID 2>/dev/null
echo "Server stopped. Goodbye!"
