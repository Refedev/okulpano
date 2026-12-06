export const QUARTER_MS = 10000;
export const TURN_MS = 4 * QUARTER_MS;
export const ROTATION_COLORS = ['#65e2b6', '#fbd084', '#8dcfff', '#f4a6cf'];

export function rotationFrame(elapsed, pageCount) {
 const count = Math.max(1, Number(pageCount) || 1);
 const safe = Math.max(0, Number(elapsed) || 0);
 const turn = Math.floor(safe / TURN_MS);
 const quarter = Math.floor(safe % TURN_MS / QUARTER_MS);
 return {
  turn,
  pageIndex: turn % count,
  quarter,
  group: Math.floor(turn / count) * 4 + quarter,
  elapsedInTurn: safe % TURN_MS,
  elapsed: safe
 };
}

export function quarterPage(length, limit, rotation, interval = QUARTER_MS) {
 const groups = Math.max(1, Math.ceil(length / limit));
 return (rotation?.group ?? Math.floor(Date.now() / interval)) % groups;
}
