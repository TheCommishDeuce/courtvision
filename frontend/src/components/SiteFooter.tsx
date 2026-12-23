/** Site footer: credit, the way to the caveats, and how fresh the data is. */
import { Link } from 'react-router-dom';
import { useMetaStats } from '../hooks';
import { fmtDate, fmtInt } from '../lib/format';

export default function SiteFooter() {
  const { data } = useMetaStats();
  return (
    <footer className="cv-footer on-field">
      <div className="cv-wrap cv-footer-row">
        <span>
          Match data from{' '}
          <a className="cv-n cv-tall" href="https://www.tennisabstract.com" target="_blank" rel="noopener noreferrer">
            Tennis Abstract / Jeff Sackmann
          </a>
        </span>
        <Link to="/about" className="cv-n cv-tall">About the data</Link>
        <span>
          {data && [
            data.data_through && `Data through ${fmtDate(data.data_through)}`,
            `${fmtInt(data.total_matches)} matches`,
            `${data.year_min}–${data.year_max}`,
          ].filter(Boolean).join(' · ')}
        </span>
      </div>
    </footer>
  );
}
