#!/usr/bin/env python3
"""PathFinder launcher.

    python run.py                 # start on http://127.0.0.1:5000 and open the browser
    python run.py --lan           # listen on 0.0.0.0 (reachable from your network)
    python run.py --seed          # (re)load the demo data before starting
    python run.py --clear         # delete ALL planning data (keeps admin password + settings)
    python run.py --reset-password
    python run.py --port 8080 --no-browser

The first run asks once for the admin password (or reads PATHFINDER_ADMIN_PASSWORD).
Data lives in data/pathfinder.db (override with PATHFINDER_DB_URL / PATHFINDER_DATA_DIR).
"""
from __future__ import annotations

import argparse
import getpass
import importlib
import os
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "backend"))

REQUIRED = ["fastapi", "uvicorn", "sqlalchemy", "pydantic", "bcrypt", "itsdangerous", "multipart", "openpyxl"]


def check_deps() -> None:
    missing = []
    for mod in REQUIRED:
        try:
            importlib.import_module(mod)
        except ImportError:
            missing.append(mod)
    if missing:
        print("Missing Python packages: " + ", ".join(missing))
        print("Install them with:\n\n    pip install -r requirements.txt\n")
        sys.exit(1)
    if sys.version_info < (3, 11):
        print(f"Warning: PathFinder targets Python 3.11+ (you have {sys.version.split()[0]}).")


def prompt_password(reason: str) -> str:
    env = os.environ.get("PATHFINDER_ADMIN_PASSWORD")
    if env:
        return env
    if not sys.stdin.isatty():
        print("No admin password set. Run interactively or set PATHFINDER_ADMIN_PASSWORD.")
        sys.exit(1)
    print(reason)
    while True:
        pw = getpass.getpass("Admin password: ")
        if len(pw) < 4:
            print("Use at least 4 characters.")
            continue
        if pw != getpass.getpass("Repeat password: "):
            print("Passwords do not match, try again.")
            continue
        return pw



def _lan_ip() -> str | None:
    """Best guess at this machine's address on the local network (no traffic is sent)."""
    import socket

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("10.255.255.255", 1))
            ip = sock.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None

def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Run PathFinder")
    ap.add_argument("--lan", action="store_true", help="bind 0.0.0.0 instead of 127.0.0.1")
    ap.add_argument("--port", type=int, default=5000)
    ap.add_argument("--seed", action="store_true", help="wipe planning data and load the demo data")
    ap.add_argument("--clear", action="store_true", help="delete all planning data (projects, people, calendars, leave, loans); keeps admin password and settings")
    ap.add_argument("--reset-password", action="store_true", help="set a new admin password and exit")
    ap.add_argument("--no-browser", action="store_true", help="do not open a browser window")
    args = ap.parse_args(argv)

    check_deps()
    from app import db as dbmod
    from app.auth import get_credential, set_admin_password

    dbmod.init_engine()
    dbmod.create_all()
    session = dbmod.get_session()
    try:
        if args.reset_password:
            set_admin_password(session, prompt_password("Set a new PathFinder admin password."))
            print("Admin password updated.")
            return
        if get_credential(session) is None:
            set_admin_password(session, prompt_password("Welcome to PathFinder! Choose an admin password."))
            print("Admin password saved.")
        if args.clear:
            answer = input("This deletes ALL projects, tasks, people, calendars, leave and loans. Type 'yes' to continue: ")
            if answer.strip().lower() != "yes":
                print("Cancelled; nothing was deleted.")
                return
            from app.seed import wipe

            wipe(session)
            session.commit()
            print("All planning data cleared. Admin password and settings kept.")
        if args.seed:
            from app.seed import seed_demo

            seed_demo(session, reset=True)
            print("Demo data loaded.")
        else:
            from app.seed import ensure_default_leave_types

            ensure_default_leave_types(session)
    finally:
        session.close()

    import uvicorn

    from app.main import FRONTEND_DIST, create_app

    host = "0.0.0.0" if args.lan else "127.0.0.1"
    url = f"http://127.0.0.1:{args.port}/"
    if not (FRONTEND_DIST / "index.html").exists():
        print("Note: frontend/dist not found — only the API is served (see /api/docs).")
        url += "api/docs"
    print(f"PathFinder running at {url}")
    if args.lan:
        ip = _lan_ip()
        print("")
        print("  Open on your phone / other devices (same Wi-Fi):")
        print(f"    http://{ip}:{args.port}/" if ip else f"    http://<this laptop's IP>:{args.port}/  (couldn't detect the IP; see README)")
        print("  Others get view-only access; admin needs the password.")
        print("  If it doesn't load, allow Python through your firewall when asked (Private networks).")
        print("")
    if not args.no_browser:
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    uvicorn.run(create_app(), host=host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
