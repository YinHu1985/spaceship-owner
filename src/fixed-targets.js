import { chartDistances, findRoute } from './routes.js';
import { configureTroops } from './troops.js';
import { FACTIONS } from './factions.js';

// Two marks in the main sector, one in each satellite sector. The template
// and faction identify the same combat plan regardless of the week of arrival.
const wardens = [
  {template:'patrol', factionId:'pirates', name:'赤隼船长', level:6, models:['bastion','scythe'],
    summary:'重炮舰开路，赤隼随后斜切战场。摧毁推进器可缩短突进距离。'},
  {template:'guard', factionId:'pirates', name:'黑帆提督', level:7, models:['hive','arsenal'],
    summary:'舰载机群掩护武库母舰。拦截分裂弹头，优先击破两舷的导弹舱。'},
  {template:'beasts', factionId:'beasts', name:'吞潮鲸王', level:8, models:['leviathan','leviathan'],
    summary:'击退前锋巨兽后鲸王现身。避开冲撞，在背甲舒张时反击。'},
  {template:'crystal', factionId:'crystals', name:'棱光女王', level:9, models:['geode','geode'],
    summary:'两枚晶核轮番折射光束。避开交点，趁护盾消散时攻击核心。'},
  {template:'guard', factionId:'ai', name:'归零者', level:10, models:['warden'],
    summary:'失控的防卫中枢已接管这颗星系。避开两翼炮阵，击破输能器可打断主炮。'},
];
const danger=w=>w.models[0]==='warden'?5:3;
const definition=unit=>wardens.find(w=>w.template===unit.template && w.factionId===unit.factionId);

export function getFixedTarget(encounter) {
  if (encounter.troopId!=='warden' || encounter.source!=='patrol') return null;
  return definition(encounter) ?? null;
}

// The target stays addressable after victory so a captain can return to
// claim the bounty even if several board cycles have since passed.
export function getGateTarget(map,gate) {
  if (gate?.type!=='gate' || !gate.wardenId) return null;
  return map.nodes.find(n=>n.id===gate.wardenId && n.troops?.some(t=>t.id==='warden')) ?? null;
}

export function validateGateTargets(map,ruleset) {
  const assigned=new Set(),roster=new Set();
  for (const gate of map.nodes) {
    if (gate.wardenId===undefined) continue;
    if (ruleset!=='open' || assigned.has(gate.wardenId)) return false;
    const node=getGateTarget(map,gate);
    if (!node || node.type!=='combat' || node.finalBoss || node.troops.length!==1) return false;
    const [unit]=node.troops;
    const w=definition(unit);
    if (!w || roster.has(w) || !FACTIONS[w.factionId].permanentEnemy || unit.name!==w.name || node.danger!==danger(w) ||
        unit.respawn!==null || (unit.alwaysVisible!==undefined && unit.alwaysVisible!==true) ||
        unit.requiresFlag || unit.trigger!==undefined ||
        unit.initialChance!==undefined || (!unit.defeats && unit.spawnedDay!==1) ||
        unit.difficultyRule?.enemy?.base!==w.level || Object.keys(unit.difficultyRule.enemy).length!==1 ||
        unit.difficultyRule.reward!==undefined) return false;
    assigned.add(node.id);
    roster.add(w);
  }
  return map.nodes.every(n=>!n.troops?.some(t=>t.id==='warden') || assigned.has(n.id));
}

// Keep the ordinary routes between the starting port and gates free of
// wardens. Also make sure no other destination depends on killing either
// warden, even when the two marks would form a cut together.
export function placeGateTargets(map,seed,sector) {
  const gates=map.nodes.filter(n=>n.type==='gate');
  if (!gates.length) return;
  const home=chartDistances(map,map.originId);
  gates.sort((a,b)=>home.get(a.id)-home.get(b.id));
  const anchors=[map.originId,...gates.map(g=>g.id)];
  const trunk=new Set();
  for (const start of anchors) for (const end of anchors) {
    if (start!==end) for (const id of findRoute(map,end,start)) trunk.add(id);
  }
  const reserved=new Set();
  for (const [i,gate] of gates.entries()) {
    if (i && sector!==1) break;
    const distances=chartDistances(map,gate.id);
    const score=n=>distances.get(n.id)*3 + (n.type==='combat'?0:4) + (n.controllerId?2:0) +
      (trunk.has(n.id)?12:0);
    const candidates=map.nodes.filter(n=>n.type!=='station' && n.type!=='gate' && home.get(n.id)>1 && !reserved.has(n.id));
    candidates.sort((a,b)=>score(a)-score(b));
    const node=candidates.find(candidate=>{
      const nodes=map.nodes.filter(n=>n!==candidate && !reserved.has(n.id));
      return chartDistances({nodes,edges:map.edges},map.originId).size===nodes.length;
    });
    if (!node) continue;
    reserved.add(node.id);
    gate.wardenId=node.id;
    const w=wardens[(sector===1?i:sector)%wardens.length];
    Object.assign(node,{type:'combat',danger:danger(w),patrolMode:'once',investigationSite:false,investigationMode:'none'});
    const troop={id:'warden',name:w.name,factionId:w.factionId,template:w.template,
      respawn:null,difficultyRule:{enemy:{base:w.level}}};
    if (!configureTroops(node,[troop],{seed,sector})) throw new Error('星门悬赏目标配置无效。');
  }
}
