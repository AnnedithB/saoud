import type { Viewport } from 'next';
import { site } from '@/content/profile';
import { AtlasDoor } from '@/components/portfolio/atlas-inset';
import { frauncesItalic } from '@/components/portfolio/fonts';
import { ContinueHint, ModeLink, PaperDocument } from '@/components/portfolio/landing/mode-link';
import { WorldVignette } from '@/components/portfolio/landing/world-vignette';
import { GateKeys } from '@/components/portfolio/landing/gate-keys';
import '@/components/portfolio/css/tokens.css';
import '@/components/portfolio/css/base.css';
import '@/components/portfolio/css/gate.css';

export const viewport: Viewport = {
  themeColor: '#0e1110',
  colorScheme: 'dark',
};

function splitThesis(t: string): [string, string] {
  const i = t.indexOf(', and ');
  return i === -1 ? [t, ''] : [t.slice(0, i + 1), t.slice(i + 2)];
}

/**
 * The gate: two doors of the same size. Left is the Classic portfolio, drawn as the engraved plan it
 * opens with; right is the Explore World, a live corner of the town. Both are plain links (the arrow
 * keys move between them), and the page says plainly that the work is the same.
 */
export default function Landing() {
  const [lead, tail] = splitThesis(site.thesis);
  return (
    <div className={`pf-root gt ${frauncesItalic.variable}`} style={{ colorScheme: 'dark' }}>
      <main id="main" className="gt-main">
        <div className="pf-wrap gt-wrap">
          <header className="gt-head">
            <p className="gt-legend">
              <span className="gt-name">{site.name}</span>
              <span className="label">{site.role}</span>
            </p>
            <h1 className="gt-title">
              {lead}
              {tail ? (
                <>
                  {' '}
                  <em className="pf-it">{tail}</em>
                </>
              ) : null}
            </h1>
            <div className="gt-aside">
              <p className="lede muted">Same work, same facts, two ways in.</p>
              <ContinueHint />
            </div>
          </header>

          <nav aria-label="Choose how to look around" className="gt-doors" data-gate>
            <ModeLink mode="portfolio" href="/portfolio" className="v7-door" aria-describedby="gt-desc-classic">
              <span className="gt-frame" aria-hidden="true">
                <AtlasDoor />
              </span>
              <span className="gt-text">
                <span className="label">Read it</span>
                <span className="h3 gt-door-title">Classic portfolio</span>
                <span id="gt-desc-classic" className="gt-desc muted">
                  Experience, projects, skills and contact, set out as a document. Quick to scan, easy to share.
                </span>
              </span>
            </ModeLink>
            <ModeLink mode="world" href="/world" className="v7-door" aria-describedby="gt-desc-world">
              <span className="gt-frame">
                <WorldVignette />
              </span>
              <span className="gt-text">
                <span className="label">Walk it</span>
                <span className="h3 gt-door-title">Explore the world</span>
                <span id="gt-desc-world" className="gt-desc muted">
                  A small pixel town where every building opens a chapter. Keyboard, mouse or touch.
                </span>
              </span>
            </ModeLink>
          </nav>
          <GateKeys />
        </div>
      </main>
      <PaperDocument />
      <footer className="gt-foot">
        <div className="pf-wrap gt-foot-in pf-mono">
          <a href={`mailto:${site.email}`} className="link">
            {site.email}
          </a>
          <a href={site.linkedin} className="link" target="_blank" rel="noopener noreferrer">
            LinkedIn<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </footer>
    </div>
  );
}
