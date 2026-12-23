/** About the data: /about. What the figures cover, how to read a score, where they mislead, what the words mean. */
import PageStrip from '../components/PageStrip';
import Section from '../components/Section';
import SetBlock from '../components/SetCells';
import { SurfaceTag } from '../components/Tags';
import { useMetaStats } from '../hooks';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { MIN_COUNT_MATCHES, MIN_RATE_MATCHES } from '../lib/constants';
import { fmtDate, fmtInt } from '../lib/format';
import { SURFACES } from '../lib/surface';
import './about.css';

const CAVEATS: [string, string][] = [
  ['Match durations', 'Some are implausible, such as multi-hour straight-sets Challengers. About 19 bad rows sort above Isner–Mahut, so every “longest” list carries a caveat.'],
  ['Missing ranks', 'Many older and lower-tier matches have no rank. Unranked is shown as —, never 0, and affects upsets, rank gaps and records against the top N.'],
  ['Implausible ace counts', 'Some lower-tier and WTA stat lines hold impossible ace totals. Single-match ace lists are limited to ATP tour level.'],
  ['Qualifying inside events', 'Qualifying rounds are stored with their tournament. Tournament pages default to the main draw; qualifying is behind a toggle.'],
  ['Event names', 'Spellings of one event are merged (’s-Hertogenbosch, Stuttgart), but real renames are not: an event that changed its name appears under each name.'],
  ['Thin samples', `Leaderboards need at least ${MIN_COUNT_MATCHES} matches (counting boards) or ${MIN_RATE_MATCHES} matches with point data (rate boards). A record under 10 matches puts the wins and losses first and is drawn hollow.`],
];

const TERMS: [string, string][] = [
  ['Tour level', 'Every main-tour event, main draw only. Excludes Challenger and ITF.'],
  ['Rank', 'The official ranking at the time of the match. Lower is better.'],
  ['Upset', 'A match is marked as one when the winner’s rank number was at least double the loser’s, and 20 or more higher. Totals of upset wins, and is_upset in the Lab, count every win over a better-ranked player. Only defined when both ranks are known.'],
  ['Retirement / walkover', 'Retirements (RET) count in records. Walkovers (W/O) were never played and are excluded.'],
  ['Deciding set', 'The 3rd set in best-of-3, the 5th in best-of-5.'],
  ['Bagel / breadstick', 'A 6–0 / 6–1 set. “Given” means won by the player; “received” means lost.'],
  ['Draw strength', 'Average rank of the opponents a player beat at one event. Lower is tougher.'],
  ['Percentile vs tour', 'Where a career figure ranks among players on the same tour with enough matches (about 2,500 ATP). 99 = better than 99%.'],
  ['Serve and return figures', 'Computed only over matches with point statistics; that match count is shown next to them.'],
];

const STRIP = [
  { id: 'coverage', label: 'Coverage' },
  { id: 'read', label: 'Reading a score' },
  { id: 'caveats', label: 'Known caveats' },
  { id: 'terms', label: 'Terms' },
];

const List = ({ items }: { items: [string, string][] }) => (
  <dl className="ab-list">
    {items.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}
  </dl>
);

export default function AboutPage() {
  useDocumentTitle('About the data');
  const { data } = useMetaStats();
  const figures = [
    {
      value: data && fmtInt(data.total_matches), what: 'matches',
      note: data?.total_matches_atp != null && `ATP ${fmtInt(data.total_matches_atp)} · WTA ${fmtInt(data.total_matches_wta)}`,
    },
    { value: data && `${data.year_min}–${data.year_max}`, what: 'seasons', note: 'dense from the Open era (1968) on' },
    { value: data?.data_through && fmtDate(data.data_through), what: 'latest match date', note: 'a match is dated by the day its event began' },
  ];
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap ab-intro">
          <h1 className="cv-h1">About the data</h1>
          <p className="cv-lede">What the figures cover, what they mean, and where they can mislead.</p>
        </div>
        <div className="cv-line" />
        <div className="cv-wrap ab-figures">
          {figures.map(f => (
            <div key={f.what}>
              <p className="cv-d">{f.value || '—'}</p>
              <p><b>{f.what}</b></p>
              <p className="cv-quiet">{f.note}</p>
            </div>
          ))}
        </div>
      </div>
      <PageStrip name="About the data" items={STRIP} />

      <Section id="coverage" title="Coverage" scope={data?.data_through ? `Data through ${fmtDate(data.data_through)}` : 'About the data'} side>
        <p className="ab-text">
          About {data ? fmtInt(Math.round(data.total_players / 1000) * 1000) : '39,000'} players appear, most of them
          opponents who played only a few matches. Point statistics (aces, serve points, break points) exist mainly for
          tour-level matches from the 1990s onwards; older and lower-tier matches often have a score only. Match data
          comes from <a href="https://www.tennisabstract.com" target="_blank" rel="noopener noreferrer" className="cv-n">Tennis Abstract / Jeff Sackmann</a>.
        </p>
      </Section>

      <Section id="read" title="Reading a score" question="The winner is always on top." scope="Wimbledon 2026 and Cincinnati 2025 finals" side>
        <div className="ab-scores">
          <div>
            <SetBlock winner="Jannik Sinner" loser="Alexander Zverev" winnerRank={1} loserRank={3} ranks score="6-7(7) 7-6(2) 6-3 6-4" />
            <p>
              <b>Solid is a set won, open is a set lost.</b> The small number is the tiebreak score of the player who
              lost it: this first set was 6-7(7). The figure after a name is the rank at the time.
            </p>
          </div>
          <div>
            <SetBlock winner="Carlos Alcaraz" loser="Jannik Sinner" winnerRank={2} loserRank={1} ranks score="5-0 RET" />
            <p><b>RET ends a match early.</b> Nobody won the set in progress, so both cells stay open. The match still counts in both records.</p>
          </div>
        </div>
        <p className="ab-surfaces">
          {SURFACES.map(s => <SurfaceTag key={s} surface={s} />)}
          <span>mark the surface everywhere on the site.</span>
        </p>
      </Section>

      <Section id="caveats" title="Known caveats" question="Where the figures can mislead." scope="About the data" side><List items={CAVEATS} /></Section>
      <Section id="terms" title="Terms" question="What the words mean here." scope="About the data" side><List items={TERMS} /></Section>
    </main>
  );
}
