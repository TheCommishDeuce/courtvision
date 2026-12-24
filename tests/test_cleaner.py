"""Missing text stays missing however often a row is cleaned; surfaces get one name each in the database."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from pipeline.loader import write_master_parquet, write_player_parquet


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


def test_the_database_has_one_name_per_surface_and_the_scraped_file_keeps_the_label(tmp_path: Path) -> None:
    labels = ["Hard", "IHard", "Clay", "IClay", "clay", "carpet", "Grass", "Wood", "", None]
    df = pd.DataFrame({
        "date": "2025-11-09", "tour": "M", "round": "F", "score": "6-4 6-4", "surface": labels,
        "winner_name": "A B", "loser_name": "C D", "level": "M", "winner_rank": 1, "loser_rank": 2,
    })
    write_player_parquet(df, tmp_path / "player.parquet")
    scraped = pd.read_parquet(tmp_path / "player.parquet")
    assert scraped["surface"].tolist() == labels

    write_master_parquet(scraped, tmp_path)
    stored = pd.read_parquet(tmp_path / "matches.parquet")["surface"]
    assert stored.tolist() == ["Hard", "Hard", "Clay", "Clay", "Clay", "Carpet", "Grass", "Wood", "", None]
