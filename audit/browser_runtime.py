"""Select an available approved Chromium. Never modify browser policies."""
import os
from pathlib import Path
import sys


def chromium_executable():
    explicit = os.environ.get('LIFECARE_CHROMIUM')
    if explicit:
        if not Path(explicit).is_file():
            raise FileNotFoundError('LIFECARE_CHROMIUM does not point to a browser executable')
        return explicit
    # Preserve the system Chromium on Linux when it is installed. On macOS and
    # Windows let Playwright select its installed, version-matched browser.
    if sys.platform.startswith('linux') and Path('/usr/bin/chromium').is_file():
        return '/usr/bin/chromium'
    return None
