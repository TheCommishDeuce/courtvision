"""Match rows built from tournament pages: recovered counts, needs, and merging in the pipeline.

Expected counts are the ones Tennis Abstract's player pages give for the same
matches (from the project database), not output of the code under test.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date
from pathlib import Path

import pandas as pd
import pytest

from pipeline.deduplicator import merge_all_tours_from_parquets
from pipeline.loader import write_player_parquet
from scraper.checkpoint import Checkpoint
from scraper.event_rows import (
    NEED_CHALLENGER_DFS, NEED_COUNTS, NEED_NOTHING, NEED_ROW, NEED_TOUR_DFS,
    History, classify, event_rows, load_history, write_events,
)
from scraper.event_stats import PrintedServe, _parse_score, recover_counts
from scraper.events import Event, EventMatch, EventPlayer, SeasonEvent, parse_event

FIXTURES = Path(__file__).parent / "fixtures"
TOUR = History(events={("F", "wuhan"): ("PM", "Hard"), ("M", "shanghaimasters"): ("M", "Hard")})


def _event(name: str) -> Event:
    return parse_event((FIXTURES / f"ta_tourney_{name}.html").read_text(encoding="utf-8"))


def _counts(row: pd.Series, side: str) -> tuple[int, ...]:
    return tuple(int(row[f"{side}_{c}"]) for c in ("pts", "aces", "firsts", "fwon", "swon"))


# ---------------------------------------------------------------------------
# Counts
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("page, tour, winner, loser, winner_counts, loser_counts", [
    ("atp_shanghai_2026", "M", "Alejandro Davidovich Fokina", "Rafael Jodar",
     (110, 6, 83, 53, 14), (103, 12, 74, 52, 13)),
    ("atp_shanghai_2026", "M", "Alejandro Davidovich Fokina", "Alexander Zverev",
     (83, 5, 68, 58, 6), (95, 18, 71, 52, 11)),
    ("atp_shanghai_2026", "M", "Rafael Jodar", "Daniil Medvedev", (84, 6, 58, 38, 12), (50, 3, 28, 18, 9)),
    ("wta_limoges_2026", "F", "Lisa Pigato", "Aneta Laboutkova", (99, 3, 71, 46, 16), (86, 6, 50, 35, 16)),
    ("wta_limoges_2026", "F", "Aneta Kladivova", "Berfu Cengiz", (63, 0, 40, 30, 10), (44, 1, 28, 17, 6)),
    ("wta_limoges_2026", "F", "Aneta Kladivova", "Min Liu", (62, 0, 40, 28, 9), (64, 1, 38, 19, 12)),
])
def test_counts_recovered_from_a_page_equal_the_player_pages_counts(
        page: str, tour: str, winner: str, loser: str, winner_counts: tuple, loser_counts: tuple) -> None:
    df, _ = event_rows(_event(page), tour, "2026-01-05", "Hard", TOUR)
    (row,) = [r for _, r in df.iterrows() if (r.winner_name, r.loser_name) == (winner, loser)]
    assert _counts(row, "winner") == winner_counts
    assert _counts(row, "loser") == loser_counts


def test_service_games_follow_from_score_and_breaks() -> None:
    # 7-5 7-5: 14 games won with 6 breaks made and 4 suffered.
    found = recover_counts("7-5 7-5", "1.1550", PrintedServe("0.0000", "0.5968", "0.5676", "0.6000", 2, 6),
                           PrintedServe("0.0312", "0.6719", "0.5581", "0.4286", 3, 9))
    assert (found.winner_games, found.loser_games) == (12, 12)
    assert found.reliable


def test_a_tiebreak_is_not_a_service_game_in_short_sets_either() -> None:
    # Next Gen Finals 2026 final and a standard set: games won without the tiebreaks.
    assert _parse_score("4-0 4-2 3-4(4) 4-2")[:2] == (15, 7)
    assert _parse_score("7-6(5) 6-3")[:2] == (12, 9)
    assert _parse_score("6-7 7-5")[:2] == (13, 11)


def test_statistics_that_cannot_belong_to_the_score_are_not_guessed() -> None:
    serve = PrintedServe("0.0000", "0.5968", "0.5676", "0.6000", 2, 6)
    assert recover_counts("6-0 6-0", "1.1550", serve, PrintedServe("0.0312", "0.6719", "0.5581", "0.4286", 9, 9)) is None
    assert recover_counts("W/O", None, serve, serve) is None


def test_statistics_that_break_the_serving_order_are_not_used() -> None:
    # Emma Navarro d. Elena Gabriela Ruse, Dubai 2026. The break points give 12 and 10 service
    # games in a 6-4 7-5 match. The player page has 56 serve points for the winner;
    # taking the 12 games at face value gave 112.
    winner = PrintedServe("0.0000", "0.7143", "0.6750", "0.5000", 1, 3)
    loser = PrintedServe("0.0645", "0.5968", "0.5676", "0.5200", 5, 8)
    assert recover_counts("6-4 7-5", "1.2043", winner, loser) is None


# ---------------------------------------------------------------------------
# Rows and needs
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("name, tour, expected", [
    ("M25 Antalya", "M", ("M25 Antalya", "25", None)),
    ("W50+H Pazardzhik", "F", ("W50+H Pazardzhik", "50", None)),
    ("Noumea Challenger", "M", ("Noumea CH", "C", None)),
    ("Oeiras 125 Outdoor 2", "F", ("Oeiras 125 Outdoor 2", "C", None)),
    ("Wuhan", "F", ("Wuhan", "PM", "Hard")),
    ("Wuhan", "M", ("Wuhan", None, None)),
])
def test_events_are_named_and_graded_as_player_pages_do(name: str, tour: str, expected: tuple) -> None:
    assert classify(name, tour, TOUR) == expected


def test_only_tour_and_challenger_matches_are_chased_for_double_faults() -> None:
    needs = event_rows(_event("atp_shanghai_2026"), "M", "2026-10-07", "Hard", TOUR)[1]
    assert set(needs) == {NEED_TOUR_DFS, NEED_NOTHING}   # nothing for the walkover
    itf, needs = event_rows(_event("wta_itf_lima_2026"), "F", "2026-12-07", "Clay", TOUR)
    assert set(needs) == {NEED_NOTHING}
    assert "winner_dfs" not in itf.columns   # unknown, never zero
    challenger = _event("atp_shanghai_2026")
    challenger.name = "Antofagasta Challenger"
    assert NEED_CHALLENGER_DFS in event_rows(challenger, "M", "2026-10-05", "Clay", TOUR)[1]


def test_an_event_without_a_date_or_level_is_left_to_player_pages() -> None:
    event = _event("atp_shanghai_2026")
    for start, known in ((None, TOUR), ("2026-10-07", History())):
        df, needs = event_rows(event, "M", start, "Hard", known)
        assert df.empty
        assert needs == [NEED_ROW] * len(event.matches)


def test_unreliable_counts_are_left_empty_and_missing_statistics_are_not_chased() -> None:
    a, b = EventPlayer("1", "A-B", "A B"), EventPlayer("2", "C-D", "C D")
    odd = PrintedServe("0.0000", "0.5000", "0.5000", "0.5000", 0, 0)
    event = Event(2026, "Wuhan", [EventMatch("F", a, b, "6-4 6-4", 5, 9, 80, "9.9900", odd, odd),
                                  EventMatch("SF", a, b, "6-4 6-4", 5, 9, 80)])
    df, needs = event_rows(event, "F", "2026-10-12", "Hard", TOUR)
    assert needs == [NEED_COUNTS, NEED_NOTHING]
    assert "winner_pts" not in df.columns or df["winner_pts"].isna().all()
    assert df["score"].tolist() == ["6-4 6-4"] * 2


def test_matches_the_database_already_has_in_full_need_nothing(tmp_path: Path) -> None:
    event = _event("atp_shanghai_2026")
    final, other = event.matches[:2]
    master = tmp_path / "matches.parquet"
    pd.DataFrame([
        {"tour": "M", "tournament": "Shanghai Masters", "level": "M", "surface": "Hard",
         "date": pd.Timestamp("2026-10-07"), "round": m.round, "score": m.score,
         "winner_name": m.winner.name, "loser_name": m.loser.name, "winner_dfs": dfs}
        for m, dfs in ((final, 3.0), (other, None))
    ]).to_parquet(master)
    known = load_history(master)
    assert known.events == {("M", "shanghaimasters"): ("M", "Hard")}

    checkpoint = Checkpoint(tmp_path / "checkpoint.db")
    try:
        checkpoint.register_event("2026-5014", "M", "2026-10-07", "Hard")
        checkpoint.record_event("2026-5014", "M", event)
        assert write_events(checkpoint, [("2026-5014", "M", event)], tmp_path / "events", known) == len(event.matches)
        assert [p.name for p in (tmp_path / "events").iterdir()] == ["M-2026-5014.parquet"]
        wanted = {(m["round"], m["winner_name"]) for m in checkpoint.uncovered_matches(date(2026, 10, 20))}
    finally:
        checkpoint.close()
    assert (final.round, final.winner.name) not in wanted
    assert (other.round, other.winner.name) in wanted


@pytest.mark.parametrize("change, stored", [
    ({}, True),
    ({"winner": "Khumoyun Sultanov"}, True),                  # one player spelled differently
    ({"start_date": "2026-01-29"}, True),                     # dated differently
    ({"score": "6-4 2-0"}, True),                             # a retirement, not marked on season pages
    ({"score": "6-4 6-3"}, False),
    ({"start_date": "2026-03-02"}, False),                    # the same final at another event
    ({"tour": "F"}, False),
])
def test_a_season_page_event_is_stored_if_its_final_is(tmp_path: Path, change: dict, stored: bool) -> None:
    listed = SeasonEvent("2026-M-ITF-KUW-2026-003", "M", "M15 Zahra", "2026-01-26", "Hard",
                         "Khumoun Sultanov", "Luca Staeheli", "6-4 6-2")
    master = tmp_path / "matches.parquet"
    pd.DataFrame([{
        "tour": "M", "tournament": "M15 Zahra", "level": "15", "surface": "Hard", "date": pd.Timestamp("2026-01-26"),
        "round": "F", "score": "6-4 2-0 RET" if change.get("score") == "6-4 2-0" else "6-4 6-2",
        "winner_name": "Khumoun Sultanov", "loser_name": "Luca Staeheli", "winner_dfs": None,
    }]).to_parquet(master)
    assert load_history(master).has_final(replace(listed, **change)) is stored


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------

def _row(**over) -> dict:
    return {"date": "2026-04-06", "tournament": "Madrid", "surface": "Clay", "level": "PM", "round": "F",
            "score": "6-4 6-4", "winner_name": "Iga Swiatek", "loser_name": "Coco Gauff", "tour": "F",
            "winner_pts": 60, "winner_dfs": 2} | over


def _merge(tmp_path: Path, player: list[dict], event: list[dict]) -> pd.DataFrame:
    (tmp_path / "atp").mkdir()
    write_player_parquet(pd.DataFrame(player), tmp_path / "wta" / "IgaSwiatek.parquet")
    write_player_parquet(pd.DataFrame(event).drop(columns="winner_dfs"), tmp_path / "events" / "2026-1.parquet")
    return merge_all_tours_from_parquets(tmp_path / "atp", tmp_path / "wta", events_dir=tmp_path / "events")


@pytest.mark.parametrize("event_copy", [
    {},
    {"loser_name": "Coco  Gauff"},           # spacing, as event pages sometimes print
    {"loser_name": "Coco Gauff'"},           # punctuation the match key does not ignore
    {"date": "2026-04-08"},                  # dated differently, same score
    {"loser_name": "Cori Gauff"},            # one player spelled differently, all else equal
])
def test_a_player_page_row_replaces_the_event_page_row(tmp_path: Path, event_copy: dict) -> None:
    df = _merge(tmp_path, [_row()], [_row(**event_copy, winner_pts=61)])
    assert len(df) == 1
    assert (df.iloc[0]["winner_pts"], df.iloc[0]["winner_dfs"]) == (60, 2)


def test_event_page_rows_add_matches_no_player_page_has(tmp_path: Path) -> None:
    rematch = _row(date="2026-04-13", tournament="Rome", score="7-5 6-1")
    df = _merge(tmp_path, [_row()], [_row(), rematch, _row(round="SF", loser_name="Elena Rybakina")])
    assert len(df) == 3
    assert "_from_event" not in df.columns


def test_statistics_and_duration_missing_from_a_player_page_come_from_the_event_page(tmp_path: Path) -> None:
    bare = _row(winner_pts=None, winner_dfs=None, score="6-4 2-0", tournament="W15 Lima", level="15")
    sf, qf = {"round": "SF", "loser_name": "Elena Rybakina"}, {"round": "QF", "loser_name": "Jessica Pegula"}
    df = _merge(
        tmp_path,
        [bare, _row(**sf, winner_pts=None, winner_dfs=None), _row(**qf, time=90)],
        [bare | {"score": "6-4 2-0 RET", "winner_pts": 61, "time": 71},    # the same score, marked
         _row(**sf, score="7-5 6-0", winner_pts=70),                       # another score: not trusted
         _row(**qf, winner_pts=99, time=95)],                              # has its own
    ).set_index("round")
    assert len(df) == 3
    assert (df.loc["F", "winner_pts"], df.loc["F", "time"]) == (61, 71)
    assert pd.isna(df.loc["F", "winner_dfs"])   # unknown, never zero
    assert pd.isna(df.loc["SF", "winner_pts"])
    assert (df.loc["QF", "winner_pts"], df.loc["QF", "time"]) == (60, 90)


def test_round_robin_matches_with_one_player_in_common_are_different_matches(tmp_path: Path) -> None:
    df = _merge(tmp_path, [_row(round="RR")], [_row(round="RR", loser_name="Elena Rybakina")])
    assert len(df) == 2


def test_a_level_is_not_taken_from_an_edition_long_ago(tmp_path: Path) -> None:
    master = tmp_path / "matches.parquet"
    pd.DataFrame([
        _row(tour="M", tournament="Old Town", level="A", date=pd.Timestamp("1988-05-02")),
        _row(tour="M", tournament="New Town", level="A", date=pd.Timestamp("2025-05-05")),
        _row(tour="M", tournament="Paris Masters", level="M", date=pd.Timestamp("2025-10-27")),
    ]).to_parquet(master)
    known = load_history(master)
    assert classify("Old Town", "M", known)[1] is None
    assert classify("New Town", "M", known)[1] == "A"
    assert classify("Paris", "M", known)[:2] == ("Paris Masters", "M")   # as the site's event pages name it
    assert classify("M25+H Kassel", "M", known)[:2] == ("M25+H Kassel", "25")
