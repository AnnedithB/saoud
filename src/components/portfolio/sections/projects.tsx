import Link from 'next/link';
import { chapters, projects } from '@/content/profile';
import { buildingFor, pad2 } from '../data';
import { Reveal } from '../motion';
import { Accent } from '../ornaments';
import { BuildingPortrait } from '../pixel/building-portrait';
import { TransitLine } from '../transit-line';
import '../css/projects.css';

const blurb = (id: string) => chapters.find((c) => c.id === id)?.blurb ?? '';

export function Projects() {
  return (
    <section
      id="projects"
      className="sec pf-projects-sec"
      aria-labelledby="pf-projects-title"
      data-spy-world={projects[0]?.slug ?? ''}
      data-spy-nav="projects"
    >
      <div className="pf-wrap">
        <Reveal>
          <header className="opener">
            <p className="label opener-label">Projects</p>
            <h2 id="pf-projects-title" className="h2">
              <Accent text={`${blurb('projects')}.`} word="built" />
            </h2>
          </header>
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
                    <p className="pf-band-meta label">
                      <span>
                        Plate {pad2(i + 1)} / {pad2(projects.length)}
                      </span>
                      <span aria-hidden="true" className="pf-band-rule" />
                      {p.status ? <span className="pf-status">{p.status}</span> : null}
                    </p>
                    <h3 className="pf-band-name">{p.name}</h3>
                    <p className="pf-band-tagline">{p.tagline}</p>
                    <p className="pf-band-problem">{p.problem}</p>
                    <TransitLine stack={p.stack} />
                    <p className="pf-band-go">
                      <Link href={`/portfolio/work/${p.slug}`} className="pf-cta">
                        <span className="pf-cta-face btn btn-solid">
                          Read the case study <span aria-hidden="true" className="btn-icon">→</span>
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
