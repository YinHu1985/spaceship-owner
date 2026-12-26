/** Objective battle accounting. No UI, random draws, wall clock, or campaign writes. */
const nonnegative = value => Number.isFinite(value) ? Math.max(0, value) : 0;
const count = value => Math.floor(nonnegative(value));
const fields = ['shots', 'projectiles', 'hits', 'kills', 'shieldDamage', 'hullDamage', 'damage', 'blocked', 'energySpent', 'energyStarvedSeconds'];
const emptyWeapon = () => Object.fromEntries(fields.map(key => [key, 0]));
const emptyIncoming = type => ({ type, hits: 0, shieldDamage: 0, hullDamage: 0, damage: 0, blocked: 0 });
const incomingTypes = ['beam', 'kinetic', 'missile', 'collision', 'other'];

export function createCombatTelemetry(weapons = []) {
  const records = new Map();
  const incoming = new Map(incomingTypes.map(type => [type, emptyIncoming(type)]));
  let intercepted = 0, clearedProjectiles = 0;

  function register(weapon) {
    if (!weapon || weapon.id == null) return null;
    let row = records.get(weapon.id);
    if (!row) {
      row = { id: weapon.id, ...emptyWeapon() };
      records.set(weapon.id, row);
    }
    // Live loadout/mode changes never erase the instance's accumulated history.
    for (const key of ['type', 'attackType', 'behavior']) {
      if (typeof weapon[key] === 'string') row[key] = weapon[key];
    }
    return row;
  }
  function addHit(row, result) {
    row.hits++;
    const shieldDamage = nonnegative(result?.shieldDamage);
    const hullDamage = nonnegative(result?.hullDamage);
    row.shieldDamage += shieldDamage;
    row.hullDamage += hullDamage;
    row.damage += shieldDamage + hullDamage;
    row.blocked += nonnegative(result?.blocked);
  }
  weapons.forEach(register);

  return {
    register,
    recordVolley(weapon, { projectiles = 0 } = {}) {
      const row = register(weapon); if (!row) return;
      row.shots++;
      row.projectiles += count(projectiles);
      row.energySpent += nonnegative(weapon.energyCost);
    },
    recordProjectile(weaponId) {
      const row = records.get(weaponId);
      if (row) row.projectiles++;
    },
    recordHit(weaponId, result, { kill = false } = {}) {
      const row = records.get(weaponId); if (!row) return;
      addHit(row, result);
      if (kill) row.kills++;
    },
    recordStarved(weapon, seconds) {
      if (weapon?.mode !== 'auto') return;
      const row = register(weapon); if (row) row.energyStarvedSeconds += nonnegative(seconds);
    },
    recordIncoming(type, result, { source } = {}) {
      const key = source === 'collision' ? 'collision' : incoming.has(type) ? type : 'other';
      addHit(incoming.get(key), result);
    },
    recordIntercept(amount = 1) { intercepted += count(amount); },
    recordClear(amount = 1) { clearedProjectiles += count(amount); },
    snapshot(elapsed = 0) {
      const rows = [...records.values()].map(row => ({ ...row }));
      const totals = emptyWeapon();
      for (const row of rows) for (const key of fields) totals[key] += row[key];
      return {
        version: 1, elapsed: nonnegative(elapsed), weapons: rows, totals,
        incoming: [...incoming.values()].filter(row => row.hits > 0).map(row => ({ ...row })),
        intercepted, clearedProjectiles,
      };
    },
  };
}
