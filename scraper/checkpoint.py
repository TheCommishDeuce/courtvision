"""SQLite-backed scrape state: resume + incremental logic.

Schema:
    CREATE TABLE scrape_state (
        url_name     TEXT PRIMARY KEY,
        tour         TEXT NOT NULL,          -- 'M' or 'F'
        status       TEXT NOT NULL,          -- 'done' | '404' | 'timeout' | 'error'
        scraped_at   TEXT,
        last_match_date TEXT,
        match_count  INTEGER,
        etag         TEXT                    -- WTA jsmatches ETag, for conditional GETs
    )

    -- --mode events (scraper/events.py)
    CREATE TABLE events (
        tourney_id   TEXT NOT NULL,          -- '2026-0784', '2026-M-ITF-ESP-2026-044'
        tour         TEXT NOT NULL,          -- both tours use one id at joint events
        status       TEXT NOT NULL,          -- 'pending' | 'done' | 'unavailable'
        year         INTEGER,
        name         TEXT,
        start_date   TEXT,                   -- tourney start date, as in matchmx
        surface      TEXT,
        first_seen   TEXT NOT NULL,
        last_polled  TEXT,
        PRIMARY KEY (tour, tourney_id)
    )
    CREATE TABLE event_matches (             -- matches of the events read
        tour, tourney_id, round, winner_url, winner_name, loser_url, loser_name,
        need INTEGER,                        -- why a player page is still wanted (event_rows.NEED_*)
        covered INTEGER, attempts INTEGER,
        PRIMARY KEY (tour, tourney_id, round, winner_url, loser_url)
    )
"""
import sqlite3
import logging
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from scraper.config import (
    EVENT_COVER_WEEKS,
    EVENT_PENDING_DAYS, EVENT_MAX_ATTEMPTS,
)

logger = logging.getLogger(__name__)


class Checkpoint:
    def __init__(self, db_path: Path) -> None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._con = sqlite3.connect(str(db_path), check_same_thread=False)
        self._create_table()

    def _create_table(self) -> None:
        self._con.execute("""
            CREATE TABLE IF NOT EXISTS scrape_state (
                url_name        TEXT PRIMARY KEY,
                tour            TEXT NOT NULL,
                status          TEXT NOT NULL,
                scraped_at      TEXT,
                last_match_date TEXT,
                match_count     INTEGER,
                etag            TEXT
            )
        """)
        columns = {r[1] for r in self._con.execute("PRAGMA table_info(scrape_state)")}
        if 'etag' not in columns:
            self._con.execute("ALTER TABLE scrape_state ADD COLUMN etag TEXT")
        self._con.execute("""
            CREATE TABLE IF NOT EXISTS events (
                tourney_id  TEXT NOT NULL,
                tour        TEXT NOT NULL,
                status      TEXT NOT NULL,
                year        INTEGER,
                name        TEXT,
                start_date  TEXT,
                surface     TEXT,
                first_seen  TEXT NOT NULL,
                last_polled TEXT,
                PRIMARY KEY (tour, tourney_id)
            )
        """)
        self._con.execute("""
            CREATE TABLE IF NOT EXISTS event_matches (
                tour        TEXT NOT NULL,
                tourney_id  TEXT NOT NULL,
                round       TEXT NOT NULL,
                winner_url  TEXT NOT NULL,
                winner_name TEXT,
                loser_url   TEXT NOT NULL,
                loser_name  TEXT,
                need        INTEGER NOT NULL DEFAULT 4,
                covered     INTEGER NOT NULL DEFAULT 0,
                attempts    INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (tour, tourney_id, round, winner_url, loser_url)
            )
        """)
        self._con.commit()

    def is_done(self, url_name: str) -> bool:
        row = self._con.execute(
            "SELECT status FROM scrape_state WHERE url_name = ?", (url_name,)
        ).fetchone()
        return row is not None and row[0] == 'done'

    def mark_success(
        self,
        url_name: str,
        tour: str,
        last_match_date: Optional[str] = None,
        match_count: int = 0,
        etag: Optional[str] = None,
    ) -> None:
        now = datetime.now(timezone.utc).isoformat()
        self._con.execute(
            """
            INSERT OR REPLACE INTO scrape_state
                (url_name, tour, status, scraped_at, last_match_date, match_count, etag)
            VALUES (?, ?, 'done', ?, ?, ?, ?)
            """,
            (url_name, tour, now, last_match_date, match_count, etag),
        )
        self._con.commit()

    def get_etag(self, url_name: str) -> Optional[str]:
        row = self._con.execute(
            "SELECT etag FROM scrape_state WHERE url_name = ? AND status = 'done'", (url_name,)
        ).fetchone()
        return row[0] if row else None

    def mark_unchanged(self, url_name: str) -> int:
        """Record a 304: the player is current as of now. Returns the stored match count."""
        now = datetime.now(timezone.utc).isoformat()
        self._con.execute(
            "UPDATE scrape_state SET scraped_at = ? WHERE url_name = ?", (now, url_name)
        )
        self._con.commit()
        row = self._con.execute(
            "SELECT match_count FROM scrape_state WHERE url_name = ?", (url_name,)
        ).fetchone()
        return (row[0] or 0) if row else 0

    def mark_error(self, url_name: str, tour: str, status: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        # If player was previously done, flag for retry so --mode retry-failed picks them up
        current = self._con.execute(
            "SELECT status FROM scrape_state WHERE url_name = ?", (url_name,)
        ).fetchone()
        if current and current[0] == 'done':
            status = f'retry_{status}'
            logger.warning(f'{url_name!r} was previously done but failed ({status}) — flagged for retry')
        self._con.execute(
            """
            INSERT OR REPLACE INTO scrape_state
                (url_name, tour, status, scraped_at, last_match_date, match_count)
            VALUES (?, ?, ?, ?, NULL, 0)
            """,
            (url_name, tour, status, now),
        )
        self._con.commit()

    def delete_entry(self, url_name: str) -> None:
        self._con.execute("DELETE FROM scrape_state WHERE url_name = ?", (url_name,))
        self._con.commit()

    def get_failed(self) -> list[tuple[str, str]]:
        """Return (url_name, tour) for all non-done entries."""
        rows = self._con.execute(
            "SELECT url_name, tour FROM scrape_state WHERE status != 'done'"
        ).fetchall()
        return [(r[0], r[1]) for r in rows]

    def get_done_set(self) -> set[str]:
        rows = self._con.execute(
            "SELECT url_name FROM scrape_state WHERE status = 'done'"
        ).fetchall()
        return {r[0] for r in rows}

    def get_known_set(self) -> set[str]:
        rows = self._con.execute("SELECT url_name FROM scrape_state").fetchall()
        return {r[0] for r in rows}

    def summary(self) -> dict:
        row = self._con.execute("""
            SELECT
                SUM(CASE WHEN status='done'    THEN 1 ELSE 0 END),
                SUM(CASE WHEN status='404'     THEN 1 ELSE 0 END),
                SUM(CASE WHEN status='timeout' THEN 1 ELSE 0 END),
                SUM(CASE WHEN status='error'   THEN 1 ELSE 0 END)
            FROM scrape_state
        """).fetchone()
        return {'done': row[0] or 0, '404': row[1] or 0,
                'timeout': row[2] or 0, 'error': row[3] or 0}

    # ------------------------------------------------------------------
    # Events (--mode events)
    # ------------------------------------------------------------------

    def register_event(self, tourney_id: str, tour: str, start_date: Optional[str] = None,
                       surface: Optional[str] = None) -> bool:
        """Add an event as pending if unknown; fill in a missing date or surface. True if new."""
        now = datetime.now(timezone.utc).isoformat()
        cur = self._con.execute(
            """
            INSERT OR IGNORE INTO events (tourney_id, tour, status, start_date, surface, first_seen)
            VALUES (?, ?, 'pending', ?, ?, ?)
            """,
            (tourney_id, tour, start_date, surface, now),
        )
        if cur.rowcount == 0 and (start_date or surface):
            self._con.execute(
                """
                UPDATE events SET start_date = COALESCE(start_date, ?), surface = COALESCE(surface, ?)
                WHERE tour = ? AND tourney_id = ?
                """,
                (start_date, surface, tour, tourney_id),
            )
        self._con.commit()
        return cur.rowcount == 1

    def event_status(self, tourney_id: str, tour: str) -> Optional[str]:
        row = self._con.execute(
            "SELECT status FROM events WHERE tour = ? AND tourney_id = ?", (tour, tourney_id)
        ).fetchone()
        return row[0] if row else None

    def event_details(self, tourney_id: str, tour: str) -> tuple[Optional[str], Optional[str]]:
        """(start date, surface) of an event, from the season page or its own."""
        row = self._con.execute(
            "SELECT start_date, surface FROM events WHERE tour = ? AND tourney_id = ?", (tour, tourney_id)
        ).fetchone()
        return (row[0], row[1]) if row else (None, None)

    def set_needs(self, tourney_id: str, tour: str, event, needs: list[int]) -> None:
        """Record what each match of a read event still wants from a player page."""
        self._con.executemany(
            """
            UPDATE event_matches SET need = ?
            WHERE tour = ? AND tourney_id = ? AND round = ? AND winner_url = ? AND loser_url = ?
            """,
            [(need, tour, tourney_id, m.round, m.winner.url_name, m.loser.url_name)
             for m, need in zip(event.matches, needs)],
        )
        self._con.commit()

    def events_due(self) -> list[tuple[str, str]]:
        """(tourney_id, tour) of every event still to be read, oldest first."""
        return self._con.execute(
            "SELECT tourney_id, tour FROM events WHERE status = 'pending' ORDER BY start_date, tour, tourney_id"
        ).fetchall()

    def mark_event_unavailable(self, tourney_id: str, tour: str, today: date) -> None:
        """Not out yet: stays pending until EVENT_PENDING_DAYS after it was first seen."""
        now = datetime.now(timezone.utc).isoformat()
        give_up_before = (today - timedelta(days=EVENT_PENDING_DAYS)).isoformat()
        self._con.execute(
            """
            UPDATE events SET last_polled = ?,
                status = CASE WHEN status = 'pending' AND first_seen < ? THEN 'unavailable' ELSE status END
            WHERE tour = ? AND tourney_id = ?
            """,
            (now, give_up_before, tour, tourney_id),
        )
        self._con.commit()

    def record_event(self, tourney_id: str, tour: str, event) -> int:
        """Store a read event and its matches (a scraper.events.Event). Returns new matches."""
        now = datetime.now(timezone.utc).isoformat()
        self._con.execute(
            """
            INSERT INTO events (tourney_id, tour, status, year, name, start_date, surface, first_seen, last_polled)
            VALUES (?, ?, 'done', ?, ?, ?, ?, ?, ?)
            ON CONFLICT (tour, tourney_id) DO UPDATE SET
                status = 'done', year = excluded.year, name = excluded.name,
                start_date = COALESCE(events.start_date, excluded.start_date),
                surface = COALESCE(events.surface, excluded.surface),
                last_polled = excluded.last_polled
            """,
            (tourney_id, tour, event.year, event.name, event.start_date, event.surface, now, now),
        )
        before = self._con.total_changes
        self._con.executemany(
            """
            INSERT OR IGNORE INTO event_matches
                (tour, tourney_id, round, winner_url, winner_name, loser_url, loser_name)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (tour, tourney_id, m.round, m.winner.url_name, m.winner.name, m.loser.url_name, m.loser.name)
                for m in event.matches
            ],
        )
        added = self._con.total_changes - before
        self._con.commit()
        return added

    def uncovered_matches(self, today: date) -> list[dict]:
        """Matches of recent read events that want a player page and are on none scraped yet."""
        since = (today - timedelta(weeks=EVENT_COVER_WEEKS)).isoformat()
        rows = self._con.execute(
            """
            SELECT m.tourney_id, m.tour, e.start_date, m.need, m.round,
                   m.winner_url, m.winner_name, m.loser_url, m.loser_name
            FROM event_matches m JOIN events e USING (tour, tourney_id)
            WHERE e.status = 'done' AND e.start_date >= ?
              AND m.need > 0 AND m.covered = 0 AND m.attempts < ?
            ORDER BY m.need DESC, e.start_date DESC, m.tourney_id
            """,
            (since, EVENT_MAX_ATTEMPTS),
        ).fetchall()
        cols = ['tourney_id', 'tour', 'start_date', 'need', 'round',
                'winner_url', 'winner_name', 'loser_url', 'loser_name']
        return [dict(zip(cols, r)) for r in rows]

    def settle_matches(self, today: date, found_keys: set[str], attempted: set[str]) -> tuple[int, int]:
        """
        After a scrape: mark matches found in the written parquets as covered,
        and count a miss against matches whose player pages were fetched but
        did not contain them. Returns (covered, missed).
        """
        from scraper.events import match_key

        covered, missed = [], []
        for m in self.uncovered_matches(today):
            key = match_key(m['start_date'], m['round'], m['winner_name'], m['loser_name'])
            ident = (m['tour'], m['tourney_id'], m['round'], m['winner_url'], m['loser_url'])
            if key in found_keys:
                covered.append(ident)
            elif m['winner_url'] in attempted or m['loser_url'] in attempted:
                missed.append(ident)
        where = "WHERE tour = ? AND tourney_id = ? AND round = ? AND winner_url = ? AND loser_url = ?"
        self._con.executemany(f"UPDATE event_matches SET covered = 1 {where}", covered)
        self._con.executemany(f"UPDATE event_matches SET attempts = attempts + 1 {where}", missed)
        self._con.commit()
        return len(covered), len(missed)

    def close(self) -> None:
        self._con.close()
