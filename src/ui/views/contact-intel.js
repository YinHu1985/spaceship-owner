/** The control flag is about territory. Only the arrival forecast determines
 * whether a particular fleet can stop us, even on hostile territory. */
import { FACTIONS } from '../../factions.js';
import { getTroops } from '../../troops.js';
import { getGateArrivalInfo, getMarkedEnemies } from '../../contacts.js';
import { isKnownLocation, isLiveLocation, isFogEnabled } from '../../intel.js';
import { esc, currentNode } from '../view-helpers.js';

export const factionName = id => FACTIONS[id]?.name || '无归属';
// The fixed warrant advertises its own level, never a local patrol's level.
export function markedWardenLevel(node) {
  return node.troops?.find(t=>t.id==='warden' && t.alwaysVisible && !t.defeats)?.difficultyRule?.enemy?.base;
}
export function enemyMarkerText(state,node) {
  return getMarkedEnemies(state,node).map(t=>{
    const level=t.id==='warden'&&markedWardenLevel(node);
    return factionName(t.factionId)+' · '+t.name+(level?' · '+level+' 级首领':'');
  }).join('、');
}
const attitude = {friendly:'友好',neutral:'中立',hostile:'敌对'};
const sources = {patrol:'巡逻队',occupation:'占领军',investigation:'调查伏击',story:'剧情守军',final:'中枢守军'};

export function encounterIdentity(encounter,state) {
  if (!encounter?.factionId) return '';
  const unit = state && encounter.troopId && getTroops(state,currentNode(state)).find(t=>t.id===encounter.troopId);
  return [factionName(encounter.factionId), unit?.name || sources[encounter.source]].filter(Boolean).join(' · ');
}

/** Route and market warnings never label a peaceful guard as an interceptor. */
export function interceptionAlert({threat,recovering,turningHostile}) {
  if (!threat || threat.source === 'occupation') return '';
  const label = threat.source === 'final' ? '最终战' : '拦截';
  const warning=turningHostile?'途中委托超时，阵营将转为敌对 · ':'';
  return `${warning}${recovering?'抵达前巡逻将恢复 · ':''}${factionName(threat.factionId)} ${threat.difficulty} 级${label}`;
}

export function gateExitAlert(state,node,hops=0) {
  if(!isKnownLocation(state,node)||!isLiveLocation(state,node))return '';
  if (isFogEnabled(state)) {
    const map=state.sectorMaps?.[node.targetSector];
    const gate=map?.nodes.find(n=>n.type==='gate'&&n.targetSector===state.sector);
    if(!isLiveLocation(state,gate,map))return '<div class="route-risk-summary warning">跃迁出口在视野外，敌情未知。</div>';
  }
  const exit = getGateArrivalInfo(state,node,hops);
  if (!exit?.threat) return '';
  const warning = exit.threat.source==='occupation' ? `占领军 ${exit.threat.difficulty} 级封锁` : interceptionAlert(exit);
  return `<div class="route-risk-summary occupied">跃迁出口 · ${esc(warning)}</div>`;
}

function schedule(troop) {
  if (troop.mode === 'once') return '单次';
  const interval = Array.isArray(troop.respawn) ? troop.respawn.join('～') : troop.respawn;
  return interval ? `每 ${interval} 周` : '';
}

function disposition(troop, arrival) {
  if (troop.exhausted) return '已清除';
  if (!troop.present) return troop.remainingDays ? `${troop.remainingDays} 周后恢复` : '未出现';
  if (troop.trigger === 'story') return '待命';
  if (!troop.hostile) return '放行';
  if (arrival.occupation.occupied || !troop.intercepts) return '未拦截';
  return arrival.threat?.troopId === troop.id ? '拦截' : '后续拦截';
}

export function renderTroopIntel(info, detail = false) {
  const {now,arrival}=info;
  const {ownerId,controllerId} = now.territory;
  const flags = [];
  if (detail && ownerId !== controllerId) flags.push(['原属',ownerId]);
  if (controllerId || detail) flags.push(['控制方',controllerId]);
  if (controllerId !== arrival.territory.controllerId) flags.push(['抵达时控制方',arrival.territory.controllerId]);
  const territory = flags.map(([label,id]) =>
    `<div class="chart-fact chart-territory"><span>${label}</span><b style="--flag:${FACTIONS[id]?.color || '#8396a1'}">${esc(factionName(id))}</b></div>`).join('');
  return territory + renderDetectedTroops(info,detail);
}

// A fleet signal identifies the unit, without identifying its host location.
export function renderDetectedTroops({now,arrival,hops},detail=false) {
  const alert = arrival.threat?.source === 'patrol' && !arrival.turningHostile ? (arrival.recovering ? '抵达前巡逻将恢复' : '') : interceptionAlert(arrival);
  const warning = hops && alert ? `<div class="route-risk-summary occupied">${esc(alert)}</div>` : '';
  const troops = arrival.troops.map(troop => {
    const current = now.troops.find(t => t.id === troop.id);
    if (!troop.present && !troop.nextSpawnDay && !troop.defeats) return '';
    const returns = troop.present && current && !current.present;
    const active = troop.present && troop.intercepts && !arrival.occupation.occupied;
    const status = disposition(troop.present ? troop : current,arrival);
    const items = [attitude[troop.relation], status];
    if (active && arrival.threat?.troopId === troop.id) items.push(`${arrival.threat.difficulty} 级`);
    if (returns && current.remainingDays) items.push(`${current.remainingDays} 周后恢复`);
    if (detail) {
      items.push(schedule(troop));
      if (troop.remaining != null && !troop.exhausted) items.push(`剩余 ${troop.remaining} 次`);
    }
    const who = `${factionName(troop.factionId)} · ${troop.name}`;
    return `<div class="chart-troop${active?' intercept':''}" style="--flag:${FACTIONS[troop.factionId]?.color || '#8396a1'}">
      <span>${esc(who)}</span><b>${esc(items.filter(Boolean).join(' · '))}</b></div>`;
  }).join('');
  return warning + troops;
}
