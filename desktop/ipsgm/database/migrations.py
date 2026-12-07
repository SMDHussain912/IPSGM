import logging
import sqlite3
from pathlib import Path

logger = logging.getLogger(__name__)
MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"


def run_migrations(connection: sqlite3.Connection, migrations_dir: Path | None = None) -> list[str]:
    directory = migrations_dir or MIGRATIONS_DIR
    connection.execute("""
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)
    applied = {row["version"] for row in connection.execute("SELECT version FROM schema_migrations")}
    newly_applied = []
    for migration in sorted(directory.glob("[0-9]*.sql")):
        version = migration.name
        if version in applied:
            continue
        sql = migration.read_text(encoding="utf-8")
        try:
            connection.executescript(
                "BEGIN IMMEDIATE;\n" + sql
                + "\nINSERT INTO schema_migrations(version) VALUES ('"
                + version.replace("'", "''") + "');\nCOMMIT;"
            )
        except Exception:
            if connection.in_transaction:
                connection.rollback()
            logger.exception("Migration failed: %s", version)
            raise
        newly_applied.append(version)
        logger.info("Applied migration %s", version)
    return newly_applied
