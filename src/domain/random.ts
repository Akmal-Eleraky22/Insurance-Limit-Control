/** Seeded generators so every run of the stand-in data and simulations is reproducible. */

/** mulberry32-style sequence (used by the data generator). */
export function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value-by-index hash in [0,1) (Synapse V7 `rnd`). Same index, same value. */
export function rnd(i: number): number {
  return (((Math.sin(i * 127.1 + 91.7) * 43758.5453) % 1) + 1) % 1;
}
