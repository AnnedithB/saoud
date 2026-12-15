import type { CSSProperties } from 'react';
import { chapters, experience, type Job } from '@/content/profile';
import { parityFigures, roleId } from '../data';
import { Reveal } from '../motion';
import { Accent } from '../ornaments';

const blurb = (id: string) => chapters.find((c) => c.id === id)?.blurb ?? '';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Months since year zero for "Jun 2026". An end date counts its own month; "Present" runs to the build date. */
function monthIndex(t: string, end: boolean) {
  if (t === 'Present') {
    const d = new Date();
    return d.getFullYear() * 12 + d.getMonth() + 1;
  }
  const [m, y] = t.split(' ');
  return Number(y) * 12 + MON.indexOf(m) + (end ? 1 : 0);
}

/** The whole career as one scale, so every role's bar in the margin is drawn against the same axis. */
function careerScale(jobs: readonly Job[]) {
  const start = Math.min(...jobs.map((j) => monthIndex(j.from, false)));
  const end = Math.max(...jobs.map((j) => monthIndex(j.to, true)));
  const at = (m: number) => ((m - start) / (end - start)) * 100;
  const years: { y: number; x: number }[] = [];
  for (let y = Math.ceil(start / 12); y * 12 < end; y++) years.push({ y, x: at(y * 12) });
  return { at, years };
}

/** Margin axis: decoration only, the dates are written out above it. */
function Axis({ job, scale }: { job: Job; scale: ReturnType<typeof careerScale> }) {
  const a = scale.at(monthIndex(job.from, false));
  const b = scale.at(monthIndex(job.to, true));
  return (
    <div className="xp-axis" aria-hidden="true">
      <i className="xp-axis-span" style={{ left: `${a}%`, width: `${b - a}%` }} />
      {scale.years.map(({ y, x }) => (
        <span key={y} className="xp-axis-year" style={{ left: `${x}%` }}>{y}</span>
      ))}
    </div>
  );
}

/** Switch parity chart: one square per scenario, so the proportion is seen, not only told. */
function Parity({ p }: { p: NonNullable<ReturnType<typeof parityFigures>> }) {
  return (
    <figure className="xp-parity" aria-label="Migration validation at Switch Communications">
      <div className="xp-chart">
        <p className="xp-verdict">
          <span className="pf-it">{p.unexpected} unexpected</span> differences.
        </p>
        <p className="xp-sub muted">
          {p.scenarios} parity scenarios: {p.identical} identical, {p.approved} approved differences.
        </p>
        <div
          className="xp-plate"
          role="img"
          aria-label={`Chart of ${p.scenarios} parity scenarios, one square each: ${p.identical} identical, ${p.approved} approved differences, ${p.unexpected} unexpected.`}
        >
          {Array.from({ length: p.scenarios }, (_, i) => (
            <i key={i} className={i < p.identical ? 'xp-sq' : 'xp-sq xp-sq-diff'} style={{ '--i': i } as CSSProperties} />
          ))}
        </div>
      </div>
      <figcaption className="xp-key">
        <p className="label">Validated migration</p>
        <dl>
          <div>
            <dt><i className="xp-sq" aria-hidden="true" />Identical</dt>
            <dd>{p.identical}</dd>
          </div>
          <div>
            <dt><i className="xp-sq xp-sq-diff" aria-hidden="true" />Approved differences</dt>
            <dd>{p.approved}</dd>
          </div>
          <div>
            <dt>Unexpected</dt>
            <dd>{p.unexpected}</dd>
          </div>
          <div>
            <dt>Automated tests</dt>
            <dd>{p.tests}</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  );
}

export function Experience() {
  const roles = experience.map((j) => ({ ...j, id: roleId(j) }));
  const parity = parityFigures();
  const scale = careerScale(experience);
  return (
    <section
      id="experience"
      className="sec"
      aria-labelledby="pf-exp-title"
      data-spy-world={roles[0]?.id ?? ''}
      data-spy-nav="experience"
    >
      <div className="pf-wrap">
        <Reveal>
          <header className="opener">
            <p className="label opener-label">Experience</p>
            <h2 id="pf-exp-title" className="h2">
              <Accent text={`${blurb('experience')}.`} word="thread" />
            </h2>
          </header>
        </Reveal>
        <ol className="xp-ledger">
          {roles.map((r) => (
            <li key={r.id} id={r.id} className="xp-role" data-spy-world={r.id} data-spy-nav="experience">
              <Reveal className="xp-when">
                <p className="xp-dates">
                  <time>{r.from}</time>
                  <span aria-hidden="true"> – </span>
                  <span className="sr-only"> to </span>
                  {r.to === 'Present' ? <span className="xp-now">{r.to}</span> : <time>{r.to}</time>}
                </p>
                <p className="xp-place muted">{r.place}</p>
                <Axis job={r} scale={scale} />
              </Reveal>
              <Reveal className="xp-main">
                <h3 className="h3">{r.org}</h3>
                <p className="xp-title">{r.role}</p>
                <p className="lede xp-summary">{r.summary}</p>
                <ul className="xp-points">
                  {r.points.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </Reveal>
              {parity && r.org === parity.org ? (
                <Reveal className="xp-moment">
                  <Parity p={parity} />
                </Reveal>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
