"""Recover raw serve counts from what a tournament page prints.

``tourney.cgi`` gives, per player, the rates of aces, first serves in, first and
second serve points won (four decimals each) and break points saved as
``saved/faced``; the database stores counts. The counts can be worked out:

- Score and breaks fix each player's service games exactly: games won are own
  holds plus breaks made, so ``service games = games won - breaks made + times
  broken``.
- Few point totals reproduce all four rates, and those that do
  are far apart (57, 114, 171 ...).
- A hold takes at least four points won and a two-point margin, which bounds
  points won minus points lost; the page's dominance ratio links both players.

What is left is ranked by how likely that many points are in that many service
games. ``margin`` is the log-likelihood lead over the runner-up: below
``MIN_MARGIN`` the counts are not trustworthy and the caller should use a
player page. Double faults are not on the page and cannot be recovered.
"""
from __future__ import annotations

import functools
import math
import re
from dataclasses import dataclass
from typing import Optional

MIN_MARGIN = 3.0

_SET_RE = re.compile(r'(\d+)-(\d+)(?:\((\d+)\))?')


@dataclass(frozen=True)
class PrintedServe:
    """One player's serve cells, rates with four decimals (``'0.5970'``)."""
    ace: str
    first_in: str
    first_won: str
    second_won: str
    saved: int
    faced: int

    @property
    def broken(self) -> int:
        return self.faced - self.saved


@dataclass(frozen=True)
class ServeCounts:
    pts: int
    aces: int
    firsts: int
    fwon: int
    swon: int

    @property
    def won(self) -> int:
        return self.fwon + self.swon


@dataclass(frozen=True)
class Recovered:
    winner: ServeCounts
    loser: ServeCounts
    winner_games: int      # service games
    loser_games: int
    margin: float

    @property
    def reliable(self) -> bool:
        return self.margin >= MIN_MARGIN


def _rate(part: int, whole: int) -> str:
    return f'{part / whole:.4f}'


def _parse_score(score: str) -> tuple[int, int, int, int]:
    """(winner's games, loser's games, tiebreak points, tiebreaks), tiebreaks not counted as games."""
    won = lost = tiebreak = tiebreaks = 0
    for a, b, tb in _SET_RE.findall(score):
        a, b = int(a), int(b)
        if tb or {a, b} == {6, 7}:   # also 4-3(5), in sets to four
            a = b = min(a, b)
            tiebreaks += 1
            tiebreak += max(7, int(tb) + 2) + int(tb) if tb else 12
        won += a
        lost += b
    return won, lost, tiebreak, tiebreaks


@functools.lru_cache(maxsize=None)
def _game_length(p100: int, held: bool) -> tuple[float, float]:
    """Mean and variance of a service game's points, given who won it and P(server wins a point)."""
    p = min(max(p100, 2), 98) / 100
    if not held:
        p = 1 - p
    q = 1 - p
    dist = {4: p**4, 5: 4 * p**4 * q, 6: 10 * p**4 * q**2}
    deuce, stay = 20 * p**3 * q**3, 2 * p * q
    for k in range(40):
        dist[8 + 2 * k] = deuce * stay**k * p**2
    total = sum(dist.values())
    mean = sum(n * w for n, w in dist.items()) / total
    return mean, sum((n - mean) ** 2 * w for n, w in dist.items()) / total


def _candidates(s: PrintedServe, service_games: int, tiebreak: int, slack: int):
    """(log-likelihood, counts) for every point total that gives these rates."""
    ace, first_in, first_won, second_won = (float(x) for x in (s.ace, s.first_in, s.first_won, s.second_won))
    holds = service_games - s.broken
    tb_serves = tiebreak / 2
    room = tb_serves + 1 + slack if tiebreak else slack
    low, high = 2 * holds - 4 * s.broken - room, 4 * holds - 2 * s.broken + room

    out = []
    for pts in range(max(4 * service_games + tiebreak // 2, 1), 16 * service_games + tiebreak + 12):
        aces, firsts = round(ace * pts), round(first_in * pts)
        if _rate(aces, pts) != s.ace or _rate(firsts, pts) != s.first_in or not 0 < firsts < pts:
            continue
        fwon, swon = round(first_won * firsts), round(second_won * (pts - firsts))
        if _rate(fwon, firsts) != s.first_won or _rate(swon, pts - firsts) != s.second_won:
            continue
        won = fwon + swon
        if aces > won or won < 4 * holds or pts - won < 4 * s.broken or not low <= 2 * won - pts <= high:
            continue
        p100 = round(100 * won / pts)
        (hold_mean, hold_var), (break_mean, break_var) = _game_length(p100, True), _game_length(p100, False)
        mean = holds * hold_mean + s.broken * break_mean + tb_serves
        var = holds * hold_var + s.broken * break_var + 1 + slack**2
        out.append((-(pts - mean) ** 2 / (2 * var) - math.log(var) / 2,
                    ServeCounts(pts, aces, firsts, fwon, swon)))
    return out


def _dominance_ratio(winner: ServeCounts, loser: ServeCounts) -> Optional[str]:
    lost = (winner.pts - winner.won) / winner.pts
    return f'{(loser.pts - loser.won) / loser.pts / lost:.4f}' if lost else None


def recover_counts(score: str, dominance_ratio: Optional[str],
                   winner: PrintedServe, loser: PrintedServe) -> Optional[Recovered]:
    """The most likely raw counts behind one printed row, or None if nothing fits."""
    won, lost, tiebreak, tiebreaks = _parse_score(score)
    winner_games = won - loser.broken + winner.broken
    loser_games = lost - winner.broken + loser.broken
    if winner_games < winner.broken or loser_games < loser.broken or not winner_games or not loser_games:
        return None
    # Players serve in turn, a tiebreak counting as one turn. A page that says
    # otherwise has statistics of only part of the match, or of another one.
    if abs(winner_games - loser_games) > 1 + tiebreaks:
        return None
    # A retirement can leave a game unfinished: its points count, the game does not.
    slack = 0 if re.fullmatch(r'[\d\-() ]+', score) else 4

    pairs = sorted(
        ((lw + ll, w, l)
         for lw, w in _candidates(winner, winner_games, tiebreak, slack)
         for ll, l in _candidates(loser, loser_games, tiebreak, slack)
         if not dominance_ratio or _dominance_ratio(w, l) == dominance_ratio),
        key=lambda pair: pair[0], reverse=True,
    )
    if not pairs:
        return None
    margin = pairs[0][0] - pairs[1][0] if len(pairs) > 1 else math.inf
    return Recovered(pairs[0][1], pairs[0][2], winner_games, loser_games, margin)
