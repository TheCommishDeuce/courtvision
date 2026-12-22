"""Retirements that Tennis Abstract stores without RET do not count as completed matches."""
from __future__ import annotations

import pandas as pd
import pytest

from pipeline.enricher import add_derived_columns, mark_retirement


@pytest.mark.parametrize("score, marked", [
    ("6-3 2-0", "6-3 2-0 RET"),               
    ("4-6 7-6(6) 3-0", "4-6 7-6(6) 3-0 RET"),
    ("6-1 0-0", "6-1 RET"),                     # as Tennis Abstract writes it once corrected
    ("4-1", "4-1 RET"),
    ("6-1 6-5", "6-1 6-5 RET"),
])
def test_an_unfinished_score_is_a_retirement(score: str, marked: str) -> None:
    assert mark_retirement(score) == marked
    assert mark_retirement(marked) == marked


@pytest.mark.parametrize("score", [
    "6-4 7-5", "4-6 7-6(5) 6-0", "7-6(3) 6-7(2) 7-6(9)",
    "4-2 4-0 4-0", "4-1 4-2",                   # short sets, in the 2000s and at the Next Gen Finals
    "4-0 4-2 3-4(4) 4-2",
    "6-3 3-6 10-6", "6-3 3-6 [10-6]",           # match tiebreak
    "6-4 4-6 9-7", "8-6", "6-4 3-6 6-3 6-2",
    "6-2",                                      # one full set: retirement or missing data, unknown
    "6-4 6-2 1-0",                              # already won in two, or best of five: unknown
    "6-3 2-0 RET", "2-2 30-0 RET", "6-7 2-1 DEF", "W/O", "", None, float("nan"),
])
def test_other_scores_are_left_alone(score) -> None:
    result = mark_retirement(score)
    assert result is score or result == score


def test_the_match_stops_counting_as_complete() -> None:
    df = add_derived_columns(pd.DataFrame({
        "date": pd.to_datetime(["2024-03-04", "2024-03-04", "1975-03-04"]), "tour": "M", "level": "15",
        "score": ["6-3 2-0", "6-3 6-0", "6-3 2-0"], "winner_rank": 1, "loser_rank": 2,
    }))
    assert df["score"].tolist() == ["6-3 2-0 RET", "6-3 6-0", "6-3 2-0"]   # nothing before 2000
    assert df["is_retirement"].tolist() == [True, False, False]
    assert df["is_complete"].tolist() == [False, True, True]
    assert df["num_sets"].tolist() == [2, 2, 2]
