#!/bin/bash
# macOS: run locally in the extracted project. No deployment or hosted database changes.
set -eu
cd "$(dirname "$0")"
command -v node >/dev/null && command -v npm >/dev/null || { echo 'Install Node.js 22 first.'; exit 1; }
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]] || { echo 'Node.js 22 required.'; exit 1; }
command -v python3 >/dev/null || { echo 'Python 3.11+ required.'; exit 1; }
python3 -m venv .venv
.venv/bin/python -m pip install -r offline/requirements-tested.txt playwright
.venv/bin/python -m playwright install chromium webkit
.venv/bin/python audit/complete_verification.py --install --database "$@"
