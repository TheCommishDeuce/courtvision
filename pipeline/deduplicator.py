"""Merge per-player CSVs and deduplicate on unique_match_key."""
import re
import logging
from pathlib import Path

import numpy as np
import pandas as pd
from tqdm import tqdm

from pipeline.tournaments import canonicalize_tournaments

logger = logging.getLogger(__name__)

CSV_COLUMNS_ORDER = [
    'matchid', 'date', 'tournament', 'surface', 'level', 'round', 'score', 'time',
    'winner_name', 'loser_name',
    'winner_rank', 'winner_aces', 'winner_dfs', 'winner_pts', 'winner_firsts',
    'winner_fwon', 'winner_swon', 'winner_games', 'winner_saved', 'winner_chances',
    'winner_tb_won', 'winner_tb_lost',
    'loser_aces', 'loser_dfs', 'loser_pts', 'loser_firsts',
    'loser_fwon', 'loser_swon', 'loser_games', 'loser_saved', 'loser_chances',
    'loser_tb_won', 'loser_tb_lost',
    'loser_rank',
]


def make_unique_key(row) -> str:
    """
    Canonical unique key: date + round + winner_name + loser_name,
    with all spaces and hyphens stripped, lowercased.

    Lowercased because the same player reaches us spelled differently: their
    own page's name comes from the rankings/reference list ("John Mcenroe"),
    while opponents' pages spell it Tennis Abstract's way ("John McEnroe").
    A case-sensitive key kept both copies of every match between them.
    """
    parts = [
        str(row.get('date', '') or ''),
        str(row.get('round', '') or ''),
        str(row.get('winner_name', '') or ''),
        str(row.get('loser_name', '') or ''),
    ]
    combined = ''.join(parts)
    return re.sub(r'[\s\-]', '', combined).lower()


def _make_unique_key_vectorized(df: pd.DataFrame) -> pd.Series:
    """Vectorized version of make_unique_key for DataFrames."""
    combined = (
        df['date'].astype(str).str.replace(r'[\s\-]', '', regex=True) +
        df['round'].fillna('').astype(str).str.replace(r'[\s\-]', '', regex=True) +
        df['winner_name'].fillna('').astype(str).str.replace(r'[\s\-]', '', regex=True) +
        df['loser_name'].fillna('').astype(str).str.replace(r'[\s\-]', '', regex=True)
    )
    return combined.str.replace(r'\s', '', regex=True).str.lower()


def _fold_name(names: pd.Series) -> pd.Series:
    """The identity a name contributes to unique_match_key: no spaces/hyphens, lowercased."""
    return names.astype(str).str.replace(r'[\s\-]', '', regex=True).str.lower()


def canonicalize_names(df: pd.DataFrame, preferred_names=()) -> pd.DataFrame:
    """
    Collapse spellings of one player onto a single display name.

    Spellings are the same player when they fold to the same key identity
    (so "Juan Martin Del Potro", "Juan Martin del Potro" and the url slug
    "JuanMartinDelPotro" all group together). Within a group the winner is,
    in order: a spelling in `preferred_names` (the players reference table,
    which API queries join on by exact name), one containing a space (never a
    url slug), then the most frequent.
    """
    occurrences = pd.concat([df['winner_name'], df['loser_name']]).dropna()
    counts = occurrences.value_counts()
    if counts.empty:
        return df

    spellings = pd.DataFrame({'name': counts.index.astype(str), 'n': counts.to_numpy()})
    spellings['fold'] = _fold_name(spellings['name'])
    variants = spellings[spellings.duplicated('fold', keep=False)]
    if variants.empty:
        return df

    preferred = set(preferred_names)
    variants = variants.assign(
        preferred=variants['name'].isin(preferred),
        has_space=variants['name'].str.contains(' ', regex=False),
    ).sort_values(
        ['fold', 'preferred', 'has_space', 'n', 'name'],
        ascending=[True, False, False, False, True],
    )
    canonical = variants.drop_duplicates('fold').set_index('fold')['name']
    rename = {
        name: canonical[fold]
        for name, fold in zip(variants['name'], variants['fold'])
        if name != canonical[fold]
    }
    logger.info(f"Canonicalized {len(rename)} name variants across {len(canonical)} players")

    df = df.copy()
    for col in ('winner_name', 'loser_name'):
        df[col] = df[col].map(rename).fillna(df[col])
    return df


def load_player_csvs(folder: Path, tour: str) -> pd.DataFrame:
    """
    Load all per-player CSVs from a folder, add tour column, and generate
    unique_match_key. Returns deduplicated DataFrame.
    """
    csv_files = sorted(folder.glob('*.csv'))
    if not csv_files:
        logger.warning(f"No CSV files found in {folder}")
        return pd.DataFrame()

    logger.info(f"Loading {len(csv_files)} CSVs from {folder}")

    chunks = []
    total = 0

    for fp in tqdm(csv_files, desc=f"Loading {tour}"):
        try:
            chunk = pd.read_csv(fp, low_memory=False)
        except Exception as exc:
            logger.warning(f"Failed to read {fp.name}: {exc}")
            continue

        if chunk.empty:
            continue

        chunk['tour'] = tour

        # Ensure required columns exist
        for col in ['date', 'tournament', 'round', 'winner_name', 'loser_name']:
            if col not in chunk.columns:
                chunk[col] = np.nan

        # Compute keys vectorized; drop rows with no key
        chunk['unique_match_key'] = _make_unique_key_vectorized(chunk)
        chunk = chunk[chunk['unique_match_key'] != '']

        total += len(chunk)
        chunks.append(chunk)

    if not chunks:
        logger.info(f"Processed {total} rows → 0 unique matches")
        return pd.DataFrame()

    combined = pd.concat(chunks, ignore_index=True)

    # groupby().first() picks the first non-null value per column per key, which
    # replicates the original fill-missing-values behaviour without iterrows.
    before = len(combined)
    combined = (
        combined
        .groupby('unique_match_key', sort=False, as_index=False)
        .first()
    )
    logger.info(f"Processed {total} rows → {len(combined)} unique matches (from {before})")
    return combined


def merge_all_tours(
    atp_folder: Path,
    wta_folder: Path,
) -> pd.DataFrame:
    """Merge ATP and WTA player CSVs into a single deduplicated DataFrame."""
    atp_df = load_player_csvs(atp_folder, tour='M')
    wta_df = load_player_csvs(wta_folder, tour='F')

    parts = [d for d in [atp_df, wta_df] if not d.empty]
    if not parts:
        raise ValueError("No data loaded from either tour folder")

    combined = pd.concat(parts, ignore_index=True)

    # Final deduplication across tours (same match may appear in both)
    before = len(combined)
    combined = combined.drop_duplicates(subset=['unique_match_key'])
    logger.info(f"Combined dedup: {before} → {len(combined)} rows")

    return combined


def _hard_fold(names: pd.Series) -> pd.Series:
    """Letters and digits only: event pages and player pages can differ in punctuation."""
    return (
        names.astype(str).str.normalize('NFKD').str.encode('ascii', 'ignore').str.decode('ascii')
        .str.lower().str.replace(r'[^a-z0-9]', '', regex=True)
    )


def bare_score(score) -> str:
    """A score without what some copies lack: RET, tiebreak brackets, an unplayed set."""
    return re.sub(r'\s*\bRET\b|[\[\]]|\s+0-0(?=\s*(?:RET)?$)', '', str(score or '')).strip()


_SERVE_COLUMNS = [f'{side}_{stat}' for side in ('winner', 'loser')
                  for stat in ('pts', 'aces', 'dfs', 'firsts', 'fwon', 'swon', 'games', 'saved', 'chances')]


def merge_event_rows(players: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    """
    Add the matches of event pages to those of player pages.

    A match both have keeps the player page's row, which has double faults. If
    that row has no serve statistics or no duration, the event page's are
    filled in: player pages stopped showing them for 2026 ITF matches.

    unique_match_key misses a pair whose names differ in more than spacing, or
    whose dates disagree, so compare round and folded names, and accept a date
    up to two weeks off when the score is the same. With date, round and score
    equal, one player in common is enough: the pages spell a few players
    differently (Khumoun / Khumoyun Sultanov), and nobody plays two matches in
    one round, except in a round robin.
    """
    if events.empty:
        return players

    def identity(df: pd.DataFrame) -> pd.DataFrame:
        return pd.DataFrame({
            'row': df.index, 'tour': df['tour'], 'round': df['round'], 'date': pd.to_datetime(df['date']),
            'score': df['score'].map(bare_score), 'winner': _hard_fold(df['winner_name']),
            'loser': _hard_fold(df['loser_name']),
        })

    dates = pd.to_datetime(events['date'])
    near = pd.to_datetime(players['date']).between(
        dates.min() - pd.Timedelta(days=14), dates.max() + pd.Timedelta(days=14))
    ours, theirs = identity(events), identity(players[near])

    pairs = ours.merge(theirs, on=['tour', 'round', 'winner', 'loser'], suffixes=('', '_player'))
    apart = (pairs['date'] - pairs['date_player']).abs()
    pairs = pairs.assign(apart=apart)[(apart == pd.Timedelta(0)) | (
        (apart <= pd.Timedelta(days=14)) & (pairs['score'] == pairs['score_player']))]
    found = [pairs.sort_values('apart')[['row', 'row_player']]]
    for side in ('winner', 'loser'):
        on = ['tour', 'round', 'date', 'score', side]
        found.append(ours[ours['round'] != 'RR'].merge(
            theirs[['row', *on]], on=on, suffixes=('', '_player'))[['row', 'row_player']])
    same = pd.concat(found).drop_duplicates('row').drop_duplicates('row_player')

    page, stored = events.loc[same['row']], players.loc[same['row_player']]
    agree = page['score'].map(bare_score).to_numpy() == stored['score'].map(bare_score).to_numpy()
    players = players.copy()
    for columns, probe in ((_SERVE_COLUMNS, 'winner_pts'), (['time'], 'time')):
        columns = [c for c in columns if c in events.columns and c in players.columns]
        if probe not in columns:
            continue
        fill = agree & page[probe].notna().to_numpy() & stored[probe].isna().to_numpy()
        players.loc[stored.index[fill], columns] = page.loc[fill, columns].to_numpy()
        logger.info(f'{int(fill.sum())} matches got their {probe.removeprefix("winner_")} from an event page')

    superseded = pd.concat(found)['row'].unique()
    return pd.concat([players, events.drop(index=superseded)])


def has_both_names(df: pd.DataFrame) -> pd.Series:
    """False where a player's name is missing: Tennis Abstract leaves some opponents blank."""
    return (_hard_fold(df['winner_name'].fillna('')) != '') & (_hard_fold(df['loser_name'].fillna('')) != '')


def keep_vanished_matches(stored: pd.DataFrame, fresh: pd.DataFrame, own_names) -> pd.DataFrame:
    """
    The matches of a freshly read player page, plus stored ones it no longer has.

    A page can lose matches it used to show (in December 2026 many 2020 ITF
    pages lost their defeats and some opponents' names), so a match missing from
    the page stays. One the page shows differently is replaced: the same opponent
    with the same score up to two weeks off (a corrected round or date), or
    the same date and round with the same opponent or score (a corrected score
    or name). `own_names` are the spellings of the player the page belongs to.
    """
    fresh = fresh[has_both_names(fresh)]
    stored = stored[has_both_names(stored)]
    own = set(_hard_fold(pd.Series(list(own_names))))

    def identity(df: pd.DataFrame) -> pd.DataFrame:
        winner, loser = _hard_fold(df['winner_name']), _hard_fold(df['loser_name'])
        won = winner.isin(own)
        return pd.DataFrame({
            'row': df.index, 'won': won, 'opponent': loser.where(won, winner), 'round': df['round'],
            'date': pd.to_datetime(df['date']), 'score': df['score'].map(bare_score),
        })

    fresh, stored = fresh.reset_index(drop=True), stored.reset_index(drop=True)
    old, new = identity(stored), identity(fresh)
    moved = old.merge(new, on=['won', 'opponent', 'score'], suffixes=('', '_new'))
    moved = moved[(moved['date'] - moved['date_new']).abs() <= pd.Timedelta(days=14)]
    rescored = old.merge(new, on=['date', 'round', 'opponent'])
    renamed = old[old['round'] != 'RR'].merge(new, on=['date', 'round', 'won', 'score'])
    shown = set(moved['row']) | set(rescored['row_x']) | set(renamed['row_x'])
    kept = stored.drop(index=list(shown))
    if kept.empty:
        return fresh
    return pd.concat([fresh, kept[[c for c in kept.columns if c in fresh.columns]]], ignore_index=True)


def merge_all_tours_from_parquets(
    atp_dir: Path,
    wta_dir: Path,
    preferred_names=(),
    events_dir: Path | None = None,
) -> pd.DataFrame:
    """
    Load all per-player parquets written by the scraper, and the per-event
    ones in `events_dir`, which add what no player parquet has (see
    merge_event_rows). Then collapse name
    spellings (see canonicalize_names), recompute unique_match_key,
    deduplicate, collapse tournament spellings (see
    pipeline.tournaments.canonicalize_tournaments), and return a combined
    DataFrame.
    """
    files = list(atp_dir.glob('*.parquet')) + list(wta_dir.glob('*.parquet'))
    # Last, so that a player page's copy of a match is the one kept.
    event_files = sorted(events_dir.glob('*.parquet')) if events_dir else []
    if not files:
        return pd.DataFrame()

    logger.info(f"Loading {len(files)} player and {len(event_files)} event parquets from scraper output")
    dfs = []
    for fp in tqdm(files + event_files, desc="Loading parquets"):
        try:
            dfs.append(pd.read_parquet(fp).assign(_from_event=fp.parent == events_dir))
        except Exception as exc:
            logger.warning(f"Failed to read {fp.name}: {exc}")

    if not dfs:
        return pd.DataFrame()

    combined = pd.concat(dfs, ignore_index=True)
    named = has_both_names(combined)
    if not named.all():
        logger.warning(f"Skipping {int((~named).sum())} rows without both players' names")
        combined = combined[named].reset_index(drop=True)
    combined = canonicalize_names(combined, preferred_names)

    # Always recompute: keys stored in older parquets are case-sensitive, and
    # canonicalization may have changed the names they were built from.
    combined['unique_match_key'] = _make_unique_key_vectorized(combined)

    # Drop rows with no key (can't deduplicate without one)
    combined = combined[combined['unique_match_key'].notna() & (combined['unique_match_key'] != '')]

    before = len(combined)
    from_event = combined['_from_event']
    combined = merge_event_rows(
        combined[~from_event].drop_duplicates(subset=['unique_match_key']),
        combined[from_event].drop_duplicates(subset=['unique_match_key']),
    )
    logger.info(f"Parquet dedup: {before} → {len(combined)} rows, "
                f"{int(combined['_from_event'].sum())} from event pages")
    combined = combined.drop(columns='_from_event')

    # After dedup: the surviving copy of a match may carry any spelling.
    return canonicalize_tournaments(combined)


def incremental_new_keys(df: pd.DataFrame, existing_keys: set) -> pd.DataFrame:
    """Return only rows whose unique_match_key is not in existing_keys."""
    if 'unique_match_key' not in df.columns:
        df = df.copy()
        df['unique_match_key'] = _make_unique_key_vectorized(df)
    return df[~df['unique_match_key'].isin(existing_keys)].copy()
