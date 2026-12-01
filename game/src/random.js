// A small seeded generator (mulberry32) so a screenshot seed always stages the
// same frame, and the live game can seed itself from the clock instead.

/** A function returning a float in [0, 1) from the given 32-bit seed. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max). */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** An integer in [min, max]. */
export function int(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** One element of `items`, uniformly. */
export function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}

/** An angle in [0, 2PI). */
export function angle(random) {
  return random() * Math.PI * 2;
}
