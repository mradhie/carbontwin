"""python -m app.db.migrate"""
from pathlib import Path
import psycopg
from ..config import settings

DIR = Path(__file__).resolve().parents[2] / "migrations"


def migrate(url):
    with psycopg.connect(url) as c:
        c.execute("SELECT pg_advisory_xact_lock(727001)")
        c.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())")
        done = {r[0] for r in c.execute("SELECT name FROM schema_migrations")}
        new = [f for f in sorted(DIR.glob("*.sql")) if f.name not in done]
        for f in new:
            c.execute(f.read_text())
            c.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (f.name,))
    return [f.name for f in new]


if __name__ == "__main__":
    print("applied:", migrate(settings().database_url) or "nothing new")
