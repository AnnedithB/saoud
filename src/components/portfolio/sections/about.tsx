import { about } from '@/content/profile';
import { Reveal } from '../motion';
import { Accent } from '../ornaments';

export function About() {
  const edu = about.education;
  return (
    <section id="about" className="sec sec-alt" aria-labelledby="pf-about-title" data-spy-world="about" data-spy-nav="about">
      <div className="pf-wrap ab-grid">
        <Reveal className="ab-head">
          <header className="opener">
            <p className="label opener-label">About</p>
            <h2 id="pf-about-title" className="h2">
              <Accent text={about.heading} word="machinery" />
            </h2>
          </header>
        </Reveal>
        <Reveal className="ab-body" delay={0.06}>
          <p className="ab-first">{about.paragraphs[0]}</p>
          {about.paragraphs.slice(1).map((t) => (
            <p key={t} className="ab-para muted">{t}</p>
          ))}
        </Reveal>
        <Reveal className="ab-margin" delay={0.1}>
          <article id="education" className="ab-note" data-spy-world="education" data-spy-nav="about" aria-labelledby="pf-edu-title">
            <p className="label">Education</p>
            <h3 id="pf-edu-title" className="ab-degree">{edu.degree}</h3>
            <p className="muted">{edu.school}</p>
            <p className="muted">{edu.note}</p>
            <p>
              <a href="#autest" className="link">
                Read about AuTest <span aria-hidden="true" className="btn-icon">→</span>
              </a>
            </p>
          </article>
        </Reveal>
      </div>
    </section>
  );
}
