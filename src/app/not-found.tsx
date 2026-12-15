import Link from 'next/link';
import { frauncesItalic } from '@/components/portfolio/fonts';
import '@/components/portfolio/css/tokens.css';
import '@/components/portfolio/css/base.css';

export default function NotFound() {
  return (
    <div className={`pf-root ${frauncesItalic.variable}`} style={{ colorScheme: 'dark' }}>
      <main className="pf-wrap" style={{ flex: 1, display: 'grid', alignContent: 'center', justifyItems: 'start', gap: 'var(--s3)', paddingBlock: 'var(--s7)' }}>
        <p className="label opener-label">404</p>
        <h1 className="h2">
          This page is <span className="pf-it">not on the map.</span>
        </h1>
        <p className="lede muted">The address may have changed, or it never existed.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--s2)', marginTop: 'var(--s2)' }}>
          <Link href="/portfolio" className="btn btn-solid">
            Open the portfolio
          </Link>
          <Link href="/" className="btn">
            Back to the entrance
          </Link>
        </div>
      </main>
    </div>
  );
}
