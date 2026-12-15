import { chapters, projects, skills } from '@/content/profile';
import { Reveal } from '../motion';
import { Accent } from '../ornaments';

const blurb = (id: string) => chapters.find((c) => c.id === id)?.blurb ?? '';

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
  return projects.filter((p) => p.stack.some((t) => names.includes(t)));
};

export function Skills() {
  return (
    <section id="skills" className="sec sec-alt" aria-labelledby="pf-skills-title" data-spy-world="skills" data-spy-nav="skills">
      <div className="pf-wrap">
        <Reveal>
          <header className="opener">
            <p className="label opener-label">Skills</p>
            <h2 id="pf-skills-title" className="h2">
              <Accent text={`${blurb('skills')}.`} word="plug" />
            </h2>
            <p className="muted sk-note">A project is named beside a skill when its stack lists it.</p>
          </header>
        </Reveal>
        <div className="sk-index">
          {skills.map((g, i) => (
            <Reveal key={g.label} className="sk-group" delay={0.03 * (i % 2)}>
              <h3 className="label">{g.label}</h3>
              <ul>
                {g.items.map((it) => (
                  <li key={it} className="sk-row">
                    <span className="sk-name">{it}</span>
                    <span className="sk-used">
                      {usedIn(it).map((p) => (
                        <a key={p.slug} href={`#${p.slug}`} className="sk-mark">
                          {p.name.split(':')[0]}
                        </a>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
