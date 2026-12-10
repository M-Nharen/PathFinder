import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

os.environ.setdefault("PATHFINDER_DB_URL", "sqlite://")

import pytest  # noqa: E402


@pytest.fixture()
def db():
    from app import db as dbmod

    dbmod.init_engine("sqlite://")
    dbmod.create_all()
    s = dbmod.get_session()
    try:
        yield s
    finally:
        s.close()
