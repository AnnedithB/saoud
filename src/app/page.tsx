import type { Viewport } from 'next';
import { site } from '@/content/profile';
import { AtlasDoor } from '@/components/portfolio/atlas-inset';
import { frauncesItalic } from '@/components/portfolio/fonts';
import { ContinueHint, ModeLink, PaperDocument } from '@/components/portfolio/landing/mode-link';
import { WorldVignette } from '@/components/portfolio/landing/world-vignette';
import { GateKeys } from '@/components/portfolio/landing/gate-keys';
import '@/components/portfolio/portfolio.css';
import '@/components/portfolio/portfolio-v7.css';

export const viewport: Viewport = {
  themeColor: '#141127',
  colorScheme: 'dark',
};

function splitThesis(t: string): [string, string] {
  const i = t.indexOf(', and ');
  return i === -1 ? [t, ''] : [t.slice(0, i + 1), t.slice(i + 2)];
}

/**
 * The gate: one dusk scene with two doors of the same size and light. Left is the Classic portfolio,
 * drawn as the plan it opens with; right is the Explore World, a live corner of the town. Both are
 * plain links (the arrow keys move between them), and the page says plainly that the work is the same.
 */
export default function Landing() {
  const [lead, tail] = splitThesis(site.thesis);
  return (
    <div className={`pf-root pf-landing v7-gate-page ${frauncesItalic.variable}`} style={{ colorScheme: 'dark' }}>
      <main id="main" className="v7-gate-main">
        <div className="v7-stars" aria-hidden="true" />
        <div className="pf-wrap v7-gate-wrap">
          <header className="v7-gate-head">
            <p className="v7-gate-legend pf-mono">
              <span className="v7-legend-name">{site.name}</span>
              <span aria-hidden="true" className="pf-rule" />
              <span>{site.role}</span>
            </p>
            <h1 className="v7-gate-thesis">
              {lead}
              {tail ? (
                <>
                  {' '}
                  <em className="pf-it">{tail}</em>
                </>
              ) : null}
            </h1>
            <p className="v7-gate-sub">Same work, same facts, two ways in.</p>
            <ContinueHint />
          </header>

          <nav aria-label="Choose how to look around" className="v7-doors" data-gate>
            <ModeLink mode="portfolio" href="/portfolio" className="v7-door v7-door-classic" aria-describedby="v7-door-c-desc">
              <span className="v7-door-arch" aria-hidden="true">
                <AtlasDoor />
              </span>
              <span className="v7-door-label">
                <span className="v7-door-kicker pf-mono">Read it</span>
                <span className="v7-door-title">Classic portfolio</span>
                <span id="v7-door-c-desc" className="v7-door-desc">
                  Experience, projects, skills and contact, set out as a document. Quick to scan, easy to share.
                </span>
              </span>
            </ModeLink>
            <span className="v7-lamp" aria-hidden="true" />
            <ModeLink mode="world" href="/world" className="v7-door v7-door-world" aria-describedby="v7-door-w-desc">
              <span className="v7-door-arch v7-door-arch-world">
                <WorldVignette />
              </span>
              <span className="v7-door-label">
                <span className="v7-door-kicker pf-mono">Walk it</span>
                <span className="v7-door-title">Explore the world</span>
                <span id="v7-door-w-desc" className="v7-door-desc">
                  A small pixel town where every building opens a chapter. Keyboard, mouse or touch.
                </span>
              </span>
            </ModeLink>
          </nav>
          <GateKeys />
        </div>
        <div className="v7-ground" aria-hidden="true" />
      </main>
      <PaperDocument />
      <footer className="pf-landing-foot">
        <div className="pf-wrap pf-landing-foot-inner">
          <a href={`mailto:${site.email}`} className="pf-link">{site.email}</a>
          <a href={site.linkedin} className="pf-link" target="_blank" rel="noopener noreferrer">
            LinkedIn<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </footer>
    </div>
  );
}
