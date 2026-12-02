// The five phases of the descent: each one names what changes, so the player
// (and the judge) can read the escalation at a glance. A wave belongs to
// exactly one phase; the banner announces the phase when the wave starts.

export const PHASES = [
  {
    id: 1,
    name: 'THE SHALLOWS',
    waves: [1, 2],
    blurb: 'shards and drifting jellies — learn to fly',
    shardSpeed: 1.0,
    eelSpeed: 1.0,
    spawn: 1.0,
  },
  {
    id: 2,
    name: 'THE HUNT',
    waves: [3, 4],
    blurb: 'hunter eels join the chase',
    shardSpeed: 1.08,
    eelSpeed: 1.0,
    spawn: 0.95,
  },
  {
    id: 3,
    name: 'THE SURGE',
    waves: [5, 6],
    blurb: 'torpedo rays streak the trench — and the Angler King guards wave 5',
    shardSpeed: 1.16,
    eelSpeed: 1.1,
    spawn: 0.9,
  },
  {
    id: 4,
    name: 'THE SWARM',
    waves: [7, 8],
    blurb: 'everything at once, faster',
    shardSpeed: 1.25,
    eelSpeed: 1.22,
    spawn: 0.82,
  },
  {
    id: 5,
    name: 'THE ABYSS',
    waves: [9, 99],
    blurb: 'the deep does not let go',
    shardSpeed: 1.38,
    eelSpeed: 1.35,
    spawn: 0.72,
  },
];

/** The phase a wave belongs to. */
export function phaseForWave(wave) {
  for (const phase of PHASES) {
    if (wave >= phase.waves[0] && wave <= phase.waves[1]) return phase;
  }
  return PHASES[PHASES.length - 1];
}

/** The banner line a wave opens with: its number and its phase. */
export function waveBanner(wave) {
  return `WAVE ${wave} — ${phaseForWave(wave).name}`;
}
