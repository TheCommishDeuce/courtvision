"""--mode events: season pages list the new events, tournament pages give their matches,
and a few player pages complete them.

Fixtures are trimmed copies of real Tennis Abstract pages (December 2026): both
tours' season pages, a tour event with qualifying, a WTA 125, an ITF event, and
the traceback served for an event not available yet.
"""
from __future__ import annotations

import asyncio
from datetime import date
from pathlib import Path

import pandas as pd
import pytest

from scraper.checkpoint import Checkpoint
from scraper.events import (
    _parse_surface, crawl_events, event_url, is_unavailable, match_key, parse_event, parse_season,
    season_url, slug_to_url_name,
)
from scraper.fetcher import BlockedError
from scraper.runner import _recent_match_keys
from scraper.scheduler import select_cover

FIXTURES = Path(__file__).parent / "fixtures"


def _page(name: str) -> str:
    return (FIXTURES / f"ta_{name}.html").read_text(encoding="utf-8")


@pytest.fixture
def checkpoint(tmp_path: Path) -> Checkpoint:
    cp = Checkpoint(tmp_path / "checkpoint.db")
    yield cp
    cp.close()


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

def test_tour_event_page_gives_matches_with_slugs_and_qualifying() -> None:
    event = parse_event(_page("tourney_atp_shanghai_2026"))

    assert (event.year, event.name, event.start_date, event.surface) == (
        2026, "Shanghai Masters", "2026-10-07", "Hard")
    final = event.matches[0]
    assert final.round == "F"
    # Seeds such as "(25)" and the [yr | ev] links are not part of the name.
    assert (final.winner.name, final.winner.url_name, final.winner.player_id) == (
        "Alejandro Davidovich Fokina", "AlejandroDavidovichFokina", "200221")
    assert (final.loser.name, final.loser.url_name) == ("Rafael Jodar", "RafaelJodar")
    assert final.score == "1-6 7-6(5) 6-4"
    # Rates come with four decimals, not as printed (0.94, 75.5%).
    assert (final.winner_rank, final.loser_rank, final.minutes, final.dominance_ratio) == (26, 13, 147, "0.9438")
    assert (final.winner_serve.first_in, final.winner_serve.saved, final.winner_serve.faced) == ("0.7545", 8, 12)
    assert {m.round for m in event.matches} >= {"F", "Q2"}
    walkover = next(m for m in event.matches if m.score == "W/O")
    assert (walkover.winner_serve, walkover.minutes) == (None, None)


def test_season_page_lists_each_finished_event_once() -> None:
    events = {e.tourney_id: e for e in parse_season(_page("season_atp_2026"), "M")}

    # The Australian Open is in two tables; the Laver Cup and a cancelled Challenger have no final.
    assert set(events) == {"2026-9900", "2026-580", "2026-3179", "2026-M-ITF-KUW-2026-003"}
    ao = events["2026-580"]
    assert (ao.name, ao.start_date, ao.surface) == ("Australian Open", "2026-01-19", "Hard")
    assert (ao.winner, ao.loser, ao.score) == ("Carlos Alcaraz", "Novak Djokovic", "2-6 6-2 6-3 7-5")
    assert parse_season(_page("tourney_atp_shanghai_2026"), "M") is None


def test_indoor_surfaces_are_named_as_in_the_database() -> None:
    # Both pages say IHard.
    limoges = next(e for e in parse_season(_page("season_wta_2026"), "F") if e.tourney_id == "2026-1072")
    assert (limoges.surface, parse_event(_page("tourney_wta_limoges_2026")).surface) == ("Hard", "Hard")
    # Seen in 2026: another case, and the event's name in the surface cell (Monte Carlo).
    cells = ("IClay", "carpet", "ATP Monte Carlo Masters", "")
    assert [_parse_surface(cell) for cell in cells] == ["Clay", "Carpet", None, None]


def test_unavailable_event_is_recognised_and_not_parsed() -> None:
    text = _page("tourney_unavailable")
    assert is_unavailable(text)
    assert parse_event(text) is None
    assert not is_unavailable(_page("tourney_atp_shanghai_2026"))


def test_urls_and_slugs() -> None:
    assert slug_to_url_name("Luca-Van-Assche") == "LucaVanAssche"
    assert event_url("M", "2026-0784").endswith("/cgi-bin/tourney.cgi?t=2026-0784%2F")
    assert event_url("F", "2026-1020").endswith("/cgi-bin/wtourney.cgi?t=2026-1020%2F")
    assert season_url("F", 2026).endswith("/cgi-bin/wseason.cgi?y=2026")


def test_match_key_tolerates_spacing_and_accents() -> None:
    assert match_key("2026-03-30", "F", "Iva  Jovic", "Mary Stoiana") == \
        match_key("2026-03-30", "F", "Iva Jovic", "Mary-Stoiana")
    assert match_key("2026-03-30", "F", "Iga Świątek", "X") == match_key("2026-03-30", "F", "Iga Swiatek", "X")


# ---------------------------------------------------------------------------
# Cover
# ---------------------------------------------------------------------------

def _draw(size: int) -> list[dict]:
    """A complete single-elimination draw; the lower-numbered player always wins."""
    rounds = {32: "R32", 16: "R16", 8: "QF", 4: "SF", 2: "F"}
    players = [f"P{i:02d}" for i in range(size)]
    matches = []
    while len(players) > 1:
        rnd = rounds[len(players)]
        winners = []
        for a, b in zip(players[::2], players[1::2]):
            matches.append({"tour": "M", "round": rnd, "winner_url": a, "winner_name": a,
                            "loser_url": b, "loser_name": b})
            winners.append(a)
        players = winners
    return matches


def test_known_players_cover_a_draw_with_its_first_round_winners() -> None:
    matches = _draw(32)
    everyone = {f"P{i:02d}" for i in range(32)}

    tasks = select_cover(matches, done=everyone, known=everyone)

    assert len(tasks) == 16
    picked = {t.url_name for t in tasks}
    assert all(m["winner_url"] in picked or m["loser_url"] in picked for m in matches)


def test_unknown_players_are_always_scraped_and_failed_ones_only_as_a_last_resort() -> None:
    matches = [
        {"tour": "F", "round": "F", "winner_url": "New", "winner_name": "New Player",
         "loser_url": "Known", "loser_name": "Known Player"},
        {"tour": "F", "round": "SF", "winner_url": "Known", "winner_name": "Known Player",
         "loser_url": "Broken", "loser_name": "Broken Player"},
        {"tour": "F", "round": "QF", "winner_url": "Broken", "winner_name": "Broken Player",
         "loser_url": "Broken2", "loser_name": "Broken Two"},
    ]
    tasks = select_cover(matches, done={"Known"}, known={"Known", "Broken", "Broken2"})

    by_url = {t.url_name: t for t in tasks}
    # Known covers the SF; only the QF needs one of the two failed players.
    assert {"New", "Known"} <= set(by_url)
    assert len(set(by_url) & {"Broken", "Broken2"}) == 1
    assert len(tasks) == 3
    assert by_url["New"].player_name == "New Player"
    assert by_url["New"].tour == "F"


def test_cover_spends_a_limited_budget_on_the_most_needed_matches() -> None:
    def match(need: int, a: str, b: str) -> dict:
        return {"tour": "M", "round": "F", "need": need,
                "winner_url": a, "winner_name": a, "loser_url": b, "loser_name": b}

    # Three Challenger matches share a player, but one match has no counts at all.
    matches = [match(1, "Busy", f"C{i}") for i in range(3)] + [match(2, "T1", "T2"), match(3, "X1", "X2")]
    everyone = {url for m in matches for url in (m["winner_url"], m["loser_url"])}

    picked = [t.url_name for t in select_cover(matches, done=everyone, known=everyone)]

    assert [p[0] for p in picked] == ["X", "T", "B"]
    assert [t.url_name for t in select_cover(matches, everyone, everyone, limit=2)] == picked[:2]


# ---------------------------------------------------------------------------
# Checkpoint and crawl
# ---------------------------------------------------------------------------

TODAY = date(2026, 10, 25)


def test_recording_an_event_is_idempotent_and_its_matches_need_cover(checkpoint: Checkpoint) -> None:
    event = parse_event(_page("tourney_atp_shanghai_2026"))

    assert checkpoint.register_event("2026-5014", "M", "2026-10-07")
    assert not checkpoint.register_event("2026-5014", "M")
    assert checkpoint.record_event("2026-5014", "M", event) == len(event.matches)
    assert checkpoint.record_event("2026-5014", "M", event) == 0
    assert checkpoint.event_status("2026-5014", "M") == "done"
    assert len(checkpoint.uncovered_matches(TODAY)) == len(event.matches)
    # Outside the cover window nothing is owed.
    assert checkpoint.uncovered_matches(date(2027, 6, 1)) == []


def test_settle_marks_found_matches_and_gives_up_on_missing_ones(checkpoint: Checkpoint) -> None:
    event = parse_event(_page("tourney_atp_shanghai_2026"))
    checkpoint.register_event("2026-5014", "M", "2026-10-07")
    checkpoint.record_event("2026-5014", "M", event)
    final = event.matches[0]
    found = {match_key("2026-10-07", "F", final.winner.name, final.loser.name)}
    sf_loser = event.matches[1].loser.url_name

    covered, missed = checkpoint.settle_matches(TODAY, found, attempted={sf_loser})

    assert (covered, missed) == (1, 2)   # Zverev's semifinal and quarterfinal
    open_rounds = [m["round"] for m in checkpoint.uncovered_matches(TODAY)]
    assert "F" not in open_rounds
    for _ in range(2):
        checkpoint.settle_matches(TODAY, set(), attempted={sf_loser})
    assert sf_loser not in {m["loser_url"] for m in checkpoint.uncovered_matches(TODAY)}


def test_pending_events_are_due_until_they_appear_or_age_out(checkpoint: Checkpoint) -> None:
    checkpoint.register_event("2026-7742", "M", "2026-10-19")
    assert ("2026-7742", "M") in checkpoint.events_due()

    checkpoint.mark_event_unavailable("2026-7742", "M", today=TODAY)
    assert checkpoint.event_status("2026-7742", "M") == "pending"

    checkpoint.mark_event_unavailable("2026-7742", "M", today=date(2030, 1, 1))
    assert checkpoint.event_status("2026-7742", "M") == "unavailable"
    assert ("2026-7742", "M") not in checkpoint.events_due()


def test_tours_share_the_id_of_a_joint_event_without_mixing(checkpoint: Checkpoint) -> None:
    event = parse_event(_page("tourney_atp_shanghai_2026"))
    assert checkpoint.register_event("2026-580", "M", "2026-10-07")
    assert checkpoint.register_event("2026-580", "F", "2026-10-08")
    checkpoint.record_event("2026-580", "M", event)

    assert checkpoint.events_due() == [("2026-580", "F")]
    assert checkpoint.event_details("2026-580", "F") == ("2026-10-08", None)
    assert {m["tour"] for m in checkpoint.uncovered_matches(TODAY)} == {"M"}


class _FakeFetcher:
    def __init__(self, pages: dict[str, str]) -> None:
        self.pages = pages
        self.requested: list[str] = []

    async def get(self, url: str) -> tuple[int, str]:
        self.requested.append(url)
        for key, text in self.pages.items():
            if url.endswith(key):
                return 200, text
        return 200, _page("tourney_unavailable")


SEASONS = {"/season.cgi?y=2026": _page("season_atp_2026"), "/wseason.cgi?y=2026": _page("season_wta_2026")}


def test_crawl_reads_the_events_the_season_pages_list_and_the_database_lacks(checkpoint: Checkpoint) -> None:
    fetcher = _FakeFetcher(SEASONS | {"/tourney.cgi?t=2026-3179%2F": _page("tourney_atp_shanghai_2026")})
    stored = {("M", "2026-9900"), ("M", "2026-580"), ("F", "2026-580"), ("F", "2026-1072")}

    stats = asyncio.run(crawl_events(
        checkpoint, fetcher, max_pages=50, today=date(2026, 12, 22),
        is_stored=lambda e: (e.tour, e.tourney_id) in stored,
    ))

    # Limoges started last week, so it is read although its final is stored.
    assert [url.split("/cgi-bin/")[1] for url in fetcher.requested] == [
        "season.cgi?y=2026", "wseason.cgi?y=2026", "tourney.cgi?t=2026-M-ITF-KUW-2026-003%2F",
        "tourney.cgi?t=2026-3179%2F", "wtourney.cgi?t=2026-1072%2F"]
    assert (stats.new_events, stats.done, stats.unavailable, stats.unlisted) == (3, 1, 2, [])
    assert checkpoint.event_details("2026-3179", "M")[0] == "2026-12-07"   # the season page's date

    # The next run asks only for what was not there yet.
    fetcher.requested.clear()
    asyncio.run(crawl_events(checkpoint, fetcher, max_pages=50, today=date(2026, 12, 22),
                             is_stored=lambda e: (e.tour, e.tourney_id) in stored))
    assert len(fetcher.requested) == 2 + 2


def test_crawl_stops_at_the_page_cap(checkpoint: Checkpoint) -> None:
    fetcher = _FakeFetcher(SEASONS)
    stats = asyncio.run(crawl_events(checkpoint, fetcher, max_pages=4, today=date(2026, 12, 22)))
    assert stats.fetched == 4
    assert len(checkpoint.events_due()) == 6   # still pending for the next run


def test_an_unreadable_season_page_is_reported_unless_the_year_has_just_begun(checkpoint: Checkpoint) -> None:
    fetcher = _FakeFetcher({"/wseason.cgi?y=2026": "<html><title>Something new</title><table></table></html>",
                            "/season.cgi?y=2026": _page("season_atp_2026")})
    stats = asyncio.run(crawl_events(checkpoint, fetcher, max_pages=0, today=date(2027, 1, 2)))
    assert stats.unlisted == ["F 2026"]   # and not 2027, which has no page yet


def test_crawl_stops_at_a_bot_challenge_and_keeps_what_it_read(checkpoint: Checkpoint) -> None:
    class Blocking(_FakeFetcher):
        async def get(self, url: str) -> tuple[int, str]:
            if len(self.requested) == 3:
                self.requested.append(url)
                raise BlockedError(url)
            return await super().get(url)

    checkpoint.register_event("2025-5014", "M", "2025-10-01")
    fetcher = Blocking(SEASONS | {"t=2025-5014%2F": _page("tourney_atp_shanghai_2026")})
    stats = asyncio.run(crawl_events(checkpoint, fetcher, max_pages=50, today=TODAY))

    assert stats.blocked
    assert [tid for tid, _, _ in stats.read] == ["2025-5014"]
    assert len(fetcher.requested) == 4
    # Refused, not missing: the other events stay due, without a strike.
    assert len(checkpoint.events_due()) == 6
    assert not checkpoint._con.execute("SELECT 1 FROM events WHERE status = 'pending' AND last_polled NOT NULL").fetchall()


def test_player_scrape_returns_the_keys_of_recent_matches() -> None:
    recent = pd.Timestamp(date.today()).normalize()
    df = pd.DataFrame([
        {"date": recent, "round": "Q2", "winner_name": "Alexander Ritschard", "loser_name": "Someone Else"},
        {"date": pd.Timestamp("2019-03-04"), "round": "F",
         "winner_name": "Alexander Ritschard", "loser_name": "Old Opponent"},
    ])
    assert _recent_match_keys(df) == {
        match_key(recent.date().isoformat(), "Q2", "Alexander Ritschard", "Someone Else")}


def test_old_checkpoint_gains_the_etag_column(tmp_path: Path) -> None:
    import sqlite3

    path = tmp_path / "old.db"
    con = sqlite3.connect(path)
    con.execute("""CREATE TABLE scrape_state (url_name TEXT PRIMARY KEY, tour TEXT NOT NULL,
                   status TEXT NOT NULL, scraped_at TEXT, last_match_date TEXT, match_count INTEGER)""")
    con.execute("INSERT INTO scrape_state VALUES ('KaylaDay', 'F', 'done', '2026-10-01', '2026-09-28', 412)")
    con.commit(); con.close()

    cp = Checkpoint(path)
    try:
        assert cp.get_etag("KaylaDay") is None
        cp.mark_success("KaylaDay", "F", "2026-10-12", 420, etag='W/"e980-gzip"')
        assert cp.get_etag("KaylaDay") == 'W/"e980-gzip"'
        assert cp.mark_unchanged("KaylaDay") == 420
    finally:
        cp.close()


# ---------------------------------------------------------------------------
# Conditional GET (WTA jsmatches)
# ---------------------------------------------------------------------------

class _Resp:
    def __init__(self, status: int, text: str = "", etag: str | None = None) -> None:
        self.status, self._text = status, text
        self.headers = {"ETag": etag} if etag else {}

    async def text(self, errors: str = "strict") -> str:
        return self._text

    def raise_for_status(self) -> None:
        pass

    async def __aenter__(self) -> "_Resp":
        return self

    async def __aexit__(self, *args) -> None:
        pass


class _Session:
    def __init__(self, current_etag: str) -> None:
        self.current_etag = current_etag
        self.sent: list[dict | None] = []

    def get(self, url: str, proxy=None, headers=None) -> _Resp:
        self.sent.append(headers)
        if headers and headers.get("If-None-Match") == self.current_etag:
            return _Resp(304)
        return _Resp(200, "matchmx = [];", self.current_etag)


def test_fetcher_conditional_get_returns_304_for_a_matching_etag(monkeypatch) -> None:
    import scraper.fetcher as fetcher_mod

    monkeypatch.setattr(fetcher_mod, "MIN_REQUEST_GAP", 0)
    monkeypatch.setattr(fetcher_mod, "SLEEP_MIN", 0)
    monkeypatch.setattr(fetcher_mod, "SLEEP_MAX", 0)

    async def run() -> list:
        fetcher = fetcher_mod.Fetcher(asyncio.Semaphore(1))
        fetcher._session = _Session('W/"abc-gzip"')
        fresh = await fetcher.get_conditional("https://x/jsmatches/KaylaDay.js")
        again = await fetcher.get_conditional("https://x/jsmatches/KaylaDay.js", 'W/"abc-gzip"')
        plain = await fetcher.get("https://x/jsmatches/KaylaDay.js")
        return [fresh, again, plain, fetcher._session.sent]

    fresh, again, plain, sent = asyncio.run(run())
    assert fresh == (200, "matchmx = [];", 'W/"abc-gzip"')
    assert again == (304, "", 'W/"abc-gzip"')
    assert plain == (200, "matchmx = [];")
    assert sent == [None, {"If-None-Match": 'W/"abc-gzip"'}, None]


def test_fetcher_stops_for_good_at_a_bot_challenge(monkeypatch) -> None:
    import scraper.fetcher as fetcher_mod

    monkeypatch.setattr(fetcher_mod, "MIN_REQUEST_GAP", 0)
    monkeypatch.setattr(fetcher_mod, "SLEEP_MIN", 0)
    monkeypatch.setattr(fetcher_mod, "SLEEP_MAX", 0)

    class Challenge:
        requests = 0

        def get(self, url, proxy=None, headers=None):
            self.requests += 1
            resp = _Resp(403, "<!DOCTYPE html><html><head><title>Just a moment...</title>")
            resp.headers = {"cf-mitigated": "challenge"}
            return resp

    async def run() -> int:
        fetcher = fetcher_mod.Fetcher(asyncio.Semaphore(1))
        fetcher._session = Challenge()
        for _ in range(3):
            with pytest.raises(BlockedError):
                await fetcher.get("https://x/cgi-bin/tourney.cgi")
        assert fetcher.blocked
        return fetcher._session.requests

    assert asyncio.run(run()) == 1   # no retry, and nothing further is sent


def _wta_row(day: str, opponent: str) -> list:
    row = [""] * 44
    row[0:6] = [day, "Rome", "Clay", "PM", "W", "10"]
    row[8], row[9], row[11], row[12] = "R32", "6-4 6-4", opponent, "50"
    return row


@pytest.mark.parametrize("stored, career_fetched", [
    (["2019-05-06", "2025-05-05"], False),   # reaches into the main file: its older rows are kept
    (["2019-05-06"], True),                  # a gap before the main file starts
    ([], True),                              # never scraped
])
def test_wta_career_file_is_only_fetched_when_its_seasons_are_not_stored(
        monkeypatch, tmp_path: Path, checkpoint: Checkpoint, stored: list, career_fetched: bool) -> None:
    import scraper.runner as runner
    from scraper.parser import matches_to_dataframe
    from scraper.scheduler import ScrapeTask

    monkeypatch.setattr(runner, "PARQUET_WTA", tmp_path)
    if stored:
        old = matches_to_dataframe([_wta_row(d.replace("-", ""), "Old Opponent") for d in stored], "Kayla Day")
        runner.write_player_parquet(old.assign(tour="F"), tmp_path / "KaylaDay.parquet")
    career: list[str] = []

    class Fetcher:
        async def get_conditional(self, url, etag=None):
            return 200, f"matchmx = [{_wta_row('20240506', 'A B')}, {_wta_row('20260504', 'C D')}];", None

        async def get(self, url):
            career.append(url)
            return 200, f"matchmx = [{_wta_row('20180507', 'E F')}];"

    result = asyncio.run(runner._scrape_one(ScrapeTask("KaylaDay", "Kayla Day", "F"), Fetcher(), checkpoint))

    assert result["status"] == "done"
    assert bool(career) is career_fetched
    dates = pd.read_parquet(tmp_path / "KaylaDay.parquet")["date"].dt.strftime("%Y").tolist()
    # Stored matches stay, also those the pages read no longer show (2025 here).
    assert sorted(dates) == sorted([d[:4] for d in stored] + ["2024", "2026"] + ["2018"] * career_fetched)


def test_unchanged_wta_player_is_marked_done_without_rewriting(monkeypatch, tmp_path: Path,
                                                              checkpoint: Checkpoint) -> None:
    import scraper.runner as runner
    from scraper.scheduler import ScrapeTask

    monkeypatch.setattr(runner, "PARQUET_WTA", tmp_path)
    parquet = tmp_path / "KaylaDay.parquet"
    parquet.write_bytes(b"existing")
    checkpoint.mark_success("KaylaDay", "F", "2026-10-12", 420, etag='W/"abc-gzip"')

    class Fetcher:
        def __init__(self) -> None:
            self.conditional: list = []

        async def get_conditional(self, url, etag=None):
            self.conditional.append(etag)
            return 304, "", etag

        async def get(self, url):
            raise AssertionError("the Career file is not needed when the main file is unchanged")

    fetcher = Fetcher()
    result = asyncio.run(runner._scrape_one(ScrapeTask("KaylaDay", "Kayla Day", "F"), fetcher, checkpoint))

    assert fetcher.conditional == ['W/"abc-gzip"']
    assert result["status"] == "done" and result["unchanged"] and result["match_count"] == 420
    assert parquet.read_bytes() == b"existing"
    assert checkpoint.get_etag("KaylaDay") == 'W/"abc-gzip"'


def test_a_blocked_run_exits_with_an_error_and_keeps_the_checkpoint(monkeypatch, tmp_path: Path) -> None:
    from click.testing import CliRunner

    import run_scraper
    import scraper.runner as runner
    import scraper.scheduler as scheduler

    path = tmp_path / "checkpoint.db"
    before = Checkpoint(path)
    before.mark_success("KaylaDay", "F", "2026-10-12", 420, etag='W/"abc-gzip"')
    before.close()

    class Blocked:
        def __init__(self, semaphore) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args) -> None:
            pass

        async def get(self, url):
            raise BlockedError(url)

        async def get_conditional(self, url, etag=None):
            raise BlockedError(url)

    monkeypatch.setattr(run_scraper, "CHECKPOINT_DB", path)
    monkeypatch.setattr(runner, "Fetcher", Blocked)
    monkeypatch.setattr(scheduler, "get_incremental_targets",
                        lambda checkpoint: [scheduler.ScrapeTask("KaylaDay", "Kayla Day", "F")])

    assert CliRunner().invoke(run_scraper.main, ["--mode", "incremental"]).exit_code == 1

    after = Checkpoint(path)
    try:
        assert after.get_etag("KaylaDay") == 'W/"abc-gzip"'
    finally:
        after.close()
