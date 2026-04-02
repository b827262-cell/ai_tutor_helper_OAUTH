================================================
  Face Mosaic Tool v4 - Offline Version
  No internet required. No data uploaded.
================================================

HOW TO START
------------

Windows:
  Double-click "START_Windows.bat"
  (Requires Python installed with PATH enabled)
  Download Python: https://www.python.org/downloads/
  -> Check "Add Python to PATH" during install!

Mac:
  First time only - run in Terminal:
    chmod +x START_Mac.command
  Then double-click "START_Mac.command"

Manual (any OS):
  Open terminal in this folder, run:
    python -m http.server 8787
  Then open in Chrome/Edge:
    http://localhost:8787/face-mosaic-demo.html
    http://localhost:8787/face-mosaic-batch-v2.html

------------------------------------------------

WHY CAN'T I JUST DOUBLE-CLICK THE HTML?
  Browsers block .wasm files when opened via
  file:// protocol (security policy / CORS).
  A local HTTP server is required.

TOOLS
  face-mosaic-demo.html      -> Live camera version
  face-mosaic-batch-v2.html  -> Batch video version

REQUIREMENTS
  - Chrome or Edge (latest)
  - Python 3.x (for the launcher scripts)
  - No internet connection needed

================================================
