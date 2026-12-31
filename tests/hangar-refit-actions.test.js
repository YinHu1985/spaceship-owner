import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats, toCargo, collectLoot } from '../src/domain.js';
import { getRefitInfo } from '../src/refit.js';
import { renderRefit } from '../src/refit-ui.js';
import { createInventoryController } from '../src/ui/controllers/inventory-controller.js';
import { createInventoryActions } from '../src/ui/actions/inventory-actions.js';
import { createCommerceActions } from '../src/ui/actions/commerce-actions.js';
import { renderHangar } from '../src/ui/views/hangar.js';
import { renderDismantle } from '../src/ui/views/dialogs.js';
import { createOwnedItem } from '../src/item-instances.js';

function fixture() {
  const state = createGame(23);
  const item = state.items.find(i => i.type === 'beam');
  const ui = { page:'hangar', selected:item.id, rotation:0, grab:{x:.5,y:2.5} };
  const confirmations = [];
  const services = {
    getState:() => state, getUI:() => ui, act:result => result.ok, render() {},
    dialogs:{confirmDismantle:id => confirmations.push(id)},
    navigate:page => { ui.page = page; ui.selected = null; },
  };
  const inventory = createInventoryController({...services, document:{querySelector:() => null}});
  const actions = {...createInventoryActions({...services, inventory}), ...createCommerceActions(services)};
  const hangar = () => renderHangar({state, ui, stats:computeStats(state)});
  return {state, item, ui, actions, hangar, confirmations};
}

function buttons(html, action) {
  return html.match(new RegExp('<button[^>]*data-action="' + action + '"[^>]*>', 'g')) || [];
}

test('the existing arrange command stores loose resources without adding a hangar transfer button',()=>{
  const {state,ui,actions,hangar}=fixture();
  const part=createOwnedItem(state,'hull_part_guardian',null,null,0,{quantity:5});
  state.pendingLoot=[part];
  assert.ok(collectLoot(state,part.id,{destination:'cargo'}).ok);
  ui.selected=part.id;
  const html=hangar();
  assert.equal(buttons(html,'storage-deposit').length,0);
  assert.equal(buttons(html,'cargo-arrange').length,1);
  actions['cargo-arrange']();
  assert.equal(state.fleet.parts.guardian,5);
  assert.equal(ui.selected,null);
});

test('landscape inspection keeps both grids and the selected item while exposing its preview or ship totals', () => {
  const {ui, state, item, actions, hangar} = fixture();
  const before = structuredClone(state);
  const toggle = () => actions['hangar-inspect']();
  assert.match(buttons(hangar(),'hangar-inspect')[0], /hidden .*aria-expanded="false"/);
  toggle();
  const open = hangar();
  assert.match(buttons(open,'hangar-inspect')[0], /aria-expanded="true"/);
  for (const id of ['ship-grid','cargo-grid','loadout-preview']) assert.ok(open.includes('id="'+id+'"'));
  toggle();
  assert.equal(ui.selected,item.id);
  assert.match(buttons(hangar(),'hangar-inspect')[0], /aria-expanded="false"/);
  toggle();
  actions.deselect();
  assert.equal(ui.hangarInspect,null);
  toggle();
  assert.match(buttons(hangar(),'hangar-inspect')[0], /aria-expanded="true"/);
  assert.match(hangar(), /class="ship-overview" aria-label="舰船属性"/);
  assert.deepEqual(state,before);
});

test('storing a module preserves the same selection, refreshes the rotated grab and hands it to the workbench', () => {
  const {state, item, ui, actions, hangar} = fixture();
  state.items = state.items.filter(i => i.x !== null);
  state.cargo = {width:3, height:1}; // The vertical beam fits only when rotated.
  const button = {dataset:{moduleId:item.id}};
  const before = hangar();
  assert.equal(buttons(before,'store').length,1);
  assert.equal(buttons(before,'refit-open').length,0);
  assert.ok(before.indexOf('data-action="store"') < before.indexOf('id="cargo-grid"'));
  actions.store(button);
  assert.equal(item.x,null);
  assert.equal(ui.selected,item.id);
  assert.equal(ui.rotation,item.rotation);
  assert.equal(ui.rotation,1);
  assert.deepEqual(ui.grab,{x:.5,y:.5});
  const after = hangar();
  assert.equal(buttons(after,'store').length,0);
  assert.equal(buttons(after,'refit-open').length,1);
  assert.ok(buttons(after,'refit-open')[0].includes(item.id));
  assert.ok(after.indexOf('data-action="refit-open"') < after.indexOf('id="cargo-grid"'));
  actions['refit-open'](button);
  assert.equal(ui.page,'refit');
  assert.equal(ui.refitSelected,item.id);
});

test('stale, blocked and protected selections never silently transfer or discard another item', () => {
  const {state, item, ui, actions, hangar, confirmations} = fixture();
  const original = structuredClone(ui);
  actions.store({dataset:{moduleId:'stale'}});
  assert.notEqual(item.x,null);
  state.items = state.items.filter(i => i.x !== null);
  state.cargo = {width:1,height:1};
  actions.store({dataset:{moduleId:item.id}});
  assert.notEqual(item.x,null);
  assert.deepEqual(ui,original);
  assert.equal(buttons(hangar(),'discard').length,0);
  assert.equal(actions.discard,undefined);
  assert.equal(actions['discard-confirm'],undefined);
  assert.deepEqual(confirmations,[]);
  assert.ok(state.items.includes(item));
  const unique = createOwnedItem(state,'emp',6,1,0,{protected:true});
  state.items.push(unique);
  ui.selected = unique.id;
  assert.equal(buttons(hangar(),'discard').length,0);
});

test('return to a port contract is local to the cargo controls and never bypasses encounter preparation', () => {
  const {state, item, ui, hangar} = fixture();
  assert.ok(toCargo(state,item.id).ok);
  assert.equal(buttons(hangar(),'contracts').length,0);
  ui.contractPort = state.map.currentId;
  assert.match(hangar(), /class="cargo-deck-controls"[^]*?data-action="contracts"[^]*?返回委托/);
  state.encounter = {phase:'preparation'};
  ui.preparingEncounter = true;
  const briefing = hangar();
  assert.equal(buttons(briefing,'contracts').length,0);
  assert.equal(buttons(briefing,'refit-open').length,0);
  assert.equal(buttons(briefing,'discard').length,0);
  const exits = buttons(briefing,'service-return');
  assert.equal(exits.length,1);
  assert.match(exits[0],/aria-label="关闭，返回战斗准备"/);
  assert.equal(buttons(briefing,'encounter-open').length,0);
});

test('one material ledger precedes both workshop panels regardless of the selection', () => {
  const {state,item} = fixture();
  assert.ok(toCargo(state,item.id).ok);
  const material = createOwnedItem(state,'refit_optics',null,null,0,{quantity:5});
  const stored = createOwnedItem(state,'refit_optics',null,null,0,{quantity:7});
  const parts = createOwnedItem(state,'hull_part_spinal',null,null,0,{quantity:3});
  state.pendingLoot.push(material,stored,parts);
  assert.ok(collectLoot(state,material.id,{destination:'cargo'}).ok);
  assert.ok(collectLoot(state,parts.id,{destination:'cargo'}).ok);
  assert.ok(collectLoot(state,stored.id).ok);
  for (const selectedId of [null,material.id,parts.id,item.id]) {
    const html = renderRefit(state,{selectedId});
    const ledger = html.indexOf('class="refit-material-ledger"');
    assert.equal((html.match(/class="refit-material-ledger"/g)||[]).length,1);
    assert.match(html,/光学基片<\/span><b>12<\/b>/);
    if(selectedId===material.id)assert.match(html,/舰队持有<\/span><strong>12 件/);
    if(selectedId===parts.id)assert.match(html,/舰船零件<\/h3>[^]*舰队持有<\/span><strong>5 件/);
    assert.ok(ledger < html.indexOf('class="panel refit-cargo-panel"'));
    assert.ok(ledger < html.indexOf(selectedId?'class="panel refit-selected"':'class="panel refit-empty"'));
    if (selectedId!==item.id) assert.equal(buttons(html,'refit-dismantle').length,0);
  }
});

test('workbench sorting repacks cargo and keeps single and batch selections attached to their modules', () => {
  const {state,ui,actions}=fixture();
  const modules=state.items.filter(item=>item.x===null);
  const installed=structuredClone(state.items.filter(item=>item.x!==null));
  const chosen=modules[0];
  ui.page='refit';
  actions['refit-select']({dataset:{moduleId:chosen.id}});
  const view=()=>renderRefit(state,{selectedId:ui.refitSelected,batch:ui.refitBatch});
  const sort=()=>{
    const header=view().match(/<header class="refit-cargo-heading">[^]*?<\/header>/)?.[0]||'';
    assert.match(header,/data-action="cargo-arrange"[^>]*aria-label="整理货仓"[^>]*>整理</);
    chosen.cargoY=5;
    actions['cargo-arrange']();
    assert.ok(chosen.cargoY<5);
    assert.deepEqual(state.items.filter(item=>item.x!==null),installed);
  };
  sort();
  assert.equal(ui.refitSelected,chosen.id);
  assert.match(view(),/refit-selected-header/);
  assert.equal(view().match(/class="refit-listed-item" data-gear-preview=/g)?.length,installed.length);
  actions['refit-batch-start']();
  for(const item of modules)actions['refit-batch-toggle']({dataset:{moduleId:item.id}});
  sort();
  assert.deepEqual(ui.refitBatch,modules.map(item=>item.id));
  const html=view();
  assert.equal(html.match(/class="cargo-batch-check"/g)?.length,modules.length);
  assert.equal(html.match(/class="refit-listed-item" data-gear-preview=/g)?.length,modules.length);
  for(const item of modules)assert.ok(html.includes(`第 ${item.cargoY+1} 行 · 第 ${item.cargoX+1} 列`));
  assert.doesNotMatch(buttons(html,'refit-batch-review')[0],/disabled/);
});

test('only the selected equipment header offers dismantling and the confirmation previews recovery', () => {
  const {state, item, actions, confirmations} = fixture();
  assert.ok(toCargo(state,item.id).ok);
  const info = getRefitInfo(state,item.id);
  const html = renderRefit(state,{selectedId:item.id});
  const header = html.match(/<header class="refit-selected-header"[^]*?<\/header>/)?.[0] || '';
  assert.equal(buttons(html,'refit-dismantle').length,1);
  assert.ok(buttons(header,'refit-dismantle')[0]?.includes('data-module-id="'+item.id+'"'));
  assert.match(header,/拆解装备/);
  assert.equal(buttons(html,'refit-dismantle-confirm').length,0);
  assert.ok(!html.includes('refit-salvage-preview'));
  actions['refit-dismantle']({dataset:{moduleId:item.id}});
  assert.deepEqual(confirmations,[item.id]);
  assert.ok(state.items.includes(item));
  const confirmation = renderDismantle({info,id:item.id,item});
  assert.match(confirmation,/class="refit-salvage-preview"[^]*回收率/);
  for (const drop of info.dismantle.yields) assert.ok(confirmation.includes(drop.name));
  assert.ok(buttons(confirmation,'refit-dismantle-confirm')[0]?.includes('data-module-id="'+item.id+'"'));
  const protectedItem = createOwnedItem(state,'emp',6,1,0,{protected:true});
  state.items.push(protectedItem);
  assert.ok(toCargo(state,protectedItem.id).ok);
  const locked = renderRefit(state,{selectedId:protectedItem.id});
  assert.match(buttons(locked,'refit-dismantle')[0],/disabled/);
});

const capWarning='装备已经逼近该品质的强化上限，重铸可能无法取得最好的结果。';

test('workbench shows effects, material shortages and upgrade outcomes without revealing scores', () => {
  const {state,item}=fixture();
  assert.ok(toCargo(state,item.id).ok);
  const view=()=>renderRefit(state,{selectedId:item.id});
  assert.match(view(),/白色装备没有可改造的词条/);
  item.affixes={power:1,rate:.25};
  state.scrap=0;
  const before=structuredClone(state);
  const info=getRefitInfo(state,item.id),html=view();
  assert.deepEqual(state,before);
  assert.match(html,/class="gear-stats\b[^]*主属性[^]*词条加成[^]*refit-roll-list/);
  assert.equal(html.match(/>词条加成</g)?.length,1);
  assert.match(html,/class="is-perfect">威力 \+35%/);
  assert.doesNotMatch(html,/总强度|词条强度|重铸范围|每 0\.05 一档|品质上限|现有词条最多可达/);
  assert.match(html,/结果可能降低[^]*品质不变/);
  assert.match(html,/威力 \+35%<\/strong><span>满变<\/span>/);
  assert.match(html,/射速 \+6\.25%<\/strong>\s*<span class="refit-roll-warning">受品质限制/);
  assert.ok(html.includes(capWarning));
  assert.match(html,/提升品质[^]*蓝色 → [^]*紫色/);
  assert.match(html,/升品后每次重铸需 450 信用点。/);
  assert.match(html,/超限将改用奇点晶核。/);
  assert.match(html,/超限后 · <span class="refit-effect-gain">威力 \+42%/);
  assert.doesNotMatch(html,/合金|运行日志不足/);
  assert.match(html,/微晶导体不足|光学基片不足|精密传动件不足/);
  assert.equal(buttons(html,'refit-reroll').length,2);
  assert.equal(buttons(html,'refit-overlimit').length,1);
  assert.match(buttons(html,'refit-overlimit')[0],/data-key="power"[^]*disabled/);
  assert.match(buttons(html,'refit-promote')[0],/disabled/);
  assert.doesNotMatch(html,/refit-enhance|refit-overlimit-confirm|强化至/);
  for(const option of [...info.rerolls,info.promotion,...info.overlimits]){
    for(const {name,count,owned} of option.costs){
      const pair=owned.toLocaleString('zh-CN')+' <i>/ '+count.toLocaleString('zh-CN');
      assert.ok(html.includes(name+'</span><b>'+pair));
    }
  }
  state.credits=149;
  assert.ok(buttons(view(),'refit-reroll').every(tag=>tag.includes('disabled')));
});

test('the cap warning is shown once and only linked to rerolls that cannot reach a perfect roll',()=>{
  const {state,item}=fixture();
  assert.ok(toCargo(state,item.id).ok);
  const view=()=>renderRefit(state,{selectedId:item.id});
  state.credits=2000;
  for(const [affixes,limited] of [
    [{},[]],
    [{power:.5,rate:.5},[]],
    [{power:.8,rate:.8},[]],
    [{power:1,rate:1},[]],
    [{power:1,rate:.25},['rate']],
    [{power:.8,rate:.8,efficiency:.3},['power','rate','efficiency']],
    [{power:.05,rate:.7},['rate']],
  ]){
    item.affixes=affixes;
    const html=view();
    const marked=buttons(html,'refit-reroll').filter(b=>b.includes('aria-describedby="refit-roll-warning"'));
    assert.deepEqual(marked.map(b=>b.match(/data-key="([^"]+)"/)[1]),limited);
    assert.equal(html.split(capWarning).length,limited.length?2:1);
  }
  state.encounter={};
  assert.ok(!view().includes(capWarning));
});
