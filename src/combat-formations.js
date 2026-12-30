import { COMBAT_WIDTH } from './combat-world.js';
import { rng } from './random.js';

const MANEUVERS = ['dive', 'cross', 'flyby', 'arc', 'escort', 'suppress'];
const MODELS = ['dart', 'skimmer', 'lancer', 'gunship', 'bomber', 'suppressor'];

/** Authored encounter phrases. Its private seed never consumes loot/combat randomness. */
export function planCombatFormation({ seed, wave, count, difficulty = 1, width = COMBAT_WIDTH }) {
  const random = rng(`${seed}:formation:${Math.floor(Math.max(0, wave - 3) / MANEUVERS.length)}`);
  const sequence = [...MANEUVERS];
  for (let i = sequence.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [sequence[i], sequence[j]] = [sequence[j], sequence[i]];
  }
  // The opening gives every hull a readable introduction before crossing paths.
  const kind = wave <= 2 ? 'suppress' : sequence[(wave - 3) % sequence.length];
  const direction = random() < .5 ? -1 : 1;
  const center = width * (.42 + random() * .16);
  const spacing = Math.min(65, (width - 110) / Math.max(1, count - 1));
  const lead = Math.floor(count / 2);
  const slots = Array.from({ length: count }, (_, index) => {
    const escort = kind === 'escort' && index !== lead;
    const maneuver = kind === 'escort' ? (escort ? (index % 2 ? 'dive' : 'flyby') : 'suppress') : kind;
    const paired = difficulty >= 5 && ['cross', 'arc'].includes(kind);
    const modelId = kind === 'escort' ? (escort ? (index % 2 ? 'skimmer' : 'dart') : 'bomber') : MODELS[((wave - 1) * 4 + index) % MODELS.length];
    // Stretch crossings, not the opening approach or the silent fly-through.
    const crossing = modelId === 'skimmer' ? 1 : 1.5;
    return {
      modelId,
      maneuver, direction: paired && index % 2 ? -direction : direction,
      startX: center + (index - (count - 1) / 2) * spacing,
      startY: -65 - Math.abs(index - (count - 1) / 2) * 24,
      holdY: 135 + (index % 3) * 42,
      delay: ['cross', 'arc'].includes(maneuver) ? Math.floor(index / (paired ? 2 : 1)) * .27 : 0,
      lane: index, volleyLimit: maneuver === 'flyby' ? 0 : maneuver === 'dive' ? 1 : maneuver === 'suppress' ? 2 + Math.floor((difficulty - 1) / 5) : difficulty >= 7 ? 2 : 1,
      duration: maneuver === 'suppress' ? 7.3 : maneuver === 'arc' ? 6.4 * crossing : maneuver === 'cross' ? 5.6 * crossing : 5.6,
    };
  });
  // Every third phrase leaves a breathing space; swarm still uses its faster base cadence.
  return { kind, slots, gap: wave % 3 === 0 ? 1.45 : 1 };
}
