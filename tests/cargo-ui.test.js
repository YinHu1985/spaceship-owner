import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCargoGrid,renderLootChoices} from '../src/cargo-ui.js';
import {renderIncome,renderLootDiscard} from '../src/ui/views/dialogs.js';
import {getShape} from '../src/game.js';

const item=(id,type,cargoX,cargoY,rotation=0)=>({id,type,x:null,y:null,cargoX,cargoY,rotation});
const cargoModule=(html,id)=>html.match(new RegExp(`<div [^>]*data-item="${id}"[^>]*>[\\s\\S]*?</div>`))?.[0];

test('cargo exposes exactly its finite cells and persisted module coordinates',()=>{
  const stored=item('beam-1','beam',5,2),html=renderCargoGrid({items:[stored]});
  assert.equal((html.match(/class="cargo-cell slot-cell"/g)||[]).length,64);
  assert.match(html,/data-cols="8" data-rows="8"/);
  assert.match(html,/data-x="7" data-y="7" data-cargo-x="7" data-cargo-y="7"/);
  assert.doesNotMatch(html,/data-cargo-y="8"/);
  assert.match(cargoModule(html,'beam-1'),/grid-column:6\/span 1;grid-row:3\/span 2/);
  assert.match(cargoModule(html,'beam-1'),/data-inventory="cargo"/);
  assert.equal(stored.cargoX,5);
  assert.equal(stored.cargoY,2);
});

test('trade shows only unstaged inventory without collapsing gaps or growing its cargo',()=>{
  const items=[item('a','beam',0,0),item('b','armor',4,4)],before=structuredClone(items);
  const html=renderCargoGrid({id:'own-trade-grid',items,width:8,height:8,interaction:'trade',side:'sell',selectedTradeIds:['a'],prices:{b:96}});
  assert.equal((html.match(/class="cargo-cell slot-cell"/g)||[]).length,64);
  assert.equal((html.match(/data-trade-id=/g)||[]).length,1);
  assert.doesNotMatch(html,/data-trade-id="a"/);
  assert.match(html,/data-trade-id="b" data-side="sell"/);
  assert.match(html,/grid-column:5\/span 3;grid-row:5\/span 1/);
  assert.match(html,/<button type="button" class="cargo-grid-item exchange-item/);
  assert.doesNotMatch(html,/data-action="rotate"/);
  assert.deepEqual(items,before);
});

test('rotated irregular cargo draws only occupied tiles and retains the empty corner',()=>{
  const stored=item('reactor-1','reactor',2,1,1),html=cargoModule(renderCargoGrid({items:[stored]}),'reactor-1');
  const shape=getShape('reactor',1);
  assert.equal(shape.length,3);
  assert.equal((html.match(/class="item-tile slot-item-cell"/g)||[]).length,3);
  for(const [x,y]of shape)assert.ok(html.includes(`class="item-tile slot-item-cell" style="grid-column:${x+1};grid-row:${y+1}"`));
  for(let y=0;y<2;y++)for(let x=0;x<2;x++)if(!shape.some(c=>c[0]===x&&c[1]===y))assert.ok(!html.includes(`class="item-tile slot-item-cell" style="grid-column:${x+1};grid-row:${y+1}"`));
  assert.match(html,/rotate\(90deg\)/);
  assert.match(html,/grid-column:3\/span 2;grid-row:2\/span 2/);
});

test('batch selection marks only eligible equipment on occupied cells and keeps blocked items visible',()=>{
  const items=[item('corner','reactor',0,0),item('chip','refit_optics',1,0),
    item('rotated','reactor',3,0,1),item('spare','beam',5,0)];
  const before=structuredClone(items);
  const html=renderCargoGrid({items,interaction:'select',selectAction:'refit-batch-toggle',
    selectableIds:['corner','rotated','spare'],selectedIds:['corner','rotated','chip','missing']});
  assert.match(html,/cargo-batch-grid/);
  const cards=html.match(/<button [^>]*data-action="refit-batch-toggle"[^]*?<\/button>/g);
  assert.equal(cards.length,items.length);
  const card=id=>cards.find(row=>row.includes(`data-module-id="${id}"`));
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,2);
  assert.equal((html.match(/class="cargo-batch-check"/g)||[]).length,2);
  assert.match(card('corner'),/aria-pressed="true"[^]*cargo-batch-check" style="grid-column:1;grid-row:1"/);
  assert.match(card('rotated'),/aria-pressed="true"[^]*cargo-batch-check" style="grid-column:2;grid-row:1"/);
  assert.match(card('chip'),/aria-pressed="false"[^>]* disabled[^>]*aria-disabled="true"[^>]*grid-column:2\/span 1;grid-row:1\/span 1/);
  assert.match(card('spare'),/aria-pressed="false"/);
  assert.doesNotMatch(card('spare'),/disabled|cargo-batch-check/);
  assert.deepEqual(items,before);
});

test('an empty batch allowlist disables every item while single selection remains unchanged',()=>{
  const args={items:[item('a','beam',0,0)],interaction:'select',selectedId:'a'};
  const batch=renderCargoGrid({...args,selectableIds:[]});
  assert.match(batch,/aria-pressed="false"[^>]* disabled/);
  assert.doesNotMatch(batch,/cargo-batch-check/);
  const single=renderCargoGrid(args);
  assert.match(single,/data-action="refit-select" data-module-id="a" aria-pressed="true"/);
  assert.doesNotMatch(single,/cargo-batch-| disabled/);
});

test('cargo labels and instance identifiers cannot inject markup or attributes',()=>{
  const malicious='x"><img src=x onerror="alert(1)">';
  const html=renderCargoGrid({id:malicious,label:malicious,items:[item(malicious,'armor',0,0)],selectedId:malicious});
  assert.doesNotMatch(html,/<img/);
  assert.doesNotMatch(html,/onerror="/);
  assert.match(html,/data-item="x&quot;&gt;&lt;img/);
  assert.match(html,/aria-label="x&quot;&gt;&lt;img/);
  assert.match(renderLootChoices([item(malicious,'armor',0,0)],malicious),/data-loot-item="x&quot;&gt;&lt;img/);
});

test('trade prices use quote overrides, retain free prices, and fall back to stock prices',()=>{
  const stored={...item('a','armor',0,0),price:160};
  const zero=renderCargoGrid({items:[stored],interaction:'trade',side:'buy',prices:{a:0}});
  assert.match(zero,/>0<\/small>/);
  assert.match(zero,/购入，0 信用点/);
  const quoted=renderCargoGrid({items:[stored],interaction:'trade',prices:new Map([['a',12345]])});
  assert.match(quoted,/>12,345<\/small>/);
  const fallback=renderCargoGrid({items:[stored],interaction:'trade',prices:new Map()});
  assert.match(fallback,/>160<\/small>/);
});

test('one-cell stacks abbreviate large quantities without losing exact labels or enabling hull part sales',()=>{
  const parts={...item('part','hull_part_spinal',0,0),quantity:1234};
  const own=renderCargoGrid({items:[parts],interaction:'trade',side:'sell'});
  assert.match(own,/×1234，[^"]*不可出售/);
  assert.match(own,/aria-disabled="true"/);
  assert.match(own,/>1\.2千<\/small>/);
  assert.match(own,/>禁售<\/small>/);
  const material={...item('lens','refit_optics',0,0),quantity:1e12,price:60e12};
  const stock=renderCargoGrid({items:[material],interaction:'trade',side:'buy'});
  assert.match(stock,/×1000000000000，[^"]*购入，60,000,000,000,000 信用点/);
  assert.match(stock,/>1兆<\/small>/);
  assert.match(stock,/>60兆<\/small>/);
});

test('commodities have rotation controls and loot choices expose independent pickup identities',()=>{
  const goods=item('ore-1','ore_titanium',1,1,1),weapon=item('beam-2','beam',0,0);
  const html=renderCargoGrid({items:[goods],selectedId:'ore-1'});
  assert.match(html,/data-action="rotate" data-module-id="ore-1"/);
  assert.match(cargoModule(html,'ore-1'),/rotate\(90deg\)/);
  const choices=renderLootChoices([goods,weapon],'ore-1');
  assert.equal((choices.match(/class="loot-choice /g)||[]).length,2);
  assert.match(choices,/data-action="loot-select" data-module-id="ore-1" data-loot-item="ore-1" draggable="false" aria-pressed="true"/);
  assert.match(choices,/data-loot-item="beam-2" draggable="false" aria-pressed="false"/);
  assert.match(choices,/紫色 · 3 格 · 贸易货物/);
  assert.match(renderLootChoices([]),/货仓物品拖回这里暂存.*完成整理/);
});

test('pending loot and cargo labels distinguish different native bonuses on the same model',()=>{
  const shots = [{...item('one','beam',0,0),affixes:{power:1}}, {...item('two','beam',1,0),affixes:{rate:.4}}];
  const before = structuredClone(shots);
  const grid=renderCargoGrid({items:shots,selectedId:'one'});
  assert.doesNotMatch(grid,/\stitle=/);
  assert.match(cargoModule(grid,'one'),/aria-label="红激光炮，蓝色，货仓，2 格，词条加成，威力 \+35%"/);
  assert.match(cargoModule(grid,'two'),/aria-label="红激光炮，绿色，货仓，2 格，词条加成，射速 \+10%"/);
  const choices=renderLootChoices(shots);
  assert.match(choices,/蓝色 · 2 格[^]*威力 \+35%/);
  assert.match(choices,/绿色 · 2 格[^]*射速 \+10%/);
  const state={pendingLoot:shots};
  for(const html of [choices,renderIncome({state,receipt:{items:shots,gains:{}}}),renderLootDiscard(state)]) {
    assert.doesNotMatch(html,/\stitle=/);
    assert.equal(html.match(/class="gear-roll-summary"/g).length,2);
    assert.match(html,/词条加成[^]*威力 \+35%[^]*满变[^]*词条加成[^]*射速 \+10%/);
    if(html!==choices)assert.equal(html.match(/data-gear-preview=/g).length,2);
  }
  assert.deepEqual(shots,before);
});
