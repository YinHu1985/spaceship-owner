/** Optional events on an explicit conversation or entry, never on passing a node.
 * Each visitor and each facility has one opportunity per world week. */
import { worldSteps } from './world-clock.js';
import { FACTIONS, getFactionStanding, getTerritory } from './factions.js';
import { getOccupationInfo } from './campaign-pressure.js';
import { getCampaignRules, getLocationInfo } from './campaign.js';
import { getContractBoard } from './contracts.js';
import { runEvent } from './events.js';
import { canVisit, contactsAt } from './location-access.js';
import { bad, hasPendingLoot } from './state-events.js';

export function visitEvent(state, context, selection = null, catalog) {
  const {trigger, nodeId, facility = null, npcId} = context;
  const node = state.map.nodes.find(n => n.id === state.map.currentId);
  if (!node || node.id !== nodeId || state.encounter || hasPendingLoot(state)) return bad('当前无法处理此事件。');
  let npc, target;
  if (trigger === 'npc-dialogue') {
    npc = contactsAt(state,facility).find(person => person.id === npcId);
    if (!npc) return bad('当前无法联系对方。');
    target = npc.id;
  } else if (trigger === 'location-enter' && canVisit(state,facility)) {
    target = facility || 'port';
  } else return bad('当前无法进入该地点。');

  const step = worldSteps(state);
  const visit = state.campaign.visitEvents;
  const completed = visit?.step === step ? visit.completed : [];
  const slot = `${state.sector}:${node.id}:${trigger}:${target}`;
  if (completed.includes(slot)) return selection === null ? {ok:true,event:null} : bad('当前事件已处理。');

  const key = `${state.seed}:${step}:${slot}`;
  const {difficulty} = getLocationInfo(state,node);
  const {ruleset}=getCampaignRules(state);
  const controller=getTerritory(state,node,getOccupationInfo(state,node)).controllerId;
  const standing=Object.fromEntries(Object.keys(FACTIONS).map(id=>[id,getFactionStanding(state,id)]));
  const mission=ruleset==='open'&&facility==='shop'?getContractBoard(state).offers.find(o=>o.kind==='mission'):null;
  const result = runEvent(state, {trigger, key, node, difficulty, ruleset, controller, standing, mission,
    facility:trigger === 'location-enter' ? target : facility, npc}, selection, catalog);
  if (result.ok && selection !== null) state.campaign.visitEvents = {step, completed:[...completed,slot]};
  return result;
}
