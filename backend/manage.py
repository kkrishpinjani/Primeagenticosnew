#!/usr/bin/env python
"""Django's command-line utility.

`runserver` binds settings.HOST:settings.PORT when no address is given, so the
port cannot drift away from the one the frontend and CORS config hard-code.
Pass an address to override for a single run, exactly as Django normally allows.
"""

import os
import sys


def main() -> None:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Activate the virtualenv first:\n"
            "    .venv\\Scripts\\activate"
        ) from exc

    argv = sys.argv
    if len(argv) > 1 and argv[1] == "runserver" and len(argv) == 2:
        from django.conf import settings

        argv = [*argv, f"{settings.HOST}:{settings.PORT}"]

    execute_from_command_line(argv)


if __name__ == "__main__":
    main()
