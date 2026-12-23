/** Any address the site does not have. */
import { Link } from 'react-router-dom';
import SearchBox from '../components/SearchBox';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Not found');
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap cv-missing">
          <div>
            <div>
              <h1 className="cv-h1">There is no page here</h1>
              <p className="cv-lede">That address isn’t part of courtvision. Check the link, or search for what it was about.</p>
            </div>
            <SearchBox kind="all" look="hero" label="Search players, tournaments and matchups" />
            <p><Link to="/" className="cv-n cv-tall">Go to the home page</Link></p>
          </div>
        </div>
      </div>
    </main>
  );
}
