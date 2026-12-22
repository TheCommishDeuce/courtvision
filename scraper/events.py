"""Tennis Abstract season and tournament pages: find new events and parse them.

A season page (season.cgi / wseason.cgi) lists every finished event of a year,
at every level down to ITF, with its tourney id, start date, surface and final.
A tournament page (tourney.cgi / wtourney.cgi) lists all singles matches of one
event, main draw and qualifying. Comparing the season pages with what is stored
finds new matches without re-scraping every ranked player.

Facts this module relies on (probed December 2026):

- ``t=<tourney_id>/`` resolves an event; the slug after the slash is ignored.
- An event that is still running is not on the season page, and its own page is
  a short Python traceback.
- Season pages date an event as player pages do: by its start.
- Tournament pages show ranks, score, time and serve rates. The rates are
  printed to 0.1% but carry four decimals in ``data-s``; counts are worked out
  from them (scraper/event_stats.py). Double faults are only totalled per
  player, not per match.
"""
from __future__ import annotations

import html as html_lib
import logging
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Callable, Optional
from urllib.parse import quote, unquote

from scraper.config import (
    ATP_SEASON_URL, ATP_TOURNEY_URL, EVENT_COVER_WEEKS, EVENT_FRESH_WEEKS, WTA_SEASON_URL, WTA_TOURNEY_URL,
)
from scraper.event_stats import PrintedServe
from scraper.fetcher import BlockedError

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# URLs and names
# ---------------------------------------------------------------------------

def event_url(tour: str, tourney_id: str) -> str:
    template = ATP_TOURNEY_URL if tour == 'M' else WTA_TOURNEY_URL
    return template.format(t=quote(tourney_id + '/', safe=''))


def season_url(tour: str, year: int) -> str:
    return (ATP_SEASON_URL if tour == 'M' else WTA_SEASON_URL).format(year=year)


def slug_to_url_name(slug: str) -> str:
    """Tennis Abstract slug (``Luca-Van-Assche``) → player url_name (``LucaVanAssche``)."""
    return re.sub(r'[^A-Za-z0-9]', '', unquote(slug))


def _fold(name: str) -> str:
    s = unicodedata.normalize('NFKD', str(name or ''))
    s = ''.join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]', '', s.lower())


def match_key(start_date: Optional[str], rnd: str, winner: str, loser: str) -> str:
    """
    Coverage key for one match: tourney start date, round and both names, folded.

    The same identity as ``unique_match_key`` (matchmx dates are tourney start
    dates, as are season page dates) but folded harder, because an event page
    and a player page can spell a name differently (``Iva  Jovic``).
    """
    return '|'.join([start_date or '', rnd or '', _fold(winner), _fold(loser)])


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

TOURNEY_ID_RE = re.compile(r'^\d{4}-[A-Za-z0-9-]+$')

_TITLE_RE = re.compile(r"<title>(\d{4})\s+([^<]+?)\s+(?:Men|Women)(?:'|&#x27;)s Results", re.S)
_SEASON_TITLE_RE = re.compile(r"<title>\d{4}\s+(?:Men|Women)(?:'|&#x27;)s Tennis Results")
_START_RE = re.compile(r'<div class="ta-meta"><span>(\w+ \d+, \d{4})</span>')
_SURFACE_RE = re.compile(r'<span class="ta-surf[^"]*">([^<]+)</span>')
_ROW_RE = re.compile(r'<tr.*?</tr>', re.S)
_CELL_RE = re.compile(r'<td[^>]*>(.*?)</td>', re.S)
_RATE_CELL_RE = re.compile(r'<td[^>]*?(?:data-s="(\d*\.?\d+)"[^>]*)?>(.*?)</td>', re.S)
_TAG_RE = re.compile(r'<[^>]+>')
# player.cgi / wplayer.cgi, never player-classic.cgi (the yr | ev links)
_PLAYER_RE = re.compile(r'player\.cgi\?p=(?:(\d+)/)?([^"&]+)">([^<]*)</a>')
_EVENT_LINK_RE = re.compile(r'tourney\.cgi\?t=([^"&/]+)')


@dataclass(frozen=True)
class EventPlayer:
    player_id: Optional[str]
    slug: str
    name: str

    @property
    def url_name(self) -> str:
        return slug_to_url_name(self.slug)


@dataclass(frozen=True)
class EventMatch:
    round: str
    winner: EventPlayer
    loser: EventPlayer
    score: str
    winner_rank: Optional[int] = None
    loser_rank: Optional[int] = None
    minutes: Optional[int] = None
    dominance_ratio: Optional[str] = None
    winner_serve: Optional[PrintedServe] = None   # None when the page prints no statistics
    loser_serve: Optional[PrintedServe] = None


@dataclass(frozen=True)
class SeasonEvent:
    """One finished event as a season page lists it."""
    tourney_id: str
    tour: str
    name: str
    start_date: str             # ISO date
    surface: Optional[str]
    winner: str
    loser: str
    score: str


@dataclass
class Event:
    year: int
    name: str
    matches: list[EventMatch] = field(default_factory=list)
    start_date: Optional[str] = None
    surface: Optional[str] = None


def is_unavailable(text: str) -> bool:
    """The traceback Tennis Abstract serves for running or not-yet-ingested events."""
    return 'Traceback' in text[:2000] and '<table' not in text


def _table(text: str, table_id: str) -> str:
    m = re.search(r'<table id="%s".*?</table>' % re.escape(table_id), text, re.S)
    return m.group(0) if m else ''


def _cell_text(cell: str) -> str:
    return html_lib.unescape(_TAG_RE.sub('', cell)).strip()


def _parse_date(text: str, fmt: str) -> Optional[str]:
    try:
        return datetime.strptime(text.strip(), fmt).date().isoformat()
    except ValueError:
        return None


SURFACES = {'Hard', 'Clay', 'Grass', 'Carpet'}


def _parse_surface(text: str) -> Optional[str]:
    """
    ``IHard`` (indoor) is ``Hard`` on player pages and in the database. None if
    the cell holds something else: Monte Carlo 2026 has the event's name there.
    """
    surface = re.sub(r'^I(?=[A-Z])', '', text.strip()).capitalize()
    return surface if surface in SURFACES else None


def _parse_int(text: str) -> Optional[int]:
    return int(text) if text.isdigit() else None


def _parse_minutes(text: str) -> Optional[int]:
    m = re.fullmatch(r'(\d+):(\d\d)', text)
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def _rate_cells(row: str) -> list[str]:
    """Cell texts, with a printed rate replaced by its four-decimal ``data-s`` value."""
    return [f'{float(exact):.4f}' if exact and _cell_text(cell) else _cell_text(cell)
            for exact, cell in _RATE_CELL_RE.findall(row)]


def _parse_serve(cells: list[str]) -> Optional[PrintedServe]:
    """A%, 1stIn, 1st%, 2nd%, BPSvd; None if any is blank."""
    points = re.fullmatch(r'(\d+)/(\d+)', cells[4]) if len(cells) == 5 else None
    if not points or not all(re.fullmatch(r'[01]\.\d{4}', rate) for rate in cells[:4]):
        return None
    return PrintedServe(*cells[:4], int(points.group(1)), int(points.group(2)))


def _parse_results(table: str) -> list[EventMatch]:
    matches = []
    for row in _ROW_RE.findall(table):
        cells = [_cell_text(c) for c in _CELL_RE.findall(row)]
        if len(cells) < 7:
            continue   # header row
        players = _PLAYER_RE.findall(row)
        if len(players) < 2:
            continue
        (w_id, w_slug, w_name), (l_id, l_slug, l_name) = players[:2]
        rates = _rate_cells(row)
        matches.append(EventMatch(
            round=cells[0],
            winner=EventPlayer(w_id or None, w_slug, html_lib.unescape(w_name).strip()),
            loser=EventPlayer(l_id or None, l_slug, html_lib.unescape(l_name).strip()),
            score=cells[6],
            winner_rank=_parse_int(cells[1]),
            loser_rank=_parse_int(cells[4]),
            minutes=_parse_minutes(cells[-1]),
            dominance_ratio=rates[7] or None if len(cells) > 7 else None,
            winner_serve=_parse_serve(rates[8:12] + cells[12:13]),
            loser_serve=_parse_serve(rates[13:17] + cells[17:18]),
        ))
    return matches


def parse_event(text: str) -> Optional[Event]:
    """Parse a tourney.cgi page; None if it is not one."""
    m = _TITLE_RE.search(text)
    if not m:
        return None
    start, surface = _START_RE.search(text), _SURFACE_RE.search(text)
    return Event(
        year=int(m.group(1)),
        name=html_lib.unescape(m.group(2)).strip(),
        matches=(_parse_results(_table(text, 'singles-results'))
                 + _parse_results(_table(text, 'qual-results'))),
        start_date=_parse_date(start.group(1), '%B %d, %Y') if start else None,
        surface=_parse_surface(surface.group(1)) if surface else None,
    )


def parse_season(text: str, tour: str) -> Optional[list[SeasonEvent]]:
    """
    Every event with a result on a season.cgi page; None if it is not one.
    Cancelled events and team events without a final have no players there.
    """
    if not _SEASON_TITLE_RE.search(text):
        return None
    events: dict[str, SeasonEvent] = {}   # majors are listed twice
    for row in _ROW_RE.findall(text):
        cells = [_cell_text(c) for c in _CELL_RE.findall(row)]
        link, players = _EVENT_LINK_RE.search(row), _PLAYER_RE.findall(row)
        if not link or len(cells) < 6 or len(players) < 2:
            continue
        tourney_id, start = unquote(link.group(1)), _parse_date(cells[0], '%d-%b-%Y')
        if not start or not TOURNEY_ID_RE.match(tourney_id):
            continue
        winner, loser = (html_lib.unescape(name).strip() for *_, name in players[:2])
        events[tourney_id] = SeasonEvent(
            tourney_id, tour, cells[1], start, _parse_surface(cells[2]), winner, loser, cells[5])
    return list(events.values())


# ---------------------------------------------------------------------------
# Crawl
# ---------------------------------------------------------------------------

@dataclass
class CrawlStats:
    fetched: int = 0
    done: int = 0
    unavailable: int = 0
    new_events: int = 0
    new_matches: int = 0
    errors: int = 0         # requests that failed or returned something else
    blocked: bool = False   # stopped by a bot challenge
    unlisted: list[str] = field(default_factory=list)   # season pages that could not be read
    read: list[tuple[str, str, Event]] = field(default_factory=list)   # (tourney id, tour, event)


async def crawl_events(
    checkpoint,
    fetcher,
    *,
    max_pages: int,
    is_stored: Callable[[SeasonEvent], bool] = lambda event: False,
    today: Optional[date] = None,
) -> CrawlStats:
    """
    Register the new events of the season pages, then read every pending one.

    An event is new if the checkpoint does not know it, unless ``is_stored``
    says its final is in the database and it is not among the most recent ones.
    """
    today = today or date.today()
    stats = CrawlStats()

    async def fetch(url: str) -> Optional[str]:
        """The page, '' if there is none yet, None if the request failed."""
        stats.fetched += 1
        try:
            status, text = await fetcher.get(url)
        except BlockedError as exc:
            logger.error(f'Event crawl stopped: {exc}')
            stats.blocked = True
            return None
        except Exception as exc:
            logger.warning(f'{url}: {type(exc).__name__}: {exc}')
            stats.errors += 1
            return None
        return '' if status == 404 or is_unavailable(text) else text

    fresh_since = (today - timedelta(weeks=EVENT_FRESH_WEEKS)).isoformat()
    # Results can arrive weeks late, so early in a year the last one still counts.
    for year in sorted({(today - timedelta(weeks=EVENT_COVER_WEEKS)).year, today.year}):
        for tour in ('M', 'F'):
            if stats.blocked:
                break
            text = await fetch(season_url(tour, year))
            events = parse_season(text, tour) if text else None
            if events is None:
                if text != '' or today.month > 1:   # a new season has no page until its first final
                    stats.unlisted.append(f'{tour} {year}')
                continue
            for event in events:
                if event.start_date < fresh_since and is_stored(event):
                    continue
                stats.new_events += checkpoint.register_event(
                    event.tourney_id, event.tour, event.start_date, event.surface)

    due = checkpoint.events_due()
    while due and stats.fetched < max_pages and not stats.blocked:
        tourney_id, tour = due.pop(0)
        text = await fetch(event_url(tour, tourney_id))
        if stats.blocked:
            break
        event = parse_event(text) if text else None
        if event is None:
            if text:
                logger.warning(f'Event {tourney_id}: unrecognised page')
                stats.errors += 1
            checkpoint.mark_event_unavailable(tourney_id, tour, today=today)
            stats.unavailable += 1
            continue
        stats.done += 1
        stats.new_matches += checkpoint.record_event(tourney_id, tour, event)
        stats.read.append((tourney_id, tour, event))

    if due and not stats.blocked:
        logger.warning(f'Event crawl stopped at max_pages={max_pages}; {len(due)} events left for next run')
    logger.info(
        f'Event crawl: {stats.fetched} pages, {stats.new_events} new events, {stats.done} read, '
        f'{stats.unavailable} not available, {stats.new_matches} matches'
    )
    return stats
