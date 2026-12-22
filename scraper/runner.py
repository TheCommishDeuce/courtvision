"""asyncio orchestrator with tqdm progress bar."""
from __future__ import annotations

import asyncio
import logging
import traceback
from datetime import date, timedelta
from pathlib import Path
from typing import Optional

import aiohttp
import pandas as pd
from tqdm.asyncio import tqdm as atqdm

from scraper.config import (
    SEMAPHORE_LIMIT, PARQUET_ATP, PARQUET_WTA,
    ATP_PLAYER_URL, WTA_JS_URL, WTA_CAREER_URL,
    EVENT_COVER_WEEKS,
)
from scraper.checkpoint import Checkpoint
from scraper.events import match_key
from scraper.fetcher import BlockedError, Fetcher
from scraper.parser import (
    extract_matchmx_atp, extract_matchmx_wta,
    matches_to_dataframe, is_error_page, normalize_name_for_url,
)
from scraper.scheduler import ScrapeTask
from pipeline.loader import write_player_parquet
from pipeline.deduplicator import _make_unique_key_vectorized, keep_vanished_matches

logger = logging.getLogger(__name__)


def _recent_match_keys(df: pd.DataFrame) -> set[str]:
    """Coverage keys of this player's recent matches, for --mode events."""
    if 'date' not in df.columns:
        return set()
    since = pd.Timestamp(date.today() - timedelta(weeks=EVENT_COVER_WEEKS))
    return {
        match_key(row.date.date().isoformat(), row.round, row.winner_name, row.loser_name)
        for row in df[df['date'] >= since].itertuples(index=False)
    }


def _older_rows(parquet: Path, main_df: pd.DataFrame) -> Optional[pd.DataFrame]:
    """
    Rows of a WTA player's stored parquet that predate the main jsmatches file.

    That file holds the last two or three seasons and <name>Career.js the ones
    before, so a stored parquet that reaches into the main file's span makes
    the Career request unnecessary. None if there is no such parquet.
    """
    if not parquet.exists() or main_df.empty:
        return None
    start = main_df['date'].min()
    stored = pd.read_parquet(parquet)
    older = stored[stored['date'] < start]
    if older.empty or not stored['date'].max() >= start:
        return None
    return older


async def _scrape_one(
    task: ScrapeTask,
    fetcher: Fetcher,
    checkpoint: Checkpoint,
) -> dict:
    """
    Fetch and parse one player's matches.
    Returns a status dict: {'url_name', 'status', 'match_count', 'error'}
    """
    raw_url_name = task.url_name
    url_name = normalize_name_for_url(raw_url_name)  # strip spaces / bad chars
    tour = task.tour

    # If the stored name had spaces/bad chars, remove the stale checkpoint entry
    # so the clean name takes over as the canonical key.
    if url_name != raw_url_name:
        checkpoint.delete_entry(raw_url_name)
        logger.info(f'Normalized url_name: {raw_url_name!r} → {url_name!r}')

    older: Optional[pd.DataFrame] = None
    etag: Optional[str] = None
    new_etag: Optional[str] = None

    try:
        raw_matches: list = []

        if tour == 'M':
            # ATP: single HTML page
            url = ATP_PLAYER_URL.format(url_name=url_name)
            status, html = await fetcher.get(url)

            if status == 404:
                checkpoint.mark_error(url_name, tour, '404')
                return {'url_name': url_name, 'status': '404', 'match_count': 0}

            if is_error_page(html, url_name):
                checkpoint.mark_error(url_name, tour, 'error_page')
                return {'url_name': url_name, 'status': 'error_page', 'match_count': 0}

            parsed = extract_matchmx_atp(html)
            if parsed:
                raw_matches.extend(parsed)

        else:
            # WTA: two JS files. The main one carries recent matches, so when
            # it is unchanged (304 on its ETag) there is nothing new to write,
            # and the Career one is only fetched when its seasons are not stored.
            if (PARQUET_WTA / f'{url_name}.parquet').exists():
                etag = checkpoint.get_etag(url_name)
            for url_template in [WTA_JS_URL, WTA_CAREER_URL]:
                if url_template is WTA_CAREER_URL and raw_matches:
                    main_df = matches_to_dataframe(raw_matches, task.player_name)
                    older = _older_rows(PARQUET_WTA / f'{url_name}.parquet', main_df)
                    if older is not None:
                        break
                url = url_template.format(url_name=url_name)
                try:
                    if url_template is WTA_JS_URL:
                        status, js_text, new_etag = await fetcher.get_conditional(url, etag)
                    else:
                        status, js_text = await fetcher.get(url)
                except aiohttp.ClientResponseError as e:
                    if e.status == 404:
                        continue
                    raise

                if status == 304:
                    count = checkpoint.mark_unchanged(url_name)
                    return {'url_name': url_name, 'status': 'done', 'match_count': count,
                            'unchanged': True, 'match_keys': set()}

                if status == 404:
                    continue

                if is_error_page(js_text, url_name):
                    continue

                parsed = extract_matchmx_wta(js_text)
                if parsed:
                    raw_matches.extend(parsed)

        if not raw_matches:
            checkpoint.mark_error(url_name, tour, 'no_data')
            return {'url_name': url_name, 'status': 'no_data', 'match_count': 0}

        df = matches_to_dataframe(raw_matches, task.player_name)
        if df.empty:
            checkpoint.mark_error(url_name, tour, 'no_data')
            return {'url_name': url_name, 'status': 'no_data', 'match_count': 0}

        # Add tour column and unique key before writing
        df['tour'] = tour
        if older is not None:
            df = pd.concat([older[[c for c in older.columns if c in df.columns]], df], ignore_index=True)

        out_dir = PARQUET_ATP if tour == 'M' else PARQUET_WTA
        out_path = out_dir / f'{url_name}.parquet'

        # The new file replaces the stored one, so carry over what the page lost.
        kept = 0
        stored = pd.read_parquet(out_path) if out_path.exists() else df.iloc[:0]
        merged = keep_vanished_matches(stored, df, {task.player_name, url_name})
        if len(merged) != len(df):
            shown = len(keep_vanished_matches(df.iloc[:0], df, {task.player_name, url_name}))
            kept = len(merged) - shown
            logger.info(f'{url_name}: kept {kept} stored matches the page no longer shows, '
                        f'skipped {len(df) - shown} without an opponent')
        df = merged
        df['unique_match_key'] = _make_unique_key_vectorized(df)

        write_player_parquet(df, out_path)
        match_keys = _recent_match_keys(df)

        last_date = str(df['date'].max().date()) if 'date' in df.columns else None
        checkpoint.mark_success(url_name, tour, last_date, len(df), etag=new_etag)

        return {'url_name': url_name, 'status': 'done', 'match_count': len(df),
                'match_keys': match_keys, 'kept': kept}

    except BlockedError:
        return {'url_name': url_name, 'status': 'blocked', 'match_count': 0}

    except asyncio.TimeoutError:
        checkpoint.mark_error(url_name, tour, 'timeout')
        logger.warning(f'Timeout: {url_name}')
        return {'url_name': url_name, 'status': 'timeout', 'match_count': 0, 'error': 'timeout'}

    except Exception as exc:
        checkpoint.mark_error(url_name, tour, 'error')
        logger.error(f'Error scraping {url_name}: {exc}\n{traceback.format_exc()}')
        return {'url_name': url_name, 'status': 'error', 'match_count': 0, 'error': str(exc)}


async def run_scraper(
    tasks: list[ScrapeTask],
    checkpoint: Checkpoint,
) -> list[dict]:
    """
    Run all tasks concurrently with SEMAPHORE_LIMIT workers.
    Returns list of result dicts.
    """
    semaphore = asyncio.Semaphore(SEMAPHORE_LIMIT)
    results: list[dict] = []

    async with Fetcher(semaphore) as fetcher:
        coros = [
            _scrape_one(task, fetcher, checkpoint)
            for task in tasks
        ]
        for coro in atqdm.as_completed(coros, total=len(coros), desc='Scraping'):
            result = await coro
            results.append(result)

    # Summary
    by_status: dict[str, int] = {}
    for r in results:
        by_status[r['status']] = by_status.get(r['status'], 0) + 1
    logger.info(f'Scrape complete: {by_status}')
    kept = sum(r.get('kept', 0) for r in results)
    if kept:
        logger.warning(f'{kept} stored matches are no longer on the pages read and were kept')

    # List failed players
    failed = [r for r in results if r['status'] != 'done']
    if failed:
        lines = [f"  {r['status']:<12} {r['url_name']}" for r in sorted(failed, key=lambda r: (r['status'], r['url_name']))]
        logger.warning(f'Failed players ({len(failed)}):\n' + '\n'.join(lines))

    return results
