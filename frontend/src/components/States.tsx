/** Per-block loading, error and empty states. A block waits, fails and recovers alone. */
import type { CSSProperties, ReactNode } from 'react';

/** A plain bar in the block's final shape. */
export function SkelBar({ width = '100%', height = 13, style }: { width?: number | string; height?: number; style?: CSSProperties }) {
  return <span className="cv-skel-bar" style={{ width, height, ...style }} />;
}

/** Wrap skeleton content: announced once, and hidden from assistive tech otherwise. */
export function Skeleton({ children, label = 'Loading', style }: { children: ReactNode; label?: string; style?: CSSProperties }) {
  return (
    <div className="cv-skel" role="status" aria-label={label} style={style}>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Skeleton rows for any list or table block. */
export function SkeletonRows({ rows = 5, height = 62, label }: { rows?: number; height?: number; label?: string }) {
  return (
    <Skeleton label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 20, height, borderTop: '1px solid var(--row-line)' }}>
          <SkelBar width={`${[34, 28, 38, 30, 24][i % 5]}%`} />
          <SkelBar width="22%" style={{ marginLeft: 'auto' }} />
          <SkelBar width={98} height={26} />
        </div>
      ))}
    </Skeleton>
  );
}

/** A block failed to load: say so where it would have been, and offer a retry. */
export function BlockError({ message = 'This block did not load', onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="cv-block-error" role="alert">
      <div>
        <b>{message}</b>
        <p>The rest of the page is not affected.</p>
      </div>
      {onRetry && <button type="button" className="cv-btn" onClick={onRetry}>Retry</button>}
    </div>
  );
}

/** Nothing to show, and why, with a way out. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="cv-empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** The page itself is not known yet: its field, waiting. */
export function PageWait({ failed, message, onRetry }: { failed: boolean; message: string; onRetry: () => void }) {
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap" style={{ paddingBlock: 48 }}>
          {failed ? <BlockError message={message} onRetry={onRetry} /> : (
            <Skeleton label="Loading the page">
              <SkelBar width={90} /><SkelBar width="min(420px, 80%)" height={150} style={{ margin: '20px 0' }} /><SkelBar width="min(360px, 70%)" />
            </Skeleton>
          )}
        </div>
      </div>
    </main>
  );
}
