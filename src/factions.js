/** Passive factions. Player standing, relations between groups and the owner of
 * a particular place are independent of each other and of individual NPCs. */
import { bad, good } from './state-events.js';

export const FACTIONS = Object.freeze({
  federation: Object.freeze({name:'边境联邦',color:'#67c5e9'}),
  guild: Object.freeze({name:'星际商会',color:'#e7b961'}),
  ai: Object.freeze({name:'失控 AI',color:'#ff7366',permanentEnemy:true}),
  pirates: Object.freeze({name:'海盗团',color:'#de86f1',permanentEnemy:true}),
  beasts: Object.freeze({name:'太空野兽',color:'#a8ce6a',permanentEnemy:true}),
  crystals: Object.freeze({name:'晶核异种',color:'#b49dff',permanentEnemy:true}),
});

const known = id => typeof id === 'string' && Object.hasOwn(FACTIONS,id);
const diplomatic = Object.keys(FACTIONS).filter(id => !FACTIONS[id].permanentEnemy);
const limit = 100, threshold = 25;
// Symmetric presets between NPC factions. A permanent enemy of the player
// does not automatically become an enemy of every other fleet.
const relations = {
  federation:{guild:'friendly',ai:'hostile',pirates:'hostile',beasts:'hostile',crystals:'hostile'},
  guild:{ai:'hostile',pirates:'hostile',beasts:'hostile',crystals:'hostile'},
  ai:{pirates:'hostile'},
};

export function initFactions(campaign) {
  if (campaign.factions === undefined) {
    campaign.factions = {version:1, standing:Object.fromEntries(diplomatic.map(id => [id,0]))};
  }
}

export function validateFactions(state) {
  const factions = state.campaign.factions, standing = factions?.standing;
  return factions?.version === 1 && Object.keys(factions).length === 2 &&
    !!standing && typeof standing === 'object' && !Array.isArray(standing) &&
    Object.keys(standing).length === diplomatic.length &&
    diplomatic.every(id => Object.hasOwn(standing,id) && Number.isInteger(standing[id]) && Math.abs(standing[id]) <= limit);
}

export function getFactionStanding(state, id) {
  if (!known(id)) return null;
  return FACTIONS[id].permanentEnemy ? -limit : state.campaign?.factions?.standing?.[id] ?? 0;
}

export function getFactionRelation(state, id) {
  const standing = getFactionStanding(state,id);
  return standing <= -threshold ? 'hostile' : standing >= threshold ? 'friendly' : 'neutral';
}

export function getFactionRelationBetween(a,b) {
  if (!known(a) || !known(b)) return 'neutral';
  if (a === b) return 'friendly';
  return relations[a]?.[b] ?? relations[b]?.[a] ?? 'neutral';
}

export function changeFactionStanding(state,id,delta) {
  if (state.encounter) return bad('请先处理当前遭遇。');
  if (!diplomatic.includes(id) || !Number.isSafeInteger(delta)) return bad('无法调整该阵营的声望。');
  const before = getFactionStanding(state,id);
  const standing = Math.max(-limit,Math.min(limit,before + delta));
  state.campaign.factions.standing[id] = standing;
  return good(`${FACTIONS[id].name}声望为 ${standing}。`,{standing,delta:standing-before,relation:getFactionRelation(state,id)});
}

// Unclaimed wild systems use null. A change of control never changes the
// original claim. Invasion is projected on top, so liberation needs no writes.
export function initTerritory(node,config,sector) {
  if (node.ownerId === undefined) {
    const settled = node.type === 'station' || node.type === 'gate' || node.regionId === 'inner';
    const local = config.ruleset === 'open' && sector % 2 === 0 ? 'guild' : 'federation';
    node.ownerId = node.finalBoss ? 'ai' : settled ? local : null;
  }
  if (node.controllerId === undefined) node.controllerId = node.ownerId;
}

export function getTerritory(state,node,occupation) {
  const ownerId = node.ownerId ?? null;
  const liberated = node.finalBoss && state.campaign?.finalBossDefeated && node.controllerId === 'ai';
  const controllerId = occupation?.occupied ? 'ai' : liberated ? null : node.controllerId ?? null;
  return {ownerId,controllerId};
}

export function setTerritoryControl(state,node,id) {
  if (state.encounter) return bad('请先处理当前遭遇。');
  if ((id !== null && !known(id)) || !Object.values(state.sectorMaps).some(map => map.nodes.includes(node)))
    return bad('未知地点或阵营。');
  node.controllerId = id;
  return good(id === null ? `${node.name}脱离阵营控制。` : `${FACTIONS[id].name}接管了${node.name}。`);
}

// Service policies are opt-in. Hostile reputation alone never blocks a
// captain who evaded a patrol. The AI blockade is checked separately.
const services = ['repair','trade','yard','contracts','gate'];
export function isServiceOpen(node,service) {
  return !!node && services.includes(service) && !node.closedServices?.includes(service);
}

export function validateTerritory(node) {
  const closed = node.closedServices;
  return [node.ownerId,node.controllerId].every(id => id === null || known(id)) &&
    (closed === undefined || (Array.isArray(closed) && closed.length <= services.length &&
      new Set(closed).size === closed.length && closed.every(service => services.includes(service))));
}
