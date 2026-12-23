"""Shared arguments for import scripts."""
import argparse
import _bootstrap
from app.config import settings
from app.ingestion import importers as im


def parser(doc, *args, licensed=True):
    p = argparse.ArgumentParser(description=doc)
    p.add_argument("--project", choices=["real", "demo"], default="real")
    if licensed:
        p.add_argument("--license", required=True, help="Licence or permission that allows this use")
    for a, kw in args:
        p.add_argument(a, **kw)
    return p


def run(fn):
    url = settings().database_url
    if not url:
        raise SystemExit("Set DATABASE_URL in .env, then run: python -m app.db.migrate (from backend/)")
    try:
        n = fn(url)
    except im.ImportError_ as e:
        raise SystemExit(f"Import rejected: {e}")
    print("done" if n is None else f"imported {n} records")
