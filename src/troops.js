/** A location owns its units. Only placement and victory roll a spawn date.
 * A preview, including a preview of another week, never mutates the chart. */
import { FACTIONS, getFactionRelation, getTerritory } from './factions.js';
import { getBattleDifficulty } from './difficulty.js';
import { rng } from './random.js';

const names = {
  patrol:'巡逻队', pirates:'海盗舰队', beasts:'兽群', crystal:'晶簇群', guard:'守卫',
  expedition:'远征军', caravan:'商队', scout:'调查团',
};
const fields = ['id','name','template','factionId','priority','trigger','initialChance',
  'respawn','limit','requiresFlag','difficultyRule','alwaysVisible'];
const savedFields = [...fields,'defeats','lastDefeatDay','spawnedDay','contactInputs'];
const positive = n => Number.isSafeInteger(n) && n > 0;
// Bound arithmetic on imported schedules so future victories can always roll a date.
const maxInterval = 1_000_000;
const inputLimits = {power:10,story:1000,milestones:Number.MAX_SAFE_INTEGER,invasion:120};
export function contactKeys(rule) {
  return Object.keys(inputLimits).filter(key => rule?.enemy.weights?.[key] || rule?.reward?.weights?.[key]);
}
const identifier = id => typeof id === 'string' && /^[a-zA-Z0-9:._-]{1,80}$/.test(id);
const hasOnly = (value, keys) => !!value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).every(k => keys.includes(k));
const patrolMode = node => node.finalBoss ? 'none' : node.patrolMode ?? (node.type === 'combat' ? 'repeat' : 'none');
const interval = troop => troop.limit === 1 ? null : troop.respawn === undefined ? 3 : troop.respawn;
const span = respawn => Array.isArray(respawn) ? respawn : [respawn,respawn];
const cap = troop => interval(troop) === null ? 1 : troop.limit ?? null;

function validDifficulty(rule) {
  if (!hasOnly(rule,['enemy','reward']) || !rule.enemy) return false;
  const inputs = {region:1,danger:1,weeks:0,power:1,story:0,milestones:0,invasion:0,depth:0};
  for (const level of Object.values(rule)) {
    if (!hasOnly(level,['base','weights','min','max'])) return false;
    if (level.weights !== undefined && !hasOnly(level.weights,[...Object.keys(inputs),'enemy'])) return false;
  }
  // Reuse the resolver's checks for ranges, weighting and reward-only inputs.
  try { getBattleDifficulty(rule, inputs, 1); return true; }
  catch { return false; }
}

function validDefinition(troop, saved) {
  if (!hasOnly(troop,saved ? savedFields : fields) || !identifier(troop.id)) return false;
  if (troop.alwaysVisible !== undefined && typeof troop.alwaysVisible !== 'boolean') return false;
  const {name, template='patrol', factionId, priority=0, trigger='arrival', initialChance=1,
    respawn=3, limit, requiresFlag, difficultyRule} = troop;
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 60)) return false;
  if (typeof template !== 'string' || !Object.hasOwn(names,template) || !Number.isSafeInteger(priority)) return false;
  if (typeof factionId !== 'string' || (factionId !== 'controller' && !Object.hasOwn(FACTIONS,factionId))) return false;
  if (!['arrival','story'].includes(trigger) || (requiresFlag !== undefined && !identifier(requiresFlag))) return false;
  if (!Number.isFinite(initialChance) || initialChance < 0 || initialChance > 1) return false;
  if (limit !== undefined && (!positive(limit) || (respawn === null && limit > 1))) return false;
  const range = span(respawn), [low,high] = range;
  if (respawn !== null && (range.length !== 2 || !positive(low) || !positive(high) || low > high || high > maxInterval)) return false;
  return difficultyRule === undefined || validDifficulty(difficultyRule);
}

function validRoster(troops, saved) {
  if (!Array.isArray(troops) || troops.length > 32) return false;
  const ids = new Set();
  for (const troop of troops) {
    if (!validDefinition(troop,saved) || ids.has(troop.id)) return false;
    ids.add(troop.id);
  }
  return true;
}

/** Preserve an old chart's first win just before a new engagement resets
 * cleared. Loading and previewing the old chart alone need no extra fields. */
export function initTroops(node) {
  if (node.troops === undefined && node.cleared && node.patrolDefeats === undefined && patrolMode(node) !== 'none')
    node.patrolDefeats = 1;
}

export function validateTroops(node, day) {
  if (node.alwaysShowEnemies !== undefined && typeof node.alwaysShowEnemies !== 'boolean') return false;
  if (node.troops === undefined) {
    return node.patrolDefeats === undefined || (positive(node.patrolDefeats) && node.patrolDefeats <= day &&
      patrolMode(node) !== 'none' && (patrolMode(node) !== 'once' || (node.patrolDefeats === 1 && node.cleared)));
  }
  if (node.finalBoss || node.patrolDefeats !== undefined || !validRoster(node.troops,true)) return false;
  return node.troops.every(troop => {
    const {defeats,lastDefeatDay,spawnedDay,initialChance=1,contactInputs,difficultyRule} = troop;
    if (contactInputs !== undefined) {
      const keys = contactKeys(difficultyRule);
      if (!spawnedDay || spawnedDay > day || !keys.length || !hasOnly(contactInputs,keys) ||
          keys.some(key => !Number.isSafeInteger(contactInputs[key]) || contactInputs[key] < (key==='power'?1:0) ||
            contactInputs[key] > inputLimits[key])) return false;
    }
    const max = cap(troop), [low,high] = span(interval(troop) ?? 0);
    if (!Number.isSafeInteger(defeats) || defeats < 0 || (max !== null && defeats > max)) return false;
    // A failed one-shot placement is absent permanently, with no victory.
    if (max === 1 && initialChance === 0 && (defeats || spawnedDay !== null)) return false;
    if (!defeats) {
      if (lastDefeatDay !== null) return false;
      if (spawnedDay === null) return max === 1 && initialChance < 1;
      return positive(spawnedDay) && (spawnedDay <= day || (initialChance < 1 && spawnedDay - day <= high));
    }
    if (!positive(lastDefeatDay) || lastDefeatDay > day || lastDefeatDay < 1 + (defeats-1)*low) return false;
    if (defeats === max) return spawnedDay === null;
    return positive(spawnedDay) && spawnedDay - lastDefeatDay >= low && spawnedDay - lastDefeatDay <= high;
  });
}

function nextDate(troop, key, day, defeats) {
  const max = cap(troop);
  if (max === 1 || defeats === max) return null;
  const [low,high] = span(interval(troop));
  return day + low + Math.floor(rng(`${key}:delay:${defeats}`)() * (high-low+1));
}

/** Replace the roster at generation or on a scripted deployment. [] explicitly
 * removes the legacy patrol. A missed initial roll waits one normal interval. */
export function configureTroops(node, definitions, context={}) {
  const {seed=0,sector=1,day=1,encounter}=context;
  if (encounter && context.map?.nodes.includes(node) && node.id === encounter.nodeId) return false;
  if (!node || node.finalBoss || !positive(day) || !validRoster(definitions,false)) return false;
  const troops = structuredClone(definitions);
  for (const troop of troops) {
    const key = `${seed}:${sector}:${node.id}:troop:${troop.id}`;
    const initial = rng(`${key}:initial`)() < (troop.initialChance ?? 1);
    const spawnedDay = initial ? day : nextDate(troop,key,day,0);
    if (spawnedDay !== null && !positive(spawnedDay)) return false;
    Object.assign(troop,{defeats:0,lastDefeatDay:null,spawnedDay});
  }
  node.troops = troops;
  delete node.patrolDefeats;
  return true;
}

function legacyPatrol(state, node) {
  const mode = patrolMode(node);
  if (mode === 'none') return [];
  const lastDefeatDay = node.cleared ? node.lastActivityDay ?? 0 : null;
  return [{id:'patrol', factionId:state.campaign?.config?.ruleset === 'open' ? 'pirates' : 'ai',
    respawn:mode === 'once' ? null : 3, defeats:node.patrolDefeats ?? Number(!!node.cleared), lastDefeatDay,
    spawnedDay:!node.cleared ? 1 : mode === 'once' ? null : lastDefeatDay + 3}];
}

/** Presence, allegiance and interception are independent. A story unit can be
 * hostile and visible while waiting for its own explicit trigger. */
export function getTroops(state, node, {day=state.day ?? 1, controllerId}={}) {
  if (!node || node.finalBoss) return [];
  const roster = node.troops ?? legacyPatrol(state,node);
  return roster.map(troop => {
    const {id,template='patrol',name=names[template],priority=0,trigger='arrival',defeats,
      lastDefeatDay,spawnedDay,requiresFlag,difficultyRule} = troop;
    const factionId = troop.factionId !== 'controller' ? troop.factionId :
      controllerId === undefined ? getTerritory(state,node,{}).controllerId : controllerId;
    const relation = factionId ? getFactionRelation(state,factionId) : 'neutral';
    const hostile = relation === 'hostile', exhausted = spawnedDay === null;
    const enabled = !!factionId && (!requiresFlag || state.campaign?.storyFlags?.[requiresFlag] === true);
    const present = enabled && !exhausted && spawnedDay <= day;
    const nextSpawnDay = enabled && spawnedDay > day ? spawnedDay : null;
    const max = cap(troop), respawn = interval(troop);
    return {id,name,template,factionId,priority,trigger,relation,hostile,present,
      intercepts:present && hostile && trigger === 'arrival',mode:max === 1 ? 'once' : 'repeat',
      respawn:Array.isArray(respawn) ? [...respawn] : respawn,exhausted,defeats,lastDefeatDay,
      remaining:exhausted ? 0 : max === null ? null : max-defeats,
      remainingDays:nextSpawnDay ? nextSpawnDay-day : 0,nextSpawnDay,
      ...(troop.alwaysVisible ? {alwaysVisible:true} : {}),
      ...(node.troops ? {spawnedDay} : {}),
      ...(troop.contactInputs ? {contactInputs:{...troop.contactInputs}} : {}),
      ...(difficultyRule ? {difficultyRule:structuredClone(difficultyRule)} : {})};
  }).sort((a,b) => b.priority - a.priority);
}

/** Called once on settled victory. Fleeing, losing and beating a blockade do
 * not consume the resident patrol, any other roster entry or a survey. */
export function defeatTroop(state, node, id, options={}) {
  const troop = getTroops(state,node,{controllerId:options.controllerId}).find(unit => unit.id === id);
  if (!troop?.present || !troop.hostile) return false;
  const defeats = troop.defeats + 1;
  if (!node.troops) {
    Object.assign(node,{patrolDefeats:defeats,cleared:true,lastActivityDay:state.day});
  } else {
    const record = node.troops.find(unit => unit.id === id);
    const key = `${state.seed}:${state.sector}:${node.id}:troop:${id}`;
    const spawnedDay = nextDate(record,key,state.day,defeats);
    if (spawnedDay !== null && !positive(spawnedDay)) return false;
    Object.assign(record,{defeats,lastDefeatDay:state.day,spawnedDay});
    delete record.contactInputs;
  }
  return true;
}

/** Compatibility for contracts and the single-patrol readout. Eligibility is
 * a property of the location and never reprices contracts as relations change. */
export function getPatrolInfo(state,node=state.map.nodes.find(n=>n.id===state.map.currentId),day=state.day) {
  const units = getTroops(state,node,{day}).filter(unit => unit.trigger === 'arrival');
  const active = units.find(unit => unit.intercepts);
  const waiting = units.filter(unit => unit.hostile && unit.nextSpawnDay !== null)
    .sort((a,b) => a.nextSpawnDay - b.nextSpawnDay)[0];
  const first = active ?? waiting ?? units[0];
  return {mode:first?.mode ?? 'none',eligible:!!first,exhausted:!!first && units.every(unit=>unit.exhausted),
    remainingDays:active ? 0 : waiting?.remainingDays ?? 0,ready:!!active};
}
