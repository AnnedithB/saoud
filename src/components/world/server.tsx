import { about, contact, experience, projects, quote, site } from '@/content/profile';
import { skills as SKILL_GROUPS } from '@/content/profile';
import { amiri, nastaliq } from '@/fonts/script';
import { SanctumAtmosphere } from '@/components/sanctum/sanctum-motes';

/**
 * Server-rendered town content: pixel dialogs opened from buildings, and a visually-hidden text
 * mirror (SEO + screen readers). All copy comes from src/content/profile.ts.
 */

function Dialog({ id, title, eyebrow, children }: { id: string; title: string; eyebrow: string; children: React.ReactNode }) {
  return (
    <dialog id={id} className="pixel-dialog" aria-labelledby={`${id}-t`}>
      <form method="dialog" className="pixel-dialog-bar">
        <p className="pixel-dialog-eyebrow">{eyebrow}</p>
        <button className="pixel-dialog-close" aria-label="Close">
          CLOSE
        </button>
      </form>
      <div className="pixel-dialog-body">
        <h2 id={`${id}-t`} className="pixel-dialog-title">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

const Job = ({ org }: { org: string }) => {
  const j = experience.find((x) => x.org === org)!;
  return (
    <>
      <p className="pixel-dialog-meta">
        {j.from} - {j.to} / {j.place}
      </p>
      <p className="mt-3 text-paper/85">{j.summary}</p>
      <ul className="pixel-list">
        {j.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </>
  );
};

export function Dialogs() {
  return (
    <>
      <Dialog id="dlg-welcome" eyebrow="Explorer's handbook" title={site.name}>
        <p className="pixel-dialog-lead">{site.thesis}</p>
        <p className="mt-2">{site.sub}</p>
        <h3 className="mt-5 pixel-subtitle">Getting around</h3>
        <ul className="pixel-list">
          <li>Walk with WASD or the arrow keys, or click / tap where you want to go.</li>
          <li>Walk up to a door, a person or a glowing object and press E (or tap the prompt) to interact.</li>
          <li>The minimap (bottom right) shows where you are; the MAP button, or the Wayfinder table in the square, opens the full map and lets you jump anywhere.</li>
        </ul>
        <h3 className="mt-5 pixel-subtitle">Where things are</h3>
        <ul className="pixel-list">
          <li>Work street (north): the three places I have worked, oldest first. The Switch office holds the Parity Board.</li>
          <li>Project quarter (east): one building per project, each with its case study.</li>
          <li>Home and the library (west): about me and my degree. The workshop (south) holds my skills.</li>
          <li>The lighthouse (south-east): contact details and my CV.</li>
        </ul>
        <h3 className="mt-5 pixel-subtitle">Just for fun (all optional)</h3>
        <ul className="pixel-list">
          <li>Villagers give small quests; the JOURNAL tracks them. Fishing at the dock, an old stone in the ruins, two hidden places, and a dragon that circles above the wizard&rsquo;s hill.</li>
          <li>The railway: climb the stairs at a station (Town Square, Castle Foot, Project Quarter, Lantern Quarter) and press E when the train is in. It runs the whole loop; press ESC or GET OFF AT NEXT STOP to step down.</li>
          <li>Kart racing: walk to a KART RACE gate to open the garage. Pick a course and a kart, then race eight rivals. Arrow keys or WASD steer in the direction you press, Space drifts, R puts you back on the road. The rivals learn from how you drive but never cheat. Sound is off until you switch it on (SOUND, bottom right).</li>
        </ul>
        <p className="mt-5 pixel-hint">
          In a hurry? <a className="pixel-link" data-rift="exit" href="/portfolio">Switch to the portfolio view</a> at any time with the PORTFOLIO button.
        </p>
      </Dialog>
      <dialog id="dlg-stone" className={`pixel-dialog stone-dialog ${nastaliq.variable} ${amiri.variable}`} aria-labelledby="dlg-stone-t" tabIndex={-1}>
        <SanctumAtmosphere />
        <div className="stone-stage">
          <p className="stone-eyebrow">The Runner&rsquo;s Stone</p>
          <div className="stone-body">
            <h2 id="dlg-stone-t" className="sr-only">
              An inscription on the Runner&rsquo;s Stone
            </h2>
            <p className="stone-urdu sanct-ur" lang="ur" dir="rtl">
              {quote.ur}
            </p>
            <p className="stone-roman" lang="ur-Latn">
              {quote.roman}
            </p>
            <dl className="stone-translations">
              <div>
                <dt>English</dt>
                <dd lang="en">{quote.en}</dd>
              </div>
              <div>
                <dt>العربية</dt>
                <dd className="stone-arabic" lang="ar" dir="rtl">
                  {quote.ar}
                </dd>
              </div>
              <div>
                <dt>Español</dt>
                <dd lang="es">{quote.es}</dd>
              </div>
            </dl>
          </div>
          <form method="dialog" className="stone-return">
            <button className="stone-return-btn" data-sanct-close>
              Return to the world
            </button>
          </form>
        </div>
      </dialog>
      <Dialog id="dlg-about" eyebrow="About" title={about.heading}>
        {about.paragraphs.map((p) => (
          <p key={p} className="mt-3 text-paper/85">
            {p}
          </p>
        ))}
        <p className="mt-4 text-paper/70">{site.intro}</p>
      </Dialog>
      <Dialog id="dlg-education" eyebrow="Education" title={about.education.degree}>
        <p className="mt-3 text-paper/85">{about.education.school}</p>
        <p className="mt-3 text-paper/70">{about.education.note}</p>
      </Dialog>
      <Dialog id="dlg-rubrixcode" eyebrow="Experience" title="RubrixCode: Full-Stack Software Engineer">
        <Job org="RubrixCode" />
      </Dialog>
      <Dialog id="dlg-freelance" eyebrow="Experience" title="Freelance: Full-Stack Software Engineer">
        <Job org="Freelance" />
      </Dialog>
      <Dialog id="dlg-switch" eyebrow="Experience" title="Switch Communications: Backend Software Engineer">
        <Job org="Switch Communications" />
        <h3 className="mt-6 pixel-subtitle">On the office wall: the Parity Board</h3>
        <p className="mt-3 text-paper/85">
          At Switch Communications I validated a carrier subscription-platform migration: the new system had to behave
          exactly like the old one, and anything different had to be explained.
        </p>
        <dl className="pixel-stats">
          <div>
            <dt>Tests</dt>
            <dd>154</dd>
          </div>
          <div>
            <dt>Scenarios</dt>
            <dd>188</dd>
          </div>
          <div>
            <dt>Identical</dt>
            <dd>173</dd>
          </div>
          <div>
            <dt>Approved diffs</dt>
            <dd>15</dd>
          </div>
        </dl>
        <p className="mt-4 text-paper/75">
          Unexpected differences: <strong className="text-paper">0</strong>. Each green cell on the board is a scenario
          that matched; each amber cell is a difference someone approved.
        </p>
      </Dialog>
      {projects.map((p) => (
        <Dialog key={p.slug} id={`dlg-${p.slug}`} eyebrow={p.status ? `Project / ${p.status}` : 'Project'} title={p.name}>
          <p className="pixel-dialog-meta">{p.tagline}</p>
          <p className="mt-4">
            <span className="pixel-label">The problem</span> <span className="text-paper/85">{p.problem}</span>
          </p>
          <p className="mt-4">
            <span className="pixel-label">The approach</span> <span className="text-paper/85">{p.approach}</span>
          </p>
          <ul className="pixel-chips" aria-label={`${p.name} stack`}>
            {p.stack.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {p.writeup ? (
            <a className="pixel-link" href={p.writeup} target="_blank" rel="noreferrer">
              Earlier write-up (opens sillylittletools.com)
            </a>
          ) : null}
        </Dialog>
      ))}
      <Dialog id="dlg-skills" eyebrow="Skills" title="The patch panel">
        <dl className="pixel-skills">
          {SKILL_GROUPS.map((g) => (
            <div key={g.label}>
              <dt>{g.label}</dt>
              <dd>{g.items.join(', ')}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
      <Dialog id="dlg-contact" eyebrow="Contact" title={contact.heading}>
        <p className="mt-3 text-paper/85">{contact.body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a className="pixel-button" href={`mailto:${site.email}`}>
            {site.email}
          </a>
          <a className="pixel-button pixel-button-ghost" href={site.linkedin} target="_blank" rel="noreferrer">
            LinkedIn
          </a>
        </div>
      </Dialog>
    </>
  );
}

/** Visually-hidden full text (SEO + screen readers); the visible world carries the same facts. */
export function TextMirror() {
  return (
    <div className="sr-only">
      <h1>
        {site.name}: {site.role}
      </h1>
      <p>{site.intro}</p>
      <h2>About</h2>
      {about.paragraphs.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <p>
        Education: {about.education.degree}, {about.education.school}.
      </p>
      <h2>Experience</h2>
      {experience.map((j) => (
        <div key={j.org}>
          <h3>
            {j.role}, {j.org} ({j.from} - {j.to})
          </h3>
          <ul>
            {j.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ))}
      <h2>Projects</h2>
      {projects.map((p) => (
        <div key={p.slug}>
          <h3>
            {p.name}
            {p.status ? ` (${p.status})` : ''}
          </h3>
          <p>{p.problem}</p>
          <p>{p.approach}</p>
          <p>Stack: {p.stack.join(', ')}</p>
        </div>
      ))}
      <h2>Skills</h2>
      {SKILL_GROUPS.map((g) => (
        <p key={g.label}>
          {g.label}: {g.items.join(', ')}
        </p>
      ))}
      <h2>Contact</h2>
      <p>
        <a href={`mailto:${site.email}`}>{site.email}</a> <a href={site.linkedin}>LinkedIn</a> <a href="/portfolio">Portfolio view</a>
      </p>
    </div>
  );
}
