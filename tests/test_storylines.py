"""Home-page storylines rotate once a day, not on every request."""
from __future__ import annotations

import inspect
import re
from datetime import date
from pathlib import Path

import pandas as pd
import pytest

from db.queries import leaders, meta

_COLUMNS = [
    "wins", "win_pct", "tb_won", "upset_wins", "comebacks", "total_aces", "ace_pct",
    "first_win_pct", "bp_saved_pct", "first_return_win_pct", "bp_converted_pct", "streak_length",
]


@pytest.fixture(autouse=True)
def fake_leaders(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every source returns the same 20 players with distinct positive values."""
    df = pd.DataFrame({"player_name": [f"Player {i}" for i in range(20)]})
    for j, col in enumerate(_COLUMNS):
        df[col] = [float((i * 7 + j * 3) % 20 + 1) for i in range(20)]

    def source(*_args, **_kwargs) -> pd.DataFrame:
        return df

    for name in ("q_leaders_activity_combined", "q_leaders_serve", "q_leaders_return", "q_leaders_streaks"):
        monkeypatch.setattr(meta, name, source)


def _pick(day: date) -> list[tuple[str, str, str]]:
    return [(s["type"], s["tour"], s["player_name"]) for s in meta.q_storylines(None, limit=4, today=day)]


def test_same_day_gives_the_same_cards() -> None:
    day = date(2026, 9, 30)
    assert _pick(day) == _pick(day)
    assert len(_pick(day)) == 4


def test_cards_change_across_days() -> None:
    picks = {tuple(_pick(date(2026, 9, d))) for d in range(1, 8)}
    assert len(picks) > 1


def test_links_point_at_the_season_of_the_given_day() -> None:
    story = meta.q_storylines(None, limit=1, today=date(2025, 3, 1))[0]
    assert "y0=2025&y1=2025" in story["link"]


def test_cards_use_the_minimums_of_the_boards_they_link_to(monkeypatch: pytest.MonkeyPatch) -> None:
    """A card must never name a player its own Records board leaves out."""
    constants = (Path(__file__).parents[1] / "frontend/src/lib/constants.ts").read_text()

    def board_minimum(name: str) -> int:
        match = re.search(rf"{name} = (\d+)", constants)
        assert match, f"{name} not found in constants.ts"
        return int(match[1])

    expected = {
        "q_leaders_activity_combined": board_minimum("MIN_COUNT_MATCHES"),
        "q_leaders_serve": board_minimum("MIN_RATE_MATCHES"),
        "q_leaders_return": board_minimum("MIN_RATE_MATCHES"),
    }
    used: dict[str, int] = {}

    def spy(name: str):
        signature = inspect.signature(getattr(leaders, name))
        fake = getattr(meta, name)

        def call(*args, **kwargs) -> pd.DataFrame:
            used[name] = signature.bind(*args, **kwargs).arguments["min_matches"]
            return fake()

        return call

    for name in expected:
        monkeypatch.setattr(meta, name, spy(name))

    meta.q_storylines(None, limit=len(meta._STORY_STATS), today=date(2026, 9, 30))
    assert used == expected
