/**
 * Race events for audio, haptics and impact frames. The queue is a fixed pool: an event object is only valid until
 * the next stepRace call, so consumers must copy what they keep.
 */
export type RaceEventType =
  | 'lights' // a: lit lamps 1..3
  | 'go'
  | 'start-boost'
  | 'checkpoint' // a: gate index
  | 'lap' // a: lap time (s)
  | 'final-lap'
  | 'finish' // a: finishing place
  | 'coin' // a: coins held
  | 'boost' // a: 1..3 drift tier released, 0 boost pad
  | 'drift-tier' // a: tier reached 1..3
  | 'great-drift' // a: peak charge (rad*s)
  | 'overtake' // id passed racer a
  | 'wall' // a: impact speed (px/s)
  | 'bump' // id hit racer; a: closing speed
  | 'respawn';

export type RaceEvent = { type: RaceEventType; id: number; a: number; x: number; y: number };
export type EventQueue = { list: RaceEvent[]; pool: RaceEvent[] };

export function newEventQueue(capacity = 128): EventQueue {
  const pool: RaceEvent[] = [];
  for (let i = 0; i < capacity; i++) pool.push({ type: 'go', id: 0, a: 0, x: 0, y: 0 });
  return { list: [], pool };
}

export function emit(q: EventQueue, type: RaceEventType, id: number, a: number, x: number, y: number) {
  const i = q.list.length;
  if (i >= q.pool.length) return;
  const e = q.pool[i];
  e.type = type;
  e.id = id;
  e.a = a;
  e.x = x;
  e.y = y;
  q.list.push(e);
}
