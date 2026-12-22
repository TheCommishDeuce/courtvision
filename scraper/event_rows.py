"""Turn a parsed tournament page into match rows, one parquet per event.

One event page holds a whole draw, so it replaces half a draw's player pages.
The rows go to ``data/parquet/events/<tour>-<tourney id>.parquet`` with the player
parquets' schema; the pipeline uses them only for matches no player parquet
has. Two things may still call for a player page, recorded per match as a need:

- counts that could not be recovered reliably (left NULL here), or a page whose
  date or level is unknown, so that no row could be written;
- double faults, which event pages do not print per match. Chased for tour and Challenger
  events only.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Optional

import pandas as pd

from pipeline.deduplicator import _make_unique_key_vectorized, bare_score
from pipeline.loader import write_player_parquet
from pipeline.tournaments import fold_tournament
from scraper.event_stats import recover_counts
from scraper.config import EVENT_COVER_WEEKS
from scraper.events import SURFACES, Event, EventMatch, SeasonEvent, _fold, match_key
from scraper.parser import _count_tb_oriented, clean_name

logger = logging.getLogger(__name__)

# Why a match still wants a player page, most urgent first
NEED_ROW = 4
NEED_COUNTS = 3
NEED_TOUR_DFS = 2
NEED_CHALLENGER_DFS = 1
NEED_NOTHING = 0

_ITF_RE = re.compile(r'^[MW](\d+)(?:\+H)?\s')
# Events the season and tournament pages name unlike the player pages
_PLAYER_PAGE_NAMES = {('M', 'paris'): 'Paris Masters', ('F', 'washingtondc'): 'Washington'}
_LEVEL_YEARS = 3   # An older edition says nothing about an event's level today


@dataclass
class History:
    """What the last pipeline run already had."""
    # (tour, folded event name) → (level, surface) of its latest edition
    events: dict[tuple[str, str], tuple[str, Optional[str]]] = field(default_factory=dict)
    # events.match_key of each recent match → whether double faults are known
    matches: dict[str, bool] = field(default_factory=dict)
    # (tour, plain score) → (start date, folded winner, folded loser) of every final
    finals: dict[tuple[str, str], list[tuple[date, str, str]]] = field(default_factory=dict)

    def has_final(self, event: SeasonEvent) -> bool:
        """
        Whether this event's final is stored. One matching player is enough,
        since a season page can spell a name differently (``Khumoun Sultanov``),
        and so is a date some days off (the United Cup).
        """
        start = date.fromisoformat(event.start_date)
        return any(
            abs((start - day).days) <= 14 and (winner == _fold(event.winner) or loser == _fold(event.loser))
            for day, winner, loser in self.finals.get((event.tour, bare_score(event.score)), ())
        )

    def satisfies(self, key: str, need: int) -> bool:
        return key in self.matches and (need == NEED_ROW or self.matches[key])


def load_history(master: Path) -> History:
    if not master.exists():
        return History()
    df = pd.read_parquet(master, columns=[
        'tour', 'tournament', 'level', 'surface', 'date', 'round', 'score',
        'winner_name', 'loser_name', 'winner_dfs'])
    df = df.dropna(subset=['tournament', 'level', 'date']).sort_values('date')
    recent = df[df['date'] >= df['date'].max() - pd.Timedelta(weeks=2 * EVENT_COVER_WEEKS)]
    current = df['date'] >= df['date'].max() - pd.DateOffset(years=_LEVEL_YEARS)
    events = df[current & (df['level'] != 'Q')].drop_duplicates(['tour', 'tournament'], keep='last')
    finals: dict = {}
    for r in df[df['round'] == 'F'].itertuples(index=False):
        finals.setdefault((r.tour, bare_score(r.score)), []).append((r.date.date(), _fold(r.winner_name), _fold(r.loser_name)))
    return History(
        events={
            (r.tour, fold_tournament(r.tournament)): (r.level, r.surface if r.surface in SURFACES else None)
            for r in events.itertuples(index=False)
        },
        matches={
            match_key(r.date.date().isoformat(), r.round, r.winner_name, r.loser_name): pd.notna(r.winner_dfs)
            for r in recent.itertuples(index=False)
        },
        finals=finals,
    )


def classify(name: str, tour: str, known: History) -> tuple[str, Optional[str], Optional[str]]:
    """(tournament name as player pages spell it, level code, usual surface)."""
    if tour == 'M' and name.endswith(' Challenger'):
        name = name.removesuffix(' Challenger') + ' CH'
    name = _PLAYER_PAGE_NAMES.get((tour, fold_tournament(name)), name)
    level, surface = known.events.get((tour, fold_tournament(name)), (None, None))
    itf = _ITF_RE.match(name)
    if itf:
        level = itf.group(1)
    elif (tour == 'M' and name.endswith(' CH')) or (tour == 'F' and re.search(r' 125\b', name)):
        level = 'C'
    return name, level, surface


def _match_row(match: EventMatch) -> tuple[dict, bool]:
    """(columns, whether the printed statistics are complete in them)."""
    won, lost = _count_tb_oriented(match.score, 'W')
    row = {
        'round': match.round, 'score': match.score, 'time': match.minutes,
        'winner_name': clean_name(match.winner.name), 'loser_name': clean_name(match.loser.name),
        'winner_rank': match.winner_rank, 'loser_rank': match.loser_rank,
        'winner_tb_won': won, 'winner_tb_lost': lost, 'loser_tb_won': lost, 'loser_tb_lost': won,
    }
    if match.winner_serve is None or match.loser_serve is None:
        return row, True   # a player page has no statistics for it either
    found = recover_counts(match.score, match.dominance_ratio, match.winner_serve, match.loser_serve)
    if found is None or not found.reliable:
        return row, False
    for side, serve, counts, games in (
        ('winner', match.winner_serve, found.winner, found.winner_games),
        ('loser', match.loser_serve, found.loser, found.loser_games),
    ):
        row |= {
            f'{side}_pts': counts.pts, f'{side}_aces': counts.aces, f'{side}_firsts': counts.firsts,
            f'{side}_fwon': counts.fwon, f'{side}_swon': counts.swon, f'{side}_games': games,
            f'{side}_saved': serve.saved, f'{side}_chances': serve.faced,
        }
    return row, True


def event_rows(event: Event, tour: str, start_date: Optional[str], surface: Optional[str],
               known: History) -> tuple[pd.DataFrame, list[int]]:
    """The event's matches as rows, and each match's need (same order as ``event.matches``)."""
    name, level, usual_surface = classify(event.name, tour, known)
    if not start_date or not level:
        return pd.DataFrame(), [NEED_ROW] * len(event.matches)

    itf = level[0].isdigit()
    dfs_need = NEED_NOTHING if itf else NEED_CHALLENGER_DFS if level == 'C' else NEED_TOUR_DFS
    rows, needs = [], []
    for match in event.matches:
        if not match.score:
            needs.append(NEED_ROW)
            continue
        row, complete = _match_row(match)
        rows.append(row)
        has_stats = match.winner_serve is not None and match.loser_serve is not None
        needs.append(NEED_COUNTS if not complete else dfs_need if has_stats else NEED_NOTHING)
    if not rows:
        return pd.DataFrame(), needs

    df = pd.DataFrame(rows).assign(
        date=pd.Timestamp(start_date), tournament=name, level=level,
        surface=surface or usual_surface or float('nan'), tour=tour,
    )
    df['unique_match_key'] = _make_unique_key_vectorized(df)
    return df, needs


def write_events(checkpoint, read: list[tuple[str, str, Event]], out_dir: Path, known: History) -> int:
    """
    Write the parquet of every event read this run, and record what each match
    still needs. Returns the rows written.
    """
    written = 0
    for tourney_id, tour, event in read:
        start_date, surface = checkpoint.event_details(tourney_id, tour)
        df, needs = event_rows(event, tour, start_date, surface, known)
        if df.empty:
            logger.warning(f'Event {tourney_id} ({event.name}): no date or level, left to player pages')
        else:
            write_player_parquet(df, out_dir / f'{tour}-{tourney_id}.parquet')
            written += len(df)
        checkpoint.set_needs(tourney_id, tour, event, [
            NEED_NOTHING if known.satisfies(
                match_key(start_date, m.round, m.winner.name, m.loser.name), need) else need
            for m, need in zip(event.matches, needs)
        ])
    logger.info(f'Event rows: {written} matches from {len(read)} events')
    return written
