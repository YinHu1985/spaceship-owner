import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { hullDimensions } from '../src/ship-config.js';
import { createOwnedItem } from '../src/item-instances.js';
import { computeStats } from '../src/ship-stats.js';
import { createSynergyView, synergyItemDecoration, synergyContactEdges, renderSynergyConnections, renderSynergyDetails } from '../src/synergy-view.js';
import { renderInventoryGrid, renderItemDetail, renderLoadoutPreview } from '../src/ui/views/hangar.js';
import { renderBattleBay } from '../src/battle-bay.js';
import { renderCargoGrid } from '../src/cargo-ui.js';

function fixture(){
  const state=createGame(438);state.items=[];
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  const gun=createOwnedItem(state,'beam',2,2),battery=createOwnedItem(state,'battery',3,2);
  state.items.push(gun,battery);
  return {state,gun,battery};
}
const project=(state,selectedId)=>createSynergyView(state,computeStats(state),selectedId);

test('directed synergy metadata follows the exact applied bonus and both views show its source and beneficiary',()=>{
  const {state,gun,battery}=fixture(),before=structuredClone(state),stats=computeStats(state),link=stats.synergies[0];
  assert.equal(link.sourceId,battery.id);assert.equal(link.targetId,gun.id);
  assert.deepEqual(link.ids,[gun.id,battery.id]);assert.equal(link.stat,'beam');
  assert.equal(stats.weapons[0].damage,10+link.amount);
  const view=project(state,gun.id),source=project(state,battery.id);
  assert.equal(view.modules.get(gun.id).focus,'selected');assert.equal(view.modules.get(battery.id).focus,'source');
  assert.equal(source.modules.get(gun.id).focus,'target');
  assert.match(renderSynergyDetails(view,gun.id),/>来自<.*化学蓄电池/);
  assert.match(renderSynergyDetails(source,battery.id),/>支援<.*红激光炮/);
  const ui={selected:gun.id,rotation:0};
  for(const html of [renderInventoryGrid({state,ui}),renderBattleBay(state,gun.id)]){
    assert.equal((html.match(/data-synergy-active="true"/g)||[]).length,2);
    assert.match(html,/data-synergy-focus="source"/);
    assert.match(html,/class="slot-synergy-connections"/);
    assert.match(html,/--slot-size:36px;--slot-gap:3px/);
    assert.match(html,/--rarity-color:/);
  }
  for(const html of [renderItemDetail({state,ui,item:gun}),renderBattleBay(state,gun.id)])assert.match(html,/光束伤害 \+20%/);
  assert.deepEqual(state,before);
});

test('off, cargo and diagonal-only modules never light up and battle switches refresh the relationships',()=>{
  for(const change of [
    ({battery})=>battery.mode='off',({gun})=>gun.mode='off',
    ({battery})=>{battery.x=null;battery.y=null;},
    ({battery})=>{battery.x=3;battery.y=5;},
  ]){
    const setup=fixture();change(setup);const {state,gun}=setup,view=project(state,gun.id);
    assert.deepEqual(view.links,[]);assert.equal(view.modules.size,0);
    for(const html of [renderInventoryGrid({state,ui:{selected:gun.id}}),renderBattleBay(state,gun.id)])assert.doesNotMatch(html,/data-synergy-active|slot-synergy-marker|slot-synergy-connections|active-synergy-details/);
  }
  const {state,gun,battery}=fixture();gun.mode='manual';
  assert.equal(project(state,gun.id).links.length,1,'manual weapon still receives bonuses');
  battery.mode='off';assert.doesNotMatch(renderBattleBay(state,gun.id),/data-synergy-active/);
  battery.mode='on';assert.match(renderBattleBay(state,gun.id),/data-synergy-active/);
});

test('only the chosen top-left modifier source is marked; disabling it promotes the remaining source',()=>{
  const {state,gun}=fixture();state.items=[gun];
  const low=createOwnedItem(state,'beam_charge',3,2),high=createOwnedItem(state,'beam_charge',1,2);
  high.affixes={mountRange:.5,mountPierce:.5};
  state.items.push(low,high);
  let view=project(state,gun.id);
  assert.equal(view.links.length,1);assert.equal(view.links[0].kind,'modifier');assert.equal(view.links[0].sourceId,high.id);
  assert.equal(view.modules.has(low.id),false);assert.equal(synergyItemDecoration(view,low).marker,'');
  assert.match(renderSynergyDetails(view,gun.id),/脉冲蓄能器/);
  assert.match(renderSynergyDetails(view,gun.id),/挂载射程 \+7\.5%.*挂载忽略固定减伤 \+5%/);
  high.mode='off';view=project(state,gun.id);
  assert.equal(view.links[0].sourceId,low.id);assert.equal(view.modules.has(high.id),false);
  assert.doesNotMatch(renderSynergyDetails(view,gun.id),/挂载射程|挂载忽略固定减伤/);
});

test('a scanner with a turn roll shows both effects, one arrow per edge and the changed missile handling',()=>{
  const {state}=fixture();
  const rack=createOwnedItem(state,'missile',2,2),scanner=createOwnedItem(state,'scanner',2,1);
  state.items=[rack,scanner];
  const before=computeStats(state);
  scanner.affixes={neighborTurn:1,neighborFlight:.2};
  const after=computeStats(state),view=createSynergyView(state,after,rack.id);
  assert.equal(view.focused.length,2);
  const details=renderSynergyDetails(view,rack.id);
  assert.match(details,/制导链路.*邻接导弹转速.*\+20%/);
  assert.doesNotMatch(details,/僚机移速/);
  const arrows=renderSynergyConnections(view,8,7);
  assert.equal((arrows.match(/class="synergy-arrow"/g)||[]).length,synergyContactEdges(scanner,rack).length);
  assert.equal(before.totalDps,after.totalDps);
  const preview=renderLoadoutPreview({ok:true,before,after,x:2,y:1},'装配效果预览');
  assert.match(preview,/高爆导弹发射器.*转速（度\/秒） 140 → 168/);
  assert.doesNotMatch(preview,/属性无变化/);
});

test('preview includes passive pulse charging and small energy savings without a mount',()=>{
  const {state,gun}=fixture();
  const pulse=createOwnedItem(state,'emp_local',3,2),support=createOwnedItem(state,'emp_lock',2,4);
  state.items=[gun,pulse,support];
  const before=computeStats(state);
  support.affixes={neighborPulse:1,neighborSaving:.1};
  const after=computeStats(state);
  const preview=renderLoadoutPreview({ok:true,before,after,x:2,y:4},'装配效果预览');
  assert.match(preview,/近场脉冲器 · 冷却 18 → 16\.36 秒/);
  assert.match(preview,/红激光炮 · 整轮耗能 0\.55 → 0\.5467/);
});

test('rotated concave footprints mark only real shared edges and markers stay on occupied cells',()=>{
  const state=createGame(439);state.items=[];
  const reactor=createOwnedItem(state,'reactor',2,2,2),battery=createOwnedItem(state,'battery',0,2);
  state.items.push(reactor,battery);
  // Rotation 2 yields [1,1], [1,0], [0,0]; the bottom-left is a hole.
  const edges=synergyContactEdges(battery,reactor);
  assert.deepEqual(edges,[{x:76.5,y:96,dx:1,dy:0}]);
  const view=project(state,reactor.id),html=renderSynergyConnections(view,8,7);
  assert.equal((html.match(/class="synergy-connection source"/g)||[]).length,1);
  assert.match(html,/viewBox="0 0 309 270"/);assert.match(html,/aria-hidden="true" focusable="false"/);
  assert.match(synergyItemDecoration(view,reactor).marker,/left:3px;top:3px/);
  assert.equal(renderSynergyConnections(project(state),8,7),'','unselected state keeps only compact module lights');
});

test('view projection never invents relations and cargo grids never inherit active decorations',()=>{
  const {state,gun,battery}=fixture(),empty=createSynergyView(state,{synergies:[]},gun.id);
  assert.equal(empty.modules.size,0);assert.equal(renderSynergyConnections(empty,8,7),'');
  assert.equal(renderSynergyDetails(empty,gun.id),'');
  const html=renderCargoGrid({items:[{...battery,x:null,y:null,cargoX:0,cargoY:0}]});
  assert.doesNotMatch(html,/data-synergy-active|slot-synergy-marker/);
});
