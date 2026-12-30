import { good, bad } from './state-events.js';

export const TACTICS=Object.freeze({
  free:'自由作战',hold:'坚守阵型',guard:'前卫掩护',
  assault:'近身突击',support:'远程支援',focus:'集中火力',
});
export const DEFAULT_CELLS=Object.freeze([7,3,5]);
export const MANUAL_ESCORT_POLICIES=Object.freeze({
  follow:'配合旗舰',independent:'独立执行',free:'自由作战',
});
export const validPolicy=policy=>typeof policy==='string'&&Object.hasOwn(MANUAL_ESCORT_POLICIES,policy);

export function getManualEscortPolicy(state) {
  const policy=state.fleet?.manualEscortPolicy;
  return validPolicy(policy)?policy:'follow';
}

const validCell=cell=>Number.isInteger(cell)&&cell>=0&&cell<9;
const validOrder=order=>validCell(order?.cell)&&typeof order.tactic==='string'&&
  Object.hasOwn(TACTICS,order.tactic)&&['auto','manual'].includes(order.abilityMode);

// A row is a depth, not a distance gate. Keep this identical for the preview
// and flight AI even when a ship temporarily dodges out of its assigned lane.
export function guardTargets(formation,index,policy='follow') {
  const cell=formation[index]?.cell;
  if(!validCell(cell)||policy==='free')return [];
  return formation.flatMap(({cell:other},i)=>
    (i!==0||policy!=='independent')&&validCell(other)&&
    Math.floor(other/3)>Math.floor(cell/3)&&Math.abs(other%3-cell%3)<=1?[i]:[]);
}

export function deployedShips(state) {
  const fleet=state.fleet;
  return [state.ship,...fleet.wingIds.map(id=>fleet.ships.find(s=>s.ship.id===id)?.ship).filter(Boolean)];
}

// Remember each hull's preference while parked. On a roster change, fill
// empty cells only after honoring saved placements in deployment order.
export function getBattleFormation(state) {
  const taken=new Set(),available=[...DEFAULT_CELLS,4,1,0,2,6,8];
  const formation=deployedShips(state).map(({id})=>{
    const order=state.fleet.orders?.[id];
    if(!validOrder(order))return {cell:null,tactic:'free',abilityMode:'auto'};
    const cell=taken.has(order.cell)?null:order.cell;
    if(cell!==null)taken.add(cell);
    return {cell,tactic:order.tactic,abilityMode:order.abilityMode};
  });
  formation.forEach((order,i)=>{
    if(order.cell!==null)return;
    order.cell=taken.has(DEFAULT_CELLS[i])?available.find(cell=>!taken.has(cell)):DEFAULT_CELLS[i];
    taken.add(order.cell);
  });
  return formation;
}

export function validFleetOrders(orders,shipIds,manualEscortPolicy) {
  if(manualEscortPolicy!==undefined&&!validPolicy(manualEscortPolicy))return false;
  return orders===undefined||!!orders&&typeof orders==='object'&&!Array.isArray(orders)&&
    Object.entries(orders).every(([id,order])=>shipIds.has(id)&&validOrder(order));
}

export function setBattleFormation(state,formation,manualEscortPolicy=getManualEscortPolicy(state)) {
  if(state.encounter&&state.encounter.phase!=='preparation')return bad('战斗期间无法调整阵型。');
  if(!validPolicy(manualEscortPolicy))return bad('请选择有效的僚舰策略。');
  const ships=deployedShips(state);
  if(!Array.isArray(formation)||formation.length!==ships.length||
    !ships.every(({id},i)=>formation[i]?.shipId===id&&validOrder(formation[i]))||
    new Set(formation.map(o=>o.cell)).size!==ships.length)return bad('阵型无效，请重新选择。');
  const orders=(state.fleet.orders??={});
  state.fleet.manualEscortPolicy=manualEscortPolicy;
  for(const {shipId,cell,tactic,abilityMode} of formation)orders[shipId]={cell,tactic,abilityMode};
  return good('已保存阵型与战术。');
}
