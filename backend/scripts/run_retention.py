#!/usr/bin/env python3
"""Retention sweep entrypoint for a scheduler (cron, systemd timer, Render job).

Dry run (prints what would be purged, changes nothing):
    python backend/scripts/run_retention.py

Execute:
    python backend/scripts/run_retention.py --execute

Daily at 02:30 via cron:
    30 2 * * * cd /srv/bhoomiai && python backend/scripts/run_retention.py --execute >> /var/log/bhoomi-retention.log 2>&1

Exits non-zero if the sweep fails, so a scheduler surfaces the failure.
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from app.core.retention import run_retention_sweep  # noqa: E402
from app.db.database import Base, SessionLocal, engine  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description="Run the BhoomiAI data retention sweep.")
    ap.add_argument(
        "--execute",
        action="store_true",
        help="Actually purge. Without this flag the run is a dry run.",
    )
    ap.add_argument(
        "--days",
        type=int,
        default=None,
        help="Override the retention window for this run (default: BHOOMI_RETENTION_DAYS, or 90).",
    )
    args = ap.parse_args()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        result = run_retention_sweep(
            db,
            dry_run=not args.execute,
            days=args.days,
            triggered_by="cli" if args.execute else "cli-dry-run",
        )
    except Exception as exc:  # noqa: BLE001
        print(f"retention sweep failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()

    print(json.dumps(result, indent=2))
    if not args.execute:
        print("\nDry run. Re-run with --execute to purge.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
