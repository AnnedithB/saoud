import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { projects, site } from '@/content/profile';
import { buildingFor, pad2, projectNeighbours } from '@/components/portfolio/data';
import { CaseIndex } from '@/components/portfolio/case-index';
import { Reveal } from '@/components/portfolio/motion';
import { Join } from '@/components/portfolio/ornaments';
import { BuildingPortrait } from '@/components/portfolio/pixel/building-portrait';
import { TransitLine } from '@/components/portfolio/transit-line';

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
      <header className="pf-case-hero pf-sec pf-onplate" data-plate={p.slug}>
        <div className="pf-wrap pf-case-hero-in">
          <nav aria-label="Breadcrumb" className="pf-crumbs pf-mono">
            <ol>
              <li>
                <Link href="/portfolio#projects" className="pf-fingerpost">
                  <span aria-hidden="true">←</span> All projects
                </Link>
              </li>
              <li aria-current="page">
                Plate {no} / {total}
              </li>
            </ol>
          </nav>
          <h1 id="pf-case-title" className="pf-case-title">{p.name}</h1>
          <p className="pf-case-tagline">{p.tagline}</p>
          <dl className="pf-case-meta pf-mono">
            <div>
              <dt>Plate</dt>
              <dd>{no} / {total}</dd>
            </div>
            {p.status ? (
              <div>
                <dt>Status</dt>
                <dd>{p.status}</dd>
              </div>
            ) : null}
            {p.writeup ? (
              <div>
                <dt>Earlier write-up</dt>
                <dd>{host(p.writeup)}</dd>
              </div>
            ) : null}
          </dl>
          <div className="pf-case-links">
            <Link href={`/world#${b?.hash ?? p.slug}`} prefetch={false} className="pf-btn pf-btn-primary" data-rift="enter">
              See it in the world <span aria-hidden="true" className="pf-btn-icon">→</span>
            </Link>
            {p.writeup ? (
              <a href={p.writeup} className="pf-btn" target="_blank" rel="noopener noreferrer">
                Earlier write-up on {host(p.writeup)}
                <span aria-hidden="true" className="pf-btn-icon">↗</span>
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

      <div className="pf-sec pf-night v7-case pf-case-bodywrap" data-plate={p.slug}>
        <Join v={1} />
        <div className="pf-wrap pf-case-grid">
          <div className="pf-case-aside">
            <CaseIndex items={SECTIONS} />
          </div>
          <div className="pf-case-main">
            <section id="problem" className="pf-field" aria-labelledby="pf-case-problem">
              <Reveal>
                <h2 id="pf-case-problem" className="pf-field-h">
                  <span className="pf-field-no pf-mono">01</span>
                  <span className="pf-field-label pf-mono">The problem</span>
                  <span aria-hidden="true" className="pf-rule" />
                </h2>
                <p className="pf-case-lead">{p.problem}</p>
              </Reveal>
            </section>
            <section id="approach" className="pf-field" aria-labelledby="pf-case-approach">
              <Reveal>
                <h2 id="pf-case-approach" className="pf-field-h">
                  <span className="pf-field-no pf-mono">02</span>
                  <span className="pf-field-label pf-mono">The approach</span>
                  <span aria-hidden="true" className="pf-rule" />
                </h2>
                <p className="pf-case-text">{p.approach}</p>
              </Reveal>
            </section>
            <section id="stack" className="pf-field" aria-labelledby="pf-case-stack">
              <Reveal>
                <h2 id="pf-case-stack" className="pf-field-h">
                  <span className="pf-field-no pf-mono">03</span>
                  <span className="pf-field-label pf-mono">Stack</span>
                  <span aria-hidden="true" className="pf-rule" />
                </h2>
                <p className="pf-field-note pf-mono">
                  {p.stack.length} {p.stack.length === 1 ? 'station' : 'stations'}, in the order the project lists them.
                </p>
                <TransitLine stack={p.stack} size="lg" />
              </Reveal>
            </section>
            {p.writeup ? (
              <p className="pf-case-note">
                An earlier write-up of {p.name} lives on{' '}
                <a href={p.writeup} className="pf-link" target="_blank" rel="noopener noreferrer">
                  {host(p.writeup)}
                  <span className="sr-only"> (external site, opens in a new tab)</span>
                </a>
                .
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <nav aria-label="More projects" className="pf-case-nav pf-sec pf-night v7-case" data-plate={p.slug}>
        <p className="pf-case-back pf-mono pf-wrap">
          <Link href="/portfolio#projects" className="pf-link">Back to all projects</Link>
        </p>
        <div className="pf-case-nav-grid">
          <Link href={`/portfolio/work/${prev.slug}`} className="pf-case-nav-link pf-onplate" data-plate={prev.slug} rel="prev">
            <span className="pf-case-nav-in">
              <span className="pf-mono pf-case-nav-label">
                <span aria-hidden="true">← </span>Previous project
              </span>
              <span className="pf-case-nav-name">{prev.name}</span>
              <span className="pf-case-nav-tag">{prev.tagline}</span>
            </span>
          </Link>
          <Link href={`/portfolio/work/${next.slug}`} className="pf-case-nav-link pf-onplate is-next" data-plate={next.slug} rel="next">
            <span className="pf-case-nav-in">
              <span className="pf-mono pf-case-nav-label">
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
