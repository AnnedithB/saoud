import Link from 'next/link';
import { about, chapters, contact, experience, projects, quote, site, skills, type Job } from '@/content/profile';
import { amiri, nastaliq } from '@/fonts/script';
import { AtlasGhost, AtlasPlate } from './atlas-inset';
import { ContactGlow, LocalTime } from './contact-fx';
import { CopyEmail } from './copy-email';
import { CvButton } from './cv-button';
import { buildingFor, NAV, pad2, parityFigures, roleId } from './data';
import { ModeLink } from './landing/mode-link';
import { Reveal } from './motion';
import { Accent, Join, SheetHead } from './ornaments';
import { ScriptText } from './script-text';
import { BuildingPortrait } from './pixel/building-portrait';
import { QuoteScene } from './pixel/quote-scene';
import { QuoteSanctum } from './quote-sanctum';
import { TransitLine } from './transit-line';

const blurb = (id: string) => chapters.find((c) => c.id === id)?.blurb ?? '';
/** Sheet number: the hero is sheet 01, then the five nav sections, then the quote. */
const sheet = (id: string) => NAV.findIndex((n) => n.id === id) + 2;

export function Hero() {
  const now = experience.find((j) => j.to === 'Present');
  return (
    <section id="top" className="pf-sec pf-night v7-hero" aria-labelledby="pf-hero-title" data-spy-world="start" data-spy-nav="" data-noflash>
      <AtlasPlate />
      <div className="pf-wrap v7-hero-in">
        <p className="v7-legend pf-mono">
          <span className="v7-legend-name">{site.name}</span>
          <span aria-hidden="true" className="pf-rule" />
          <span>{site.role}</span>
          <span className="v7-legend-place">{site.location}</span>
        </p>
        <div className="v7-hero-copy">
          <h1 id="pf-hero-title" className="v7-display">
            <Accent text={site.thesis} word="prove" />
          </h1>
          <p className="v7-lede">{site.sub}</p>
          <div className="v7-cta">
            <a href={`mailto:${site.email}`} className="pf-btn pf-btn-primary">
              Write to me <span aria-hidden="true" className="pf-btn-icon">→</span>
            </a>
            <ModeLink mode="world" href="/world" className="v7-textlink">
              Explore the world <span aria-hidden="true" className="pf-rift-glyph" />
            </ModeLink>
          </div>
        </div>
        <div className="v7-hero-foot">
          {now ? (
            <p className="v7-now">
              <span className="pf-live" aria-hidden="true" />
              <span className="pf-mono v7-now-label">Now</span>
              <span>
                {now.role} at <a href={`#${roleId(now)}`} className="pf-link">{now.org}</a>
                <span className="pf-mono v7-now-meta"> · since {now.from}</span>
              </span>
            </p>
          ) : null}
          <p className="v7-cap pf-mono">
            Plan of the town, drawn from the Explore World. Each number is a project; the diamond is the door in.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Switch parity figures: every scenario is a square, so the proportion is read, not just told. */
function ParityBlock() {
  const p = parityFigures();
  if (!p) return null;
  const cells = Array.from({ length: p.scenarios }, (_, i) => (i < p.identical ? 'a' : 'b'));
  return (
    <figure className="v7-parity" aria-label="Migration validation at Switch Communications">
      <div className="v7-parity-grid" role="img" aria-label={`Of ${p.scenarios} parity scenarios: ${p.identical} identical, ${p.approved} approved differences, ${p.unexpected} unexpected.`}>
        {cells.map((c, i) => (
          <i key={i} className={c === 'a' ? 'is-a' : 'is-b'} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </div>
      <figcaption className="v7-parity-cap">
        <p className="v7-parity-label pf-mono">Validated migration</p>
        <p className="v7-parity-big" aria-hidden="true">{p.identical}</p>
        <p className="v7-parity-of">
          <span className="sr-only">{p.identical} </span>identical, of {p.scenarios} parity scenarios
        </p>
        <dl className="v7-parity-dl">
          <div>
            <dt className="pf-mono"><i className="v7-sw is-b" aria-hidden="true" />Approved differences</dt>
            <dd>{p.approved}</dd>
          </div>
          <div>
            <dt className="pf-mono"><i className="v7-sw is-c" aria-hidden="true" />Unexpected</dt>
            <dd>{p.unexpected}</dd>
          </div>
          <div>
            <dt className="pf-mono">Automated tests</dt>
            <dd>{p.tests}</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  );
}

export function About() {
  const edu = about.education;
  return (
    <section id="about" className="pf-sec pf-dusk v7-about" aria-labelledby="pf-about-title" data-spy-world="about" data-spy-nav="about">
      <AtlasGhost className="v7-about-ghost" />
      <div className="pf-wrap v7-about-grid">
        <Reveal className="v7-about-head">
          <p className="v7-eyebrow pf-mono">About</p>
          <h2 id="pf-about-title" className="v7-h2">
            <Accent text={about.heading} word="machinery" />
          </h2>
        </Reveal>
        <Reveal className="v7-about-body" delay={0.06}>
          <p className="v7-about-lede">{about.paragraphs[0]}</p>
          {about.paragraphs.slice(1).map((t) => (
            <p key={t}>{t}</p>
          ))}
        </Reveal>
        <Reveal className="v7-edu-wrap" delay={0.1}>
          <article id="education" className="v7-edu" data-spy-world="education" data-spy-nav="about" aria-labelledby="pf-edu-title">
            <p className="v7-eyebrow pf-mono">Education</p>
            <h3 id="pf-edu-title" className="v7-edu-degree">{edu.degree}</h3>
            <p className="v7-edu-school">{edu.school}</p>
            <p className="v7-edu-note">
              {edu.note}{' '}
              <a href="#autest" className="pf-link">Read about AuTest</a>
            </p>
          </article>
        </Reveal>
      </div>
    </section>
  );
}

export function Experience() {
  const roles = experience.map((j) => ({ ...j, id: roleId(j) }));
  const parity = parityFigures();
  return (
    <section
      id="experience"
      className="pf-sec pf-sea v7-exp"
      aria-labelledby="pf-exp-title"
      data-spy-world={roles[0]?.id ?? ''}
      data-spy-nav="experience"
    >
      <div className="pf-wrap">
        <Reveal className="v7-exp-head">
          <p className="v7-eyebrow pf-mono">Experience</p>
          <h2 id="pf-exp-title" className="v7-h2">
            <Accent text={`${blurb('experience')}.`} word="thread" />
          </h2>
        </Reveal>
        <Reveal delay={0.05}>
          <CareerStrip roles={roles} />
        </Reveal>
        <ol className="v7-roles">
          {roles.map((r, i) => {
            const current = r.to === 'Present';
            return (
              <li
                key={r.id}
                id={r.id}
                className={`v7-role${current ? ' is-current' : ''}`}
                style={{ '--i': i } as React.CSSProperties}
                data-spy-world={r.id}
                data-spy-nav="experience"
              >
                <Reveal>
                  <p className="v7-role-when pf-mono">
                    <span>
                      <time>{r.from}</time>
                      <span aria-hidden="true"> – </span>
                      <span className="sr-only"> to </span>
                      {current ? <span className="v7-role-now">{r.to}</span> : <time>{r.to}</time>}
                    </span>
                    <span className="v7-role-place">{r.place}</span>
                  </p>
                  <h3 className="v7-role-org">{r.org}</h3>
                  <p className="v7-role-title pf-mono">{r.role}</p>
                  <p className="v7-role-summary">{r.summary}</p>
                </Reveal>
                {parity && r.org === parity.org ? (
                  <Reveal delay={0.04}>
                    <ParityBlock />
                  </Reveal>
                ) : null}
                <Reveal delay={0.06}>
                  <ul className="v7-points">
                    {r.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </Reveal>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/**
 * Career at a glance: one bar from the first role to now, each role as long as it lasted (read from the
 * dates in profile.ts; "Present" runs to the day the site is built). Pure text + CSS, zero client JS.
 */
function CareerStrip({ roles }: { roles: readonly (Job & { id: string })[] }) {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = (t: string, end: boolean) => {
    if (t === 'Present') {
      const d = new Date();
      return d.getFullYear() * 12 + d.getMonth() + 1;
    }
    const [m, y] = t.split(' ');
    return Number(y) * 12 + MON.indexOf(m) + (end ? 1 : 0);
  };
  const segs = [...roles].reverse().map((r) => ({ r, a: idx(r.from, false), b: idx(r.to, true) }));
  const start = segs[0].a;
  const end = segs[segs.length - 1].b;
  const years: number[] = [];
  for (let y = Math.ceil(start / 12); y * 12 < end; y++) years.push(y);
  return (
    <nav className="v7-strip" aria-label="Career at a glance, oldest role first">
      <ol className="v7-strip-bar">
        {segs.map(({ r, a, b }) => (
          <li key={r.id} className={r.to === 'Present' ? 'is-current' : ''} style={{ flexGrow: Math.max(b - a, 6) }}>
            <a href={`#${r.id}`}>
              <span className="v7-strip-org">{r.org}</span>
              <span className="v7-strip-dates pf-mono">
                {r.from} – {r.to}
              </span>
            </a>
          </li>
        ))}
      </ol>
      <div className="v7-strip-axis pf-mono" aria-hidden="true">
        {years.map((y) => (
          <span key={y} style={{ left: `${((y * 12 - start) / (end - start)) * 100}%` }}>{y}</span>
        ))}
      </div>
    </nav>
  );
}

export function Projects() {
  return (
    <section
      id="projects"
      className="pf-sec pf-night pf-projects-sec"
      aria-labelledby="pf-projects-title"
      data-spy-world={projects[0]?.slug ?? ''}
      data-spy-nav="projects"
    >
      <Join v={2} />
      <div className="pf-wrap pf-frame pf-projects-head">
        <Reveal>
          <SheetHead no={sheet('projects')} label="Projects" />
          <h2 id="pf-projects-title" className="pf-h2">
            <Accent text={`${blurb('projects')}.`} word="built" />
          </h2>
          <p className="pf-projects-note pf-mono">
            {projects.length}{' '}plates. Each one carries the project&apos;s building from the Explore World.
          </p>
        </Reveal>
      </div>
      <ol className="pf-projects">
        {projects.map((p, i) => {
          const b = buildingFor(p.slug);
          return (
            <li key={p.slug} id={p.slug} className="pf-project" data-plate={p.slug} data-spy-world={p.slug} data-spy-nav="projects">
              <div className="pf-band pf-onplate" data-no={pad2(i + 1)}>
                <div className="pf-wrap pf-band-inner">
                  <Reveal className="pf-band-text">
                    <p className="pf-band-meta pf-mono">
                      <span>
                        Plate {pad2(i + 1)} / {pad2(projects.length)}
                      </span>
                      <span aria-hidden="true" className="pf-rule" />
                      {p.status ? <span className="pf-status">{p.status}</span> : null}
                    </p>
                    <h3 className="pf-band-name">{p.name}</h3>
                    <p className="pf-band-tagline">{p.tagline}</p>
                    <p className="pf-band-problem">{p.problem}</p>
                    <TransitLine stack={p.stack} />
                    <p className="pf-band-go">
                      <Link href={`/portfolio/work/${p.slug}`} className="pf-cta">
                        <span className="pf-cta-face">
                          Read the case study <span aria-hidden="true" className="pf-btn-icon">→</span>
                        </span>
                        <span className="sr-only">: {p.name}</span>
                      </Link>
                    </p>
                  </Reveal>
                </div>
                {b ? (
                  <div className="pf-band-art">
                    <BuildingPortrait
                      spec={b.spec}
                      label={`Pixel-art portrait of the ${b.label} building in the town`}
                      maxScale={5}
                      className="pf-portrait-band"
                    />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Skill label -> the exact stack entries that count as using it. Anything not listed matches only its own name. */
const STACK_ALIAS: Record<string, readonly string[]> = {
  'TypeScript / JavaScript': ['TypeScript'],
  'Node.js / Express': ['Node.js'],
  'GraphQL (Apollo)': ['GraphQL'],
  'AWS (EC2, S3)': ['AWS'],
  'Stripe payments': ['Stripe', 'Stripe Connect'],
  'LLM API integration': ['OpenAI API'],
};
/** The projects whose stack[] names this skill. A skill with no project beside it is simply not named in a project stack. */
const usedIn = (item: string) => {
  const names = STACK_ALIAS[item] ?? [item];
  return projects.map((p, i) => ({ p, n: i + 1 })).filter(({ p }) => p.stack.some((t) => names.includes(t)));
};

export function Skills() {
  return (
    <section id="skills" className="pf-sec pf-night2 v7-skills" aria-labelledby="pf-skills-title" data-spy-world="skills" data-spy-nav="skills">
      <div className="pf-wrap v7-skills-grid">
        <Reveal className="v7-skills-head">
          <p className="v7-eyebrow pf-mono">Skills</p>
          <h2 id="pf-skills-title" className="v7-h2">
            <Accent text={`${blurb('skills')}.`} word="plug" />
          </h2>
          <p className="v7-skills-note">
            A number beside a skill is a project whose stack names it.
          </p>
        </Reveal>
        <div className="v7-skill-groups">
          {skills.map((g, i) => (
            <Reveal key={g.label} className="v7-skill-group" delay={0.03 * (i % 3)}>
              <h3 className="v7-skill-label pf-mono">{g.label}</h3>
              <ul className="v7-skill-list">
                {g.items.map((it) => {
                  const used = usedIn(it);
                  return (
                    <li key={it}>
                      <span className="v7-skill-name">{it}</span>
                      {used.map(({ p, n }) => (
                        <a key={p.slug} href={`#${p.slug}`} className="v7-ref pf-mono" aria-label={`Used in ${p.name.split(':')[0]}`}>
                          {pad2(n)}
                        </a>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  const [local, domain] = site.email.split('@');
  return (
    <section id="contact" className="pf-sec pf-night v7-contact" aria-labelledby="pf-contact-title" data-spy-world="contact" data-spy-nav="contact">
      <ContactGlow className="v7-contact-glow">
        <div className="pf-wrap v7-contact-in">
          <Reveal>
            <p className="v7-eyebrow pf-mono">Contact</p>
            <h2 id="pf-contact-title" className="v7-h2 v7-contact-h">
              <Accent text={`${blurb('contact')}.`} word="hello" />
            </h2>
            <a href={`mailto:${site.email}`} className="v7-email" aria-label={site.email}>
              <span aria-hidden="true">{local}</span>
              <span aria-hidden="true">@{domain}</span>
            </a>
            <p className="v7-contact-body">{contact.body}</p>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="v7-contact-actions">
              <CopyEmail email={site.email} />
              <a href={site.linkedin} className="pf-btn" target="_blank" rel="noopener noreferrer">
                LinkedIn <span aria-hidden="true" className="pf-btn-icon">↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <CvButton className="pf-btn pf-btn-primary" />
            </div>
            <LocalTime zone="Asia/Karachi" place="Islamabad" />
          </Reveal>
        </div>
      </ContactGlow>
    </section>
  );
}

export function Quote() {
  return (
    <section className="pf-quote" aria-labelledby="pf-quote-title" data-spy-world="stone" data-spy-nav="contact">
      <QuoteScene />
      <QuoteSanctum />
      <div className="pf-wrap pf-quote-inner">
        <h2 id="pf-quote-title" className="pf-quote-title">A line I keep</h2>
        <figure className="pf-quote-figure">
          <blockquote>
            <ScriptText as="p" lang="ur" className="pf-quote-ur" fontClass={nastaliq.className}>
              {quote.ur}
            </ScriptText>
          </blockquote>
          <figcaption className="pf-quote-translations">
            <span className="sr-only">Translations</span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">English</span>
              <span lang="en" className="pf-quote-en">{quote.en}</span>
            </span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">العربية · Arabic</span>
              <ScriptText lang="ar" className="pf-quote-ar" fontClass={amiri.className}>
                {quote.ar}
              </ScriptText>
            </span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">Español · Spanish</span>
              <span lang="es" className="pf-quote-es">{quote.es}</span>
            </span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="pf-footer pf-sec pf-night">
      <div className="pf-wrap pf-frame pf-footer-inner">
        <div className="pf-colophon">
          <p className="pf-footer-name">{site.name}</p>
          <p className="pf-mono pf-footer-meta">
            {site.role} · {site.location}
          </p>
        </div>
        <ul className="pf-footer-links">
          <li>
            <ModeLink mode="world" href="/world" className="pf-btn pf-btn-primary">
              Explore the world <span aria-hidden="true" className="pf-rift-glyph" />
            </ModeLink>
          </li>
          <li>
            <a href={`mailto:${site.email}`} className="pf-link-light">Email</a>
          </li>
          <li>
            <a href={site.linkedin} className="pf-link-light" target="_blank" rel="noopener noreferrer">
              LinkedIn<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
          <li>
            <Link href="/" className="pf-link-light">Choose a mode</Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
