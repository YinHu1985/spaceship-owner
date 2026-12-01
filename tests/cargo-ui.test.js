import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCargoGrid,renderLootChoices} from '../src/cargo-ui.js';
import {getShape} from '../src/game.js';

const item=(id,type,cargoX,cargoY,rotation=0)=>({id,type,x:null,y:null,cargoX,cargoY,rotation});
const cargoModule=(html,id)=>html.match(new RegExp(`<div [^>]*data-item="${id}"[^>]*>[\\s\\S]*?</div>`))?.[0];

test('cargo exposes exactly its finite cells and persisted module coordinates',()=>{
  const stored=item('beam-1','beam',5,2),html=renderCargoGrid({items:[stored],width:8,height:6});
  assert.equal((html.match(/class="cargo-cell slot-cell"/g)||[]).length,48);
  assert.match(html,/data-cols="8" data-rows="6"/);
  assert.match(html,/data-x="7" data-y="5" data-cargo-x="7" data-cargo-y="5"/);
  assert.doesNotMatch(html,/data-cargo-y="6"/);
  assert.match(cargoModule(html,'beam-1'),/grid-column:6\/span 1;grid-row:3\/span 3/);
  assert.match(cargoModule(html,'beam-1'),/data-inventory="cargo"/);
  assert.equal(stored.cargoX,5);
  assert.equal(stored.cargoY,2);
});

test('trade shows only unstaged inventory without collapsing gaps or growing its cargo',()=>{
  const items=[item('a','beam',0,0),item('b','armor',4,4)],before=structuredClone(items);
  const html=renderCargoGrid({id:'own-trade-grid',items,width:8,height:6,interaction:'trade',side:'sell',selectedTradeIds:['a'],prices:{b:96}});
  assert.equal((html.match(/class="cargo-cell slot-cell"/g)||[]).length,48);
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
  assert.match(renderLootChoices([]),/所有物品已处理/);
});
