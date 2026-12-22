"""Derived columns — reverse-engineered from tennis_cleaned.parquet schema."""
import re
import pandas as pd

LEVEL_NAME_MAP = {
    'G':    'Grand Slam',
    'M':    'Masters 1000',
    'A':    'ATP 250/500',     # covers ATP 250 + ATP 500
    'C':    'Challenger',
    'F':    'Tour Finals',     # year-end tour championships
    'S':    'ITF',             # ATP satellite/ITF (merged with numeric ITF codes)
    'D':    'Davis Cup',       # overridden to 'BJK Cup' for WTA below
    'T':    'Team',
    'O':    'Olympics',
    'Q':    'Qualifying',      # stand-alone qualifying event with no main-draw parent that year
    # WTA main tour (modern + historical, merged into equivalent tiers)
    'PM':   'Masters 1000',    # WTA Premier Mandatory → Masters 1000 equivalent
    'P':    'WTA 500',         # WTA Premier → WTA 500 equivalent
    'I':    'WTA 250',         # WTA International → WTA 250 equivalent
    'T1':   'Masters 1000',    # WTA Tier I (pre-2009) → Masters 1000 equivalent
    'T2':   'WTA 500',         # WTA Tier II → WTA 500 equivalent
    'T3':   'WTA 250',         # WTA Tier III → WTA 250 equivalent
    'T4':   'WTA 250',         # WTA Tier IV → WTA 250 equivalent
    'T5':   'WTA 250',         # WTA Tier V → WTA 250 equivalent
    'W':    'WTA',             # WTA world-series (pre-tier era, ~WTA 1000 level)
    # WTA misc
    'CH':   'Challenger',      # WTA Challenger (older code)
    'CC':   'ITF',             # WTA circuit events
    # ITF levels (prize money tiers — both tours)
    '10':   'ITF', '15': 'ITF', '25': 'ITF',
    '35':   'ITF', '35+H': 'ITF', '40': 'ITF',
    '50':   'ITF', '50+H': 'ITF', '60': 'ITF',
    '75':   'ITF', '80': 'ITF', '100': 'ITF',
    '125':  'Challenger',      # WTA 125K events
}

# Regex: one set token like "6-4" or "7-6(5)"
_SET_RE = re.compile(r'\d+[-–−—]\d+(?:\s*\(\d+\))?')

# Set tokens and nothing else: no RET, W/O, DEF or match tiebreak in brackets
_PLAIN_SCORE_RE = re.compile(r'\d+-\d+(?:\(\d+\))?(?: \d+-\d+(?:\(\d+\))?)*')

# Retirement / walkover / default markers
_RET_RE = re.compile(r'\bRET\b', re.IGNORECASE)
_WO_RE = re.compile(r'\bW/O\b|\bDEF\b|\bDef\b', re.IGNORECASE)


def _count_sets(score: str) -> int:
    if not isinstance(score, str):
        return 0
    tokens = _SET_RE.findall(score)
    return len(tokens)


def _has_tiebreak(score: str) -> bool:
    if not isinstance(score, str):
        return False
    return bool(re.search(r'7[-–−—]6', score))


def mark_retirement(score):
    """
    ``6-3 2-0`` → ``6-3 2-0 RET``, ``6-1 0-0`` → ``6-1 RET``.

    Tennis Abstract sometimes leaves RET off a retirement, mostly at ITF events.
    Only a score that cannot be a finished match is changed: every set but the
    last is complete, the last is not, and nobody has won two sets. Anything
    unusual (short sets, pro sets, match tiebreaks) is returned as it is.
    """
    if not isinstance(score, str) or not _PLAIN_SCORE_RE.fullmatch(score):
        return score
    sets = score.split()
    played = sets[:-1] if sets[-1] == '0-0' else sets
    games = [tuple(int(n) for n in re.match(r'(\d+)-(\d+)', s).groups()) for s in played]
    last_unfinished = played is not sets or bool(games) and (
        max(games[-1]) < 6 or games[-1] in ((6, 5), (5, 6), (6, 6)))
    done = games if played is not sets else games[:-1]
    if not games or not last_unfinished:
        return score
    if not all((max(g) == 6 and min(g) <= 4) or (max(g) == 7 and min(g) >= 5) for g in done):
        return score
    won = sum(a > b for a, b in done)
    if max(won, len(done) - won) >= 2:
        return score
    return ' '.join(played + ['RET'])


def add_derived_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Add all derived columns to a cleaned DataFrame."""
    df = df.copy()

    # level_name
    df['level_name'] = df['level'].map(LEVEL_NAME_MAP).fillna(df['level'])
    # WTA-specific override: D = BJK Cup/Fed Cup (not Davis Cup)
    if 'tour' in df.columns:
        df.loc[(df['level'] == 'D') & (df['tour'] == 'F'), 'level_name'] = 'BJK Cup'

    # year
    if 'date' in df.columns:
        df['year'] = pd.to_datetime(df['date'], errors='coerce').dt.year

    # Retirements without RET would count as completed matches. Earlier scores
    # follow too many formats to tell.
    if 'year' in df.columns and 'score' in df.columns:
        modern = df['year'] >= 2000
        df.loc[modern, 'score'] = df.loc[modern, 'score'].map(
            {s: mark_retirement(s) for s in df.loc[modern, 'score'].dropna().unique()})

    # Dash class: ASCII hyphen, en-dash, minus sign, em-dash. Literal characters
    # (not \uXXXX escapes) because pandas routes these regexes through pyarrow's
    # RE2 engine, which rejects \uXXXX syntax.
    _DASH = "[-–−—]"

    # num_sets — vectorized count of set tokens (e.g. "6-4", "7-6(5)")
    df['num_sets'] = df['score'].fillna('').str.count(
        r'\d+' + _DASH + r'\d+(?:\s*\(\d+\))?'
    ).astype('Int64')

    # is_retirement / is_walkover
    score_str = df['score'].fillna('')
    df['is_retirement'] = score_str.str.contains(r'\bRET\b', case=False, regex=True, na=False)
    df['is_walkover'] = score_str.str.contains(r'\bW/O\b|\bDEF\b', case=False, regex=True, na=False)

    # is_complete: has at least one set and is not retirement or walkover
    df['is_complete'] = (~df['is_retirement']) & (~df['is_walkover']) & (df['num_sets'].fillna(0) > 0)

    # A match winner can lose its only tiebreak: recognize both orientations.
    df['had_tiebreak'] = df['score'].fillna('').str.contains(
        r'\b(?:7' + _DASH + r'6|6' + _DASH + r'7)\b', na=False
    )

    # rank_diff and is_upset
    if 'winner_rank' in df.columns and 'loser_rank' in df.columns:
        winner_r = pd.to_numeric(df['winner_rank'], errors='coerce')
        loser_r = pd.to_numeric(df['loser_rank'], errors='coerce')
        df['rank_diff'] = (winner_r - loser_r).abs()
        df['is_upset'] = winner_r > loser_r
    else:
        df['rank_diff'] = float('nan')
        df['is_upset'] = False

    return df
