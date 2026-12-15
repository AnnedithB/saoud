import { experience, site } from '@/content/profile';
import { AtlasPlate } from '../atlas-inset';
import { roleId } from '../data';
import { Accent } from '../ornaments';

/**
 * The opening sheet: a title line, the thesis, one action, and the engraved plan of the town beside it.
 * The only ways into the world from here are the header button and the diamond on the map.
 */
export function Hero() {
  const now = experience.find((j) => j.to === 'Present');
  return (
    <section id="top" className="sec hr" aria-labelledby="pf-hero-title" data-spy-world="start" data-spy-nav="" data-noflash>
      <div className="pf-wrap">
        <div className="hr-grid">
          <div className="hr-copy">
            <p className="hr-legend">
              <span className="hr-name">{site.name}</span>
              <span className="label">{site.role}</span>
            </p>
            <h1 id="pf-hero-title" className="hr-title">
              <Accent text={site.thesis} word="prove" />
            </h1>
            <p className="lede muted hr-sub">{site.sub}</p>
            <div className="hr-actions">
              <a href={`mailto:${site.email}`} className="btn btn-solid">
                Write to me <span aria-hidden="true" className="btn-icon">→</span>
              </a>
              <a href="#projects" className="link">
                See the projects
              </a>
            </div>
          </div>
          <AtlasPlate />
        </div>
        {now ? (
          <p className="hr-now">
            <span className="label">Now</span>
            <span>
              {now.role} at{' '}
              <a href={`#${roleId(now)}`} className="link">
                {now.org}
              </a>
              <span className="pf-mono muted hr-since"> · since {now.from}</span>
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
