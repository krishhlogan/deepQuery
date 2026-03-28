"""
SQLite-backed research history.

Stores completed research reports so users can browse past results.
The DB file lives at ./data/deepquery.db (created automatically).
"""

import json
import uuid
import time
import aiosqlite
import structlog
from pathlib import Path

logger = structlog.get_logger()

DB_DIR = Path("data")
DB_PATH = DB_DIR / "deepquery.db"

_CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS research_history (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    report TEXT NOT NULL,
    sources TEXT NOT NULL DEFAULT '[]',
    sub_queries TEXT NOT NULL DEFAULT '[]',
    phase_outputs TEXT NOT NULL DEFAULT '{}',
    provider TEXT DEFAULT '',
    search_provider TEXT DEFAULT '',
    depth INTEGER DEFAULT 3,
    duration_ms INTEGER DEFAULT 0,
    created_at REAL NOT NULL
);
"""


async def _get_db() -> aiosqlite.Connection:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    db = await aiosqlite.connect(str(DB_PATH))
    db.row_factory = aiosqlite.Row
    await db.execute(_CREATE_TABLE)
    await db.commit()
    return db


async def save_research(
    query: str,
    report: str,
    sources: list[dict],
    sub_queries: list[str],
    phase_outputs: dict[str, str],
    provider: str = "",
    search_provider: str = "",
    depth: int = 3,
    duration_ms: int = 0,
) -> str:
    """Save a completed research report. Returns the new record ID."""
    record_id = uuid.uuid4().hex[:12]
    db = await _get_db()
    try:
        await db.execute(
            """INSERT INTO research_history
               (id, query, report, sources, sub_queries, phase_outputs,
                provider, search_provider, depth, duration_ms, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                record_id,
                query,
                report,
                json.dumps(sources),
                json.dumps(sub_queries),
                json.dumps(phase_outputs),
                provider,
                search_provider,
                depth,
                duration_ms,
                time.time(),
            ),
        )
        await db.commit()
        logger.info("db.saved", id=record_id, query=query[:60])
    finally:
        await db.close()
    return record_id


async def list_research(limit: int = 50, offset: int = 0) -> list[dict]:
    """Return recent research records (newest first), without full report text."""
    db = await _get_db()
    try:
        cursor = await db.execute(
            """SELECT id, query, provider, search_provider, depth, duration_ms, created_at,
                      LENGTH(report) as report_length
               FROM research_history
               ORDER BY created_at DESC
               LIMIT ? OFFSET ?""",
            (limit, offset),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        await db.close()


async def get_research(record_id: str) -> dict | None:
    """Get a single research record by ID, including full report."""
    db = await _get_db()
    try:
        cursor = await db.execute("SELECT * FROM research_history WHERE id = ?", (record_id,))
        row = await cursor.fetchone()
        if not row:
            return None
        result = dict(row)
        result["sources"] = json.loads(result["sources"])
        result["sub_queries"] = json.loads(result["sub_queries"])
        result["phase_outputs"] = json.loads(result["phase_outputs"])
        return result
    finally:
        await db.close()


async def delete_research(record_id: str) -> bool:
    """Delete a research record. Returns True if it existed."""
    db = await _get_db()
    try:
        cursor = await db.execute("DELETE FROM research_history WHERE id = ?", (record_id,))
        await db.commit()
        return cursor.rowcount > 0
    finally:
        await db.close()
