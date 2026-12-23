/**
 * A page section: a small line saying what the block covers (so a cropped
 * screenshot explains itself), a ruled heading with the question it answers,
 * and the content. `side` puts the heading in the court's narrow column.
 */
import type { ReactNode } from 'react';

export interface SectionProps {
  id: string;
  title: string;
  question?: ReactNode;
  /** Subject and scope, e.g. "Jannik Sinner · whole career". */
  scope: ReactNode;
  side?: boolean;
  /** An action or a legend beside (or, with `side`, under) the heading. */
  extra?: ReactNode;
  children: ReactNode;
}

export default function Section({ id, title, question, scope, side = false, extra, children }: SectionProps) {
  const head = (
    <div className="cv-sec-head">
      <h2 id={`${id}-h`}>{title}</h2>
      {question && <p className="cv-sec-q">{question}</p>}
      {extra && <div className="cv-sec-extra">{extra}</div>}
    </div>
  );
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={side ? 'cv-sec cv-sec--side' : 'cv-sec'}>
      <div className="cv-wrap">
        <p className="cv-sec-scope">{scope} · courtvision</p>
        <div className="cv-sec-rule" />
        {side ? <div className="cv-sec-cols">{head}<div className="cv-sec-body">{children}</div></div> : <>{head}{children}</>}
      </div>
    </section>
  );
}
