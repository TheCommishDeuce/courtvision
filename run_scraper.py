#!/usr/bin/env python3
"""
CLI: python run_scraper.py --mode full|incremental|events|player|retry-failed

Examples:
    python run_scraper.py --mode full
    python run_scraper.py --mode incremental
    python run_scraper.py --mode events               # new finished events, then some player pages
    python run_scraper.py --mode events --player-pages 0   # event pages only
    python run_scraper.py --mode events --dry-run     # read events, list the player pages
    python run_scraper.py --mode events --seed 2026-5014 --seed F:2026-1020   # also read these events
    python run_scraper.py --mode player --name "Novak Djokovic" --tour M
    python run_scraper.py --mode player --name CarlosAlcaraz --tour M
"""
import asyncio
import logging
import sys

import click

from scraper.checkpoint import Checkpoint
from scraper.config import CHECKPOINT_DB
from scraper.fetcher import BlockedError

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(levelname)s %(message)s',
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)


def _blocked(results: list[dict]) -> bool:
    return any(r['status'] == 'blocked' for r in results)


@click.command()
@click.option('--mode', type=click.Choice(['full', 'incremental', 'events', 'player', 'retry-failed']),
              default='incremental', show_default=True)
@click.option('--name', default=None, help='Player name or url_name (for --mode player)')
@click.option('--tour', type=click.Choice(['M', 'F']), default='M',
              show_default=True, help='Tour: M=ATP, F=WTA (for --mode player)')
@click.option('--seed', 'seeds', multiple=True,
              help='Extra event to read (for --mode events): a tourney id, prefixed F: for WTA')
@click.option('--max-pages', type=int, default=None,
              help='Event pages to fetch this run (for --mode events)')
@click.option('--player-pages', type=int, default=None,
              help='Player pages to fetch afterwards to complete event rows (for --mode events)')
@click.option('--dry-run', is_flag=True,
              help='Read events and list the player pages to fetch, without fetching them')
def main(mode: str, name: str, tour: str, seeds: tuple[str, ...],
         max_pages: int | None, player_pages: int | None, dry_run: bool) -> None:
    from scraper.scheduler import (
        get_full_player_list, get_incremental_targets, get_single_player_task,
    )
    from scraper.runner import run_scraper

    checkpoint = Checkpoint(CHECKPOINT_DB)

    try:
        if mode == 'full':
            tasks = get_full_player_list()
            logger.info(f'Full mode: {len(tasks)} players')
            results = asyncio.run(run_scraper(tasks, checkpoint))

        elif mode == 'incremental':
            from scraper.scheduler import ScrapeTask
            tasks = get_incremental_targets(checkpoint=checkpoint)
            logger.info(f'Incremental mode: {len(tasks)} players')
            results = asyncio.run(run_scraper(tasks, checkpoint))

            # Auto retry-failed up to 2x, scoped to players targeted in this run
            scraped_names = {t.url_name for t in tasks}
            for attempt in range(1, 3):
                retry_tasks = [
                    ScrapeTask(url_name=u, player_name=u, tour=t)
                    for u, t in checkpoint.get_failed()
                    if u in scraped_names
                ]
                if not retry_tasks or _blocked(results):
                    break
                logger.info(f'Auto-retry {attempt}/2: {len(retry_tasks)} players')
                results = asyncio.run(run_scraper(retry_tasks, checkpoint))

        elif mode == 'events':
            from scraper.config import EVENT_MAX_PAGES, EVENT_PLAYER_PAGES
            from scraper.events import TOURNEY_ID_RE
            from scraper.scheduler import get_event_targets, settle_event_coverage
            events = []
            for seed in seeds:
                seed_tour, _, tourney_id = seed.rpartition(':')
                if not TOURNEY_ID_RE.match(tourney_id):
                    raise click.BadParameter(f'{seed!r} is not a tourney id', param_hint='--seed')
                events.append((seed_tour or 'M', tourney_id))
            tasks = get_event_targets(
                checkpoint, max_pages=max_pages or EVENT_MAX_PAGES,
                player_pages=EVENT_PLAYER_PAGES if player_pages is None else player_pages,
                seeds=events,
            )
            if dry_run:
                for task in sorted(tasks, key=lambda t: (t.tour, t.url_name)):
                    click.echo(f'{task.tour}  {task.url_name:<32} {task.player_name}')
                logger.info(f'Dry run: {len(tasks)} players would be scraped')
                return
            results = asyncio.run(run_scraper(tasks, checkpoint))
            settle_event_coverage(checkpoint, tasks, results)

        elif mode == 'player':
            if not name:
                click.echo('--name is required for --mode player', err=True)
                sys.exit(1)
            task = get_single_player_task(name, tour)
            logger.info(f'Single player: {task.url_name} ({task.tour})')
            results = asyncio.run(run_scraper([task], checkpoint))

        elif mode == 'retry-failed':
            from scraper.scheduler import ScrapeTask
            failed = checkpoint.get_failed()
            if not failed:
                logger.info('No failed players in checkpoint — nothing to retry.')
                return
            tasks = [ScrapeTask(url_name=u, player_name=u, tour=t) for u, t in failed]
            logger.info(f'Retry-failed mode: {len(tasks)} players')
            results = asyncio.run(run_scraper(tasks, checkpoint))

        summary = checkpoint.summary()
        logger.info(f'Checkpoint summary: {summary}')
        done = sum(1 for r in results if r.get('status') == 'done')
        logger.info(f'New parquets written this run: {done}')
        if _blocked(results):
            raise BlockedError(f"{sum(r['status'] == 'blocked' for r in results)} players not fetched")

    except BlockedError as exc:
        logger.error(f'Tennis Abstract is answering with a bot challenge, so the run stopped: {exc}')
        sys.exit(1)

    finally:
        checkpoint.close()


if __name__ == '__main__':
    main()
