"""Which players to scrape? Full vs incremental target lists."""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional

import pandas as pd

from scraper.event_rows import NEED_COUNTS, NEED_ROW
from scraper.config import (
    ATP_PLAYERS_CSV, WTA_PLAYERS_CSV,
    ATP_TOP100_CSV, WTA_TOP100_CSV,
    INCREMENTAL_DAYS_STALE,
    TA_RANKINGS_BASE, USER_AGENT, PROXY_URL,
    MASTER_PARQUET, PARQUET_EVENTS,
)

logger = logging.getLogger(__name__)


@dataclass
class ScrapeTask:
    url_name: str
    player_name: str
    tour: str               # 'M' for ATP, 'F' for WTA


def _load_players(csv_path, tour: str) -> list[ScrapeTask]:
    from scraper.parser import normalize_name_for_url
    df = pd.read_csv(csv_path)
    # Vectorized string processing — avoids iterrows on potentially large player lists
    df['url_name'] = (
        df['url_name'].fillna('').astype(str).str.strip().apply(normalize_name_for_url)
    )
    df['name'] = df['name'].fillna('').astype(str).str.strip()
    df = df[df['url_name'].str.len() > 0]
    df = df[df['url_name'] != 'nan']
    return [
        ScrapeTask(url_name=row.url_name, player_name=row.name, tour=tour)
        for row in df.itertuples(index=False)
    ]


def get_full_player_list() -> list[ScrapeTask]:
    """Return top-100 players from both tours in data/reference/."""
    atp = _load_players(ATP_TOP100_CSV, tour='M') if ATP_TOP100_CSV.exists() else []
    wta = _load_players(WTA_TOP100_CSV, tour='F') if WTA_TOP100_CSV.exists() else []
    tasks = atp + wta
    logger.info(f'Full list (top-100): {len(atp)} ATP + {len(wta)} WTA = {len(tasks)} total')
    return tasks


def fetch_live_ranked_players() -> list[ScrapeTask]:
    """
    Fetch the current ATP and WTA rankings pages from Tennis Abstract
    and return a ScrapeTask for each ranked player.
    Falls back to an empty list if the fetch fails.
    """
    import random
    import time
    try:
        import requests
        from bs4 import BeautifulSoup
    except ImportError:
        logger.error('requests and beautifulsoup4 are required: pip install requests beautifulsoup4')
        return []

    from scraper.parser import normalize_name_for_url

    tasks: list[ScrapeTask] = []

    for tour_key, tour_code in [('atp', 'M'), ('wta', 'F')]:
        url = f'{TA_RANKINGS_BASE}/{tour_key}Rankings.html'
        logger.info(f'Fetching live {tour_key.upper()} rankings from {url}')
        try:
            time.sleep(random.uniform(1.0, 2.5))
            proxies = {'http': PROXY_URL, 'https': PROXY_URL} if PROXY_URL else None
            resp = requests.get(url, headers={'User-Agent': USER_AGENT}, timeout=30, proxies=proxies)
            resp.raise_for_status()
        except Exception as exc:
            logger.error(f'Failed to fetch live {tour_key.upper()} rankings: {exc}')
            continue

        from bs4 import BeautifulSoup
        soup = BeautifulSoup(resp.text, 'html.parser')

        target = None
        for tbl in soup.find_all('table'):
            headers = [th.get_text(strip=True).lower() for th in tbl.find_all('th')]
            if any('rank' in h or 'rk' in h for h in headers) and \
               any('player' in h or 'name' in h for h in headers):
                target = tbl
                break

        if target is None:
            logger.warning(f'No rankings table found on {url}')
            continue

        for tr in target.find_all('tr')[1:]:
            tds = tr.find_all('td')
            if len(tds) < 2:
                continue
            rank_text = tds[0].get_text(strip=True)
            if not rank_text or not rank_text[0].isdigit():
                continue
            player_name = ''
            for td in tds[1:3]:
                a = td.find('a')
                if a:
                    player_name = a.get_text(strip=True)
                    break
                text = td.get_text(strip=True)
                if text and not text.isdigit():
                    player_name = text
                    break
            if not player_name:
                continue
            url_name = normalize_name_for_url(player_name)
            if url_name:
                tasks.append(ScrapeTask(url_name=url_name, player_name=player_name, tour=tour_code))

        logger.info(f'Found {sum(1 for t in tasks if t.tour == tour_code)} live {tour_key.upper()} players')

    return tasks


def get_incremental_targets(
    days_stale: int = INCREMENTAL_DAYS_STALE,
    checkpoint=None,
) -> list[ScrapeTask]:
    """
    Fetch the current live rankings from Tennis Abstract and return players
    who have not been scraped within days_stale days.
    """
    all_tasks = fetch_live_ranked_players()

    if not all_tasks:
        logger.warning('Live rankings fetch returned no players — incremental run aborted.')
        return []

    stale_cutoff = datetime.now(timezone.utc) - timedelta(days=days_stale)

    # Get last-scraped timestamps from checkpoint
    last_scraped: dict[str, datetime] = {}
    if checkpoint is not None:
        rows = checkpoint._con.execute(
            "SELECT url_name, scraped_at FROM scrape_state WHERE status='done'"
        ).fetchall()
        for url_name, ts_str in rows:
            if ts_str:
                try:
                    last_scraped[url_name] = datetime.fromisoformat(ts_str)
                except ValueError:
                    pass

    filtered = [
        task for task in all_tasks
        if not (last_scraped.get(task.url_name, datetime.min.replace(tzinfo=timezone.utc)) > stale_cutoff)
    ]

    logger.info(f'Incremental targets: {len(filtered)} / {len(all_tasks)} live players need re-scraping')
    return filtered


def get_single_player_task(name_or_url: str, tour: str) -> ScrapeTask:
    """Build a single task for --mode player CLI."""
    from scraper.parser import normalize_name_for_url
    url_name = normalize_name_for_url(name_or_url) if ' ' in name_or_url else name_or_url
    return ScrapeTask(url_name=url_name, player_name=name_or_url, tour=tour)


# ---------------------------------------------------------------------------
# --mode events: read event pages, then the player pages that complete them
# ---------------------------------------------------------------------------

def select_cover(matches: Iterable[dict], done: set[str], known: set[str],
                 limit: Optional[int] = None) -> list[ScrapeTask]:
    """
    Pick up to `limit` player pages, the most useful first, so that every
    match is on at least one of them.

    A match appears on both players' pages, so one side is enough. Matches are
    taken by need (scraper/event_rows.py), greedily within one: most uncovered
    matches first (on a single draw: its first-round winners, half the field),
    and players whose last scrape failed only where no one else can cover a
    match. Players the checkpoint has never seen are always picked, since their
    earlier career is missing, but after matches without usable statistics.
    """
    matches = list(matches)
    sides: dict[str, set[int]] = {}
    names: dict[str, tuple[str, str]] = {}
    for i, m in enumerate(matches):
        for url, name in ((m['winner_url'], m['winner_name']), (m['loser_url'], m['loser_name'])):
            if not url:
                continue
            sides.setdefault(url, set()).add(i)
            names.setdefault(url, (name or url, m['tour']))

    picked: list[str] = []
    uncovered = set(range(len(matches)))

    def pick(url: str) -> None:
        picked.append(url)
        uncovered.difference_update(sides[url])

    def cover(wanted: set[int]) -> None:
        for pool in (lambda u: u in done or u not in known, lambda u: u in known and u not in done):
            while remaining := wanted & uncovered:
                gain = {u: len(sides[u] & remaining) for i in remaining
                        for u in (matches[i]['winner_url'], matches[i]['loser_url'])
                        if u and pool(u) and u not in picked}
                if not gain:
                    break
                pick(max(gain, key=lambda u: (gain[u], len(sides[u] & uncovered), u)))

    needs = [m.get('need', NEED_ROW) for m in matches]
    for need in sorted(set(needs), reverse=True):
        if need < NEED_COUNTS:
            break
        cover({i for i, n in enumerate(needs) if n == need})
    for url in sides:
        if url not in known and url not in picked:
            pick(url)
    for need in sorted({n for n in needs if n < NEED_COUNTS}, reverse=True):
        cover({i for i, n in enumerate(needs) if n == need})

    return [ScrapeTask(url_name=url, player_name=names[url][0], tour=names[url][1])
            for url in picked[:limit]]


def get_event_targets(
    checkpoint,
    *,
    max_pages: int,
    player_pages: Optional[int] = None,
    seeds: list[tuple[str, str]] = (),
    today: Optional[date] = None,
) -> list[ScrapeTask]:
    """
    Read new tournament pages and write their matches, then choose the player
    pages (at most `player_pages`) that fill in what those pages lack. `seeds`
    are (tour, tourney id) of events to read as well. Raises, after saving what
    was read, if a season page or every event page failed, so that such a run
    does not pass for a week without new events.
    """
    import asyncio
    from scraper.event_rows import load_history, write_events
    from scraper.config import SEMAPHORE_LIMIT
    from scraper.events import crawl_events
    from scraper.fetcher import BlockedError, Fetcher

    today = today or date.today()
    for tour, tourney_id in seeds:
        checkpoint.register_event(tourney_id, tour)
    known = load_history(MASTER_PARQUET)

    async def crawl():
        async with Fetcher(asyncio.Semaphore(SEMAPHORE_LIMIT)) as fetcher:
            return await crawl_events(checkpoint, fetcher, max_pages=max_pages,
                                      is_stored=known.has_final, today=today)

    stats = asyncio.run(crawl())
    write_events(checkpoint, stats.read, PARQUET_EVENTS, known)
    if stats.blocked:
        raise BlockedError(f'bot challenge after {len(stats.read)} event pages (their matches are saved)')
    if stats.unlisted:
        raise RuntimeError(f'Season page not readable: {", ".join(stats.unlisted)}')
    if not stats.read and stats.errors:
        raise RuntimeError(f'None of {stats.fetched} event pages could be read')

    matches = checkpoint.uncovered_matches(today)
    tasks = select_cover(matches, checkpoint.get_done_set(), checkpoint.get_known_set(), player_pages)
    logger.info(f'Event targets: {len(tasks)} player pages (limit {player_pages}) '
                f'for {len(matches)} matches with something missing')
    return tasks


def settle_event_coverage(checkpoint, tasks: list[ScrapeTask], results: list[dict],
                          today: Optional[date] = None) -> None:
    """Mark matches the scrape just found; log the ones still missing."""
    today = today or date.today()
    found: set[str] = set()
    for r in results:
        found |= r.get('match_keys') or set()
    # Every page tried counts, failed or not, so a match whose players' pages
    # never show it stops being chased after EVENT_MAX_ATTEMPTS runs.
    attempted = {t.url_name for t in tasks}
    covered, missed = checkpoint.settle_matches(today, found, attempted)
    left = checkpoint.uncovered_matches(today)
    logger.info(f'Event coverage: {covered} matches covered, {missed} missed, {len(left)} still open')
    for m in left[:20]:
        logger.info(f"  open: {m['tourney_id']} {m['round']} {m['winner_name']} d. {m['loser_name']}")
