/** What stood out at one edition: upsets, long matches, tough runs, and who led each statistic. */
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Chevron } from '../../components/Icons';
import Section from '../../components/Section';
import SetBlock from '../../components/SetCells';
import { BlockError, SkeletonRows } from '../../components/States';
import { PlayerLink } from '../../components/Tags';
import { useIsPhone } from '../../hooks/useViewport';
import { fmtDuration, fmtInt, fmtPct } from '../../lib/format';
import { setColumns, upsetGap } from '../../lib/score';
import type { DrawStrengthRow, TournamentRecap, TournamentStatsLeader } from '../../types/tennis';

/** The recap's short rows; the types keep them open. */
interface StoryRow {
  round: string;
  winner_name: string;
  loser_name: string;
  score: string;
  winner_rank: number | null;
  loser_rank: number | null;
  rank_diff: number;
  time: number;
}

function Column({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return <div><h3>{title}</h3><p className="cv-quiet">{note}</p>{children}</div>;
}

export function Storylines({ recap, strength, scope }: { recap: TournamentRecap; strength: UseQueryResult<DrawStrengthRow[]>; scope: string }) {
  const phone = useIsPhone();
  const upsets = (recap.biggest_upsets as unknown as StoryRow[]).filter(m => upsetGap(m.winner_rank, m.loser_rank) != null).slice(0, 4);
  const longest = (recap.longest_matches as unknown as StoryRow[]).slice(0, 4);
  const columns = setColumns([...upsets, ...longest].map(m => m.score));
  const width = phone ? '62px' : '84px';
  const runs = (strength.data ?? []).filter(r => r.matches_played >= 3).slice(0, 5);
  return (
    <Section id="stories" title="Storylines" question="What was surprising, and what took longest?" scope={scope}>
      <div className="tn-stories">
        <Column title="Biggest upsets" note="Winner’s rank over loser’s rank">
          {!upsets.length && <p className="tn-nothing">No upset by this measure among the ranked players.</p>}
          <ol>
            {upsets.map(m => (
              <li key={`${m.round}${m.winner_name}`}>
                <SetBlock winner={m.winner_name} loser={m.loser_name} score={m.score} columns={columns} lead={{ winner: Math.round(m.winner_rank!), loser: Math.round(m.loser_rank!), width }} />
                <p className="cv-quiet" style={{ paddingLeft: width }}>upset +{fmtInt(upsetGap(m.winner_rank, m.loser_rank))} · {m.round}</p>
              </li>
            ))}
          </ol>
        </Column>
        <Column title="Longest matches" note="Durations can be wrong">
          {!longest.length && <p className="tn-nothing">No match durations recorded.</p>}
          <ol>
            {longest.map(m => (
              <li key={`${m.round}${m.winner_name}`}>
                <SetBlock winner={m.winner_name} loser={m.loser_name} score={m.score} columns={columns} lead={{ winner: fmtDuration(m.time), loser: <small>{m.round}</small>, width }} />
                <span className="tn-length" aria-hidden="true"><i style={{ width: `${(m.time / longest[0].time) * 100}%` }} /></span>
              </li>
            ))}
          </ol>
        </Column>
      </div>
      {/* The API leaves the Tour Finals out: everyone there meets top players. */}
      {recap.meta.level_name !== 'Tour Finals' && <div className="tn-runs">
        <h3>Toughest runs</h3>
        <p className="cv-quiet">Average rank of the opponents faced, 3 or more matches. Lower is tougher.</p>
        {strength.isPending && <SkeletonRows rows={2} />}
        {strength.isError && <BlockError message="The toughest runs did not load" onRetry={() => strength.refetch()} />}
        {strength.data && !runs.length && <p className="tn-nothing">No player met three or more ranked opponents.</p>}
        <ol>
          {runs.map(r => (
            <li key={r.player_name}>
              <b className="cv-d">{r.avg_opp_rank.toFixed(1)}</b>
              <div>
                <p><PlayerLink name={r.player_name} /></p>
                <p className="cv-quiet">{r.matches_played} matches · best opponent #{Math.round(r.best_opp_rank)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>}
    </Section>
  );
}

const BOARDS: { key: keyof TournamentRecap['stats']; title: string; pct: boolean }[] = [
  { key: 'aces', title: 'Aces', pct: false },
  { key: 'dfs', title: 'Double faults', pct: false },
  { key: 'bp_saved', title: 'Break points saved', pct: false },
  { key: 'first_serve_won_pct', title: '1st serve won', pct: true },
  { key: 'second_serve_won_pct', title: '2nd serve won', pct: true },
  { key: 'return_win_pct', title: 'Return points won', pct: true },
];

function Board({ title, rows, value }: { title: string; rows: TournamentStatsLeader[]; value: (r: TournamentStatsLeader) => string }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const shown = phone && !open ? rows.slice(0, 1) : rows;
  return (
    <div className="tn-board">
      <h3>{title}</h3>
      {phone && rows.length > 1 && (
        <button type="button" className="cv-icon-btn" aria-expanded={open} aria-label={`Top ${rows.length}: ${title}`} onClick={() => setOpen(o => !o)}>
          <span className="cv-chev"><Chevron /></span>
        </button>
      )}
      <ol>
        {shown.map(r => (
          <li key={r.player}>
            <PlayerLink name={r.player} className="cv-tall" />
            <span>{r.matches != null && `${r.matches} ${r.matches === 1 ? 'match' : 'matches'}`}</span>
            <b className="cv-num">{value(r)}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StatLeaders({ recap, scope }: { recap: TournamentRecap; scope: string }) {
  const boards = BOARDS.filter(b => recap.stats[b.key]?.length);
  return (
    <Section id="leaders" title="Stat leaders" question="Who served, returned and saved best? Rates need two or more matches with point statistics." scope={scope}>
      {!boards.length && <p className="tn-nothing">No point statistics for this event.</p>}
      <div className="tn-boards">
        {boards.map(b => <Board key={b.key} title={b.title} rows={recap.stats[b.key]} value={r => (b.pct ? fmtPct(Number(r[b.key])) : fmtInt(Number(r[b.key])))} />)}
      </div>
    </Section>
  );
}
