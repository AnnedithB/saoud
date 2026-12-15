import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { projects, site } from '@/content/profile';
import { buildingFor, pad2, projectNeighbours } from '@/components/portfolio/data';
import { CaseIndex } from '@/components/portfolio/case-index';
import { Reveal } from '@/components/portfolio/motion';
import { BuildingPortrait } from '@/components/portfolio/pixel/building-portrait';
import { TransitLine } from '@/components/portfolio/transit-line';
import '@/components/portfolio/css/projects.css';
import '@/components/portfolio/css/case.css';

export const dynamicParams = false;

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = projects.find((x) => x.slug === slug);
  if (!p) return {};
  const title = `${p.name} | ${site.name}`;
  const description = `${p.tagline}. ${p.problem}`;
  return {
    title,
    description,
    alternates: { canonical: `/portfolio/work/${p.slug}` },
    openGraph: { title, description, url: `/portfolio/work/${p.slug}`, siteName: site.name, type: 'article' },
  };
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const SECTIONS = [
  { id: 'problem', no: '01', label: 'The problem' },
  { id: 'approach', no: '02', label: 'The approach' },
  { id: 'stack', no: '03', label: 'Stack' },
] as const;

/** A field's heading: the same label on a copper rule as every section opener. */
function FieldHead({ id, no, label }: { id: string; no: string; label: string }) {
  return (
    <h2 id={id} className="label opener-label pf-field-h">
      <span className="pf-field-no">{no}</span>
      {label}
    </h2>
  );
}

export default async function CaseStudy({ params }: Props) {
  const { slug } = await params;
  const p = projects.find((x) => x.slug === slug);
  if (!p) notFound();
  const b = buildingFor(p.slug);
  const { index, prev, next } = projectNeighbours(p.slug);
  const no = pad2(index + 1);
  const total = pad2(projects.length);

  return (
    <article className="pf-case" aria-labelledby="pf-case-title">
      <header className="pf-case-hero pf-onplate" data-plate={p.slug} data-no={no}>
        <div className="pf-wrap pf-case-hero-in">
          <nav aria-label="Breadcrumb" className="pf-crumbs pf-mono">
            <ol>
              <li>
                <Link href="/portfolio#projects" className="link">
                  <span aria-hidden="true">←</span> All projects
                </Link>
              </li>
              <li aria-current="page">
                Plate {no} / {total}
              </li>
            </ol>
          </nav>
          {p.status ? <p className="label pf-case-status">{p.status}</p> : null}
          <h1 id="pf-case-title" className="pf-case-title">{p.name}</h1>
          <p className="pf-case-tagline">{p.tagline}</p>
          <div className="pf-case-links">
            <Link href={`/world#${b?.hash ?? p.slug}`} prefetch={false} className="btn btn-solid" data-rift="enter">
              See it in the world <span aria-hidden="true" className="btn-icon">→</span>
            </Link>
            {p.writeup ? (
              <a href={p.writeup} className="btn" target="_blank" rel="noopener noreferrer">
                Earlier write-up on {host(p.writeup)}
                <span aria-hidden="true" className="btn-icon">↗</span>
                <span className="sr-only"> (external site, opens in a new tab)</span>
              </a>
            ) : null}
          </div>
        </div>
        {b ? (
          <div className="pf-band-art pf-case-art">
            <BuildingPortrait
              spec={b.spec}
              label={`Pixel-art portrait of the ${b.label} building in the town`}
              maxScale={10}
              className="pf-portrait-band"
            />
          </div>
        ) : null}
      </header>

      <div className="pf-case-body" data-plate={p.slug}>
        <div className="pf-wrap pf-case-grid">
          <div className="pf-case-aside">
            <CaseIndex items={SECTIONS} />
          </div>
          <div className="pf-case-main">
            <section id="problem" className="pf-field" aria-labelledby="pf-case-problem">
              <Reveal>
                <FieldHead id="pf-case-problem" no="01" label="The problem" />
                <p className="pf-case-lead">{p.problem}</p>
              </Reveal>
            </section>
            <section id="approach" className="pf-field" aria-labelledby="pf-case-approach">
              <Reveal>
                <FieldHead id="pf-case-approach" no="02" label="The approach" />
                <p className="pf-case-text">{p.approach}</p>
              </Reveal>
            </section>
            <section id="stack" className="pf-field" aria-labelledby="pf-case-stack">
              <Reveal>
                <FieldHead id="pf-case-stack" no="03" label="Stack" />
                <p className="pf-field-note pf-mono muted">
                  {p.stack.length} {p.stack.length === 1 ? 'station' : 'stations'}, in the order the project lists them.
                </p>
                <TransitLine stack={p.stack} size="lg" />
              </Reveal>
            </section>
          </div>
        </div>
      </div>

      <nav aria-label="More projects" className="pf-case-nav" data-plate={p.slug}>
        <p className="pf-case-back pf-mono pf-wrap">
          <Link href="/portfolio#projects" className="link">Back to all projects</Link>
        </p>
        <div className="pf-case-nav-grid">
          <Link href={`/portfolio/work/${prev.slug}`} className="pf-case-nav-link pf-onplate" data-plate={prev.slug} rel="prev">
            <span className="pf-case-nav-in">
              <span className="label">
                <span aria-hidden="true">← </span>Previous project
              </span>
              <span className="pf-case-nav-name">{prev.name}</span>
              <span className="pf-case-nav-tag">{prev.tagline}</span>
            </span>
          </Link>
          <Link href={`/portfolio/work/${next.slug}`} className="pf-case-nav-link pf-onplate is-next" data-plate={next.slug} rel="next">
            <span className="pf-case-nav-in">
              <span className="label">
                Next project<span aria-hidden="true"> →</span>
              </span>
              <span className="pf-case-nav-name">{next.name}</span>
              <span className="pf-case-nav-tag">{next.tagline}</span>
            </span>
          </Link>
        </div>
      </nav>
    </article>
  );
}
