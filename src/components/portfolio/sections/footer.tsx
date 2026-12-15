import Link from 'next/link';
import { site } from '@/content/profile';
import { ModeLink } from '../landing/mode-link';

export function SiteFooter() {
  return (
    <footer className="pf-footer">
      <div className="pf-wrap ft">
        <div className="ft-id">
          <p className="ft-name">{site.name}</p>
          <p className="label">
            {site.role} · {site.location}
          </p>
        </div>
        <ul className="ft-links pf-mono">
          <li>
            <a href={`mailto:${site.email}`} className="link">
              {site.email}
            </a>
          </li>
          <li>
            <a href={site.linkedin} className="link" target="_blank" rel="noopener noreferrer">
              LinkedIn<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
          <li>
            <ModeLink mode="world" href="/world" className="link">
              Explore the world
            </ModeLink>
          </li>
          <li>
            <Link href="/" className="link">
              Choose a mode
            </Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
