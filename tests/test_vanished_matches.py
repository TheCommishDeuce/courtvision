"""A player page that lost matches must not take them out of the stored file."""
from __future__ import annotations

import asyncio
from pathlib import Path

import pandas as pd

from pipeline.deduplicator import keep_vanished_matches

ME = "Skander Mansouri"


def _rows(*rows: tuple) -> pd.DataFrame:
    """(date, round, winner, loser, score)"""
    return pd.DataFrame(rows, columns=["date", "round", "winner_name", "loser_name", "score"]).assign(
        date=lambda d: pd.to_datetime(d["date"]))


def _left(stored: pd.DataFrame, fresh: pd.DataFrame) -> list[tuple]:
    df = keep_vanished_matches(stored, fresh, {ME, "SkanderMansouri"})
    return sorted(zip(df["round"], df["winner_name"], df["loser_name"], df["score"]))


def test_matches_the_page_lost_stay_and_blank_opponents_are_not_taken() -> None:
    stored = _rows(("2020-01-13", "R32", ME, "Bart Stevens", "0-6 6-4 7-6(2)"),
                   ("2020-01-13", "QF", "Jesper De Jong", ME, "6-1 6-1"),
                   ("2020-01-13", "R16", ME, "Colin Sinclair", "6-3 6-4"))
    fresh = _rows(("2020-01-13", "R32", ME, "", "0-6 6-4 7-6(2)"),
                  ("2020-01-13", "R16", ME, "Colin Sinclair", "6-3 6-4"),
                  ("2026-01-12", "R32", ME, "Omni Kumar", "6-0 6-0"))
    assert _left(stored, fresh) == [
        ("QF", "Jesper De Jong", ME, "6-1 6-1"),
        ("R16", ME, "Colin Sinclair", "6-3 6-4"),
        ("R32", ME, "Bart Stevens", "0-6 6-4 7-6(2)"),
        ("R32", ME, "Omni Kumar", "6-0 6-0"),
    ]


def test_corrections_on_the_page_replace_the_stored_match() -> None:
    stored = _rows(("2023-04-03", "R32", ME, "Zaara Omar", "6-2 6-1"),       # round
                   ("2023-04-10", "R16", ME, "Moez Chargui", "7-5 6-3"),     # name
                   ("2023-04-17", "SF", "Omni Kumar", ME, "6-2 2-0"),        # score
                   ("2023-04-24", "F", ME, "Lilian Breut", "6-4 6-4"))       # date
    fresh = _rows(("2023-04-03", "Q1", ME, "Zaara Omar", "6-2 6-1"),
                  ("2023-04-10", "R16", ME, "Moez Echargui", "7-5 6-3"),
                  ("2023-04-17", "SF", "Omni Kumar", ME, "6-2 2-6 RET"),
                  ("2023-05-01", "F", ME, "Lilian Breut", "6-4 6-4"))
    assert _left(stored, fresh) == _left(fresh.iloc[:0], fresh)


def test_a_rematch_and_equal_round_robin_scores_are_separate_matches() -> None:
    stored = _rows(("2023-04-03", "R32", ME, "Omni Kumar", "6-4 6-4"), ("2023-05-08", "RR", ME, "Bart Stevens", "6-3 6-3"))
    fresh = _rows(("2023-07-03", "R32", ME, "Omni Kumar", "6-4 6-4"), ("2023-05-08", "RR", ME, "Perry Gregg", "6-3 6-3"))
    assert len(_left(stored, fresh)) == 4


def test_a_scrape_keeps_the_stored_matches_its_page_lacks(monkeypatch, tmp_path: Path) -> None:
    import scraper.runner as runner
    from scraper.checkpoint import Checkpoint
    from scraper.scheduler import ScrapeTask

    def scrape(*rows: tuple) -> dict:
        monkeypatch.setattr(runner, "matches_to_dataframe", lambda raw, name: _rows(*rows).assign(
            tournament="M15 Monastir", surface="Hard", level="15"))
        return asyncio.run(runner._scrape_one(ScrapeTask("SkanderMansouri", ME, "M"), Fetcher(), checkpoint))

    class Fetcher:
        async def get(self, url):
            return 200, ""

    monkeypatch.setattr(runner, "PARQUET_ATP", tmp_path)
    monkeypatch.setattr(runner, "extract_matchmx_atp", lambda html: [[]])
    checkpoint = Checkpoint(tmp_path / "checkpoint.db")
    lost, still = ("2020-01-13", "QF", "Jesper De Jong", ME, "6-1 6-1"), ("2020-01-13", "R16", ME, "Omni Kumar", "6-3 6-4")
    assert scrape(lost, still)["kept"] == 0
    result = scrape(still, ("2026-01-12", "R32", ME, "Bart Stevens", "6-0 6-0"))
    checkpoint.close()

    assert (result["status"], result["kept"], result["match_count"]) == ("done", 1, 3)
    stored = pd.read_parquet(tmp_path / "SkanderMansouri.parquet")
    assert sorted(stored["round"]) == ["QF", "R16", "R32"] and stored["unique_match_key"].is_unique
