'use client';

import { useEffect, useState } from 'react';

/** The time where I am: useful when planning a call, and the one live thing on the page. */
export function LocalTime({ zone, place }: { zone: string; place: string }) {
  const [t, setT] = useState('');
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone });
    const tick = () => setT(fmt.format(new Date()));
    tick();
    const id = window.setInterval(tick, 20000);
    return () => window.clearInterval(id);
  }, [zone]);
  return (
    <p className="ct-time">
      {place}
      <span aria-hidden="true"> · </span>
      <span className="ct-time-v" aria-live="off">{t || '     '}</span>
      {t ? <span> now</span> : null}
    </p>
  );
}
