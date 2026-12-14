'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { Job } from '@/content/profile';
import { GOTO_EVENT } from './hash-nav';

type Role = Job & { id: string };

/**
 * Experience as a route: a dashed line with a waypoint per role (newest first). Each role can be opened for its detail; the detail stays in the DOM
 * (inert while closed) so it is indexable and the open/close is a pure CSS height transition.
 */
export function Timeline({ roles, extras }: { roles: readonly Role[]; extras?: Readonly<Record<string, ReactNode>> }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(roles.length ? [roles[0].id] : []));

  useEffect(() => {
    const ids = new Set(roles.map((r) => r.id));
    const reveal = (id: string) => {
      if (ids.has(id)) setOpen((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    };
    const onGoto = (e: Event) => reveal(String((e as CustomEvent).detail));
    window.addEventListener(GOTO_EVENT, onGoto);
    return () => window.removeEventListener(GOTO_EVENT, onGoto);
  }, [roles]);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ol className="pf-timeline">
      {roles.map((r, i) => {
        const isOpen = open.has(r.id);
        const current = r.to === 'Present';
        return (
          <li
            key={r.id}
            id={r.id}
            className={`pf-role${isOpen ? ' is-open' : ''}${current ? ' is-current' : ''}`}
            data-spy-world={r.id}
            data-spy-nav="experience"
          >
            <div className="pf-role-when">
              <span className="pf-mono">
                <time>{r.from}</time>
                <span aria-hidden="true"> – </span>
                <span className="sr-only"> to </span>
                {current ? <span className="pf-role-now">{r.to}</span> : <time>{r.to}</time>}
              </span>
              <span className="pf-role-place">{r.place}</span>
            </div>
            <div className="pf-role-node" aria-hidden="true">
              <span />
            </div>
            <div className="pf-role-body">
              <p className="pf-role-index pf-mono" aria-hidden="true">
                Stop {String(roles.length - i).padStart(2, '0')}
              </p>
              <h3 className="pf-role-org">{r.org}</h3>
              <p className="pf-role-title">{r.role}</p>
              <p className="pf-role-summary">{r.summary}</p>
              {extras?.[r.id] ?? null}
              <button
                type="button"
                className="pf-role-toggle"
                aria-expanded={isOpen}
                aria-controls={`${r.id}-detail`}
                onClick={() => toggle(r.id)}
              >
                <span className="pf-plus" aria-hidden="true" />
                {isOpen ? 'Hide detail' : 'Show detail'}
                <span className="sr-only"> for {r.org}</span>
              </button>
              <div id={`${r.id}-detail`} className="pf-role-detail" inert={!isOpen}>
                <div>
                  <ul className="pf-role-points">
                    {r.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
