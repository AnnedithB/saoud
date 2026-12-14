import { site } from '@/content/profile';
import { mailto } from './data';

/** "Download CV" once a vetted PDF exists; until then, a request by email. */
export function CvButton({ className = 'pf-btn' }: { className?: string }) {
  if (site.cvUrl) {
    return (
      <a className={className} href={site.cvUrl} download>
        Download CV
        <span aria-hidden="true" className="pf-btn-icon">↓</span>
      </a>
    );
  }
  return (
    <a className={className} href={mailto('CV request')}>
      CV on request
      <span aria-hidden="true" className="pf-btn-icon">✉</span>
    </a>
  );
}
