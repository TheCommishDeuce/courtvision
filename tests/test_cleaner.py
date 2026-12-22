"""clean_dtypes keeps missing text missing, however often a row passes through it."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from pipeline.loader import write_player_parquet


def test_missing_text_survives_a_second_pass_through_parquet(tmp_path: Path) -> None:
    df = pd.DataFrame({
        "date": ["2026-12-07"] * 3, "tour": "M", "round": "F", "score": ["6-4 6-4", None, float("nan")],
        "surface": ["Hard", None, ""], "winner_name": "A B", "loser_name": "C D",
        "level": "M", "winner_rank": 1, "loser_rank": 2,
    })
    for name in ("first", "second"):   # the scraper writes once, the pipeline again
        write_player_parquet(df, tmp_path / f"{name}.parquet")
        df = pd.read_parquet(tmp_path / f"{name}.parquet")

    assert df["score"].isna().tolist() == [False, True, True]
    assert df["surface"].isna().tolist() == [False, True, False]
    assert not df[["score", "surface"]].isin(["None", "nan", "<NA>"]).any().any()
