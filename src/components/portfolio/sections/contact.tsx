import { chapters, contact, site } from '@/content/profile';
import { LocalTime } from '../contact-fx';
import { CopyEmail } from '../copy-email';
import { CvButton } from '../cv-button';
import { Reveal } from '../motion';
import { Accent } from '../ornaments';

const blurb = (id: string) => chapters.find((c) => c.id === id)?.blurb ?? '';

export function Contact() {
  const [local, domain] = site.email.split('@');
  return (
    <section id="contact" className="sec" aria-labelledby="pf-contact-title" data-spy-world="contact" data-spy-nav="contact">
      <div className="pf-wrap">
        <Reveal>
          <header className="opener">
            <p className="label opener-label">Contact</p>
            <h2 id="pf-contact-title" className="h2">
              <Accent text={`${blurb('contact')}.`} word="hello" />
            </h2>
          </header>
        </Reveal>
        <Reveal delay={0.05}>
          <a href={`mailto:${site.email}`} className="ct-email" aria-label={`Email ${site.email}`}>
            <span className="ct-address" aria-hidden="true">
              <span>{local}</span>
              <span>@{domain}</span>
            </span>
            <span className="ct-arrow" aria-hidden="true">→</span>
          </a>
        </Reveal>
        <Reveal className="ct-foot" delay={0.08}>
          <div>
            <p className="ct-body muted">{contact.body}</p>
            <LocalTime zone="Asia/Karachi" place="Islamabad" />
          </div>
          <div className="ct-actions">
            <CopyEmail email={site.email} />
            <a href={site.linkedin} className="btn" target="_blank" rel="noopener noreferrer">
              LinkedIn <span aria-hidden="true" className="btn-icon">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <CvButton />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
