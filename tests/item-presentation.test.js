import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { resolveItem } from '../src/equipment.js';
import { itemDisplayName, itemCategoryLabel, itemStorageLabel, itemHelpLink, itemRarity, itemRarityStyle, equipmentEffect } from '../src/item-presentation.js';
import { renderCargoGrid, renderLootChoices } from '../src/cargo-ui.js';
import { renderRefit } from '../src/refit-ui.js';
import { renderPageHeading, renderPanelHeading } from '../src/ui-headings.js';

test('instance names and weapon descriptions agree across cargo and refit without changing the item',()=>{
  const item={id:'custom-beam',type:'beam',x:null,y:null,cargoX:0,cargoY:0,rotation:0,upgradeLevel:2,enhancements:{power:1,cooldown:1},statBonuses:{},mode:'auto'};
  const before=structuredClone(item),resolved=resolveItem(item),name=itemDisplayName(item);
  assert.equal(name,'红激光炮 +2 · 改造 2');
  assert.equal(itemDisplayName(resolved),name);
  assert.match(renderCargoGrid({items:[item]}),/红激光炮 \+2 · 改造 2，白色，货仓/);
  assert.match(renderLootChoices([item]),/红激光炮 \+2 · 改造 2/);
  const workshop=renderRefit({items:[item],ship:{configuration:'balanced',upgrades:{grid:0}},cargo:{width:8,height:6}},{selectedId:item.id});
  assert.match(workshop,/<h2>红激光炮 \+2<\/h2>/);
  assert.match(workshop,/已完成 2 次改造/);
  assert.match(workshop,/0\.2375 秒/);
  assert.match(equipmentEffect(item),/光束火力 \+23\.33/);
  assert.match(equipmentEffect(item),/1\.1 电能 \/ 发/);
  assert.deepEqual(item,before);
});

test('materials retain their own category, storage label and help route rather than becoming trade goods',()=>{
  const material={id:'material',type:'refit_core',x:null,y:null,cargoX:0,cargoY:0};
  const goods={id:'goods',type:'ore_titanium',x:null,y:null,cargoX:1,cargoY:0};
  assert.equal(itemCategoryLabel(material),'改造材料');
  assert.equal(itemCategoryLabel(material,{compact:true}),'改造材料');
  assert.equal(itemStorageLabel(material),'改造材料');
  assert.equal(itemStorageLabel(goods),'贸易货物');
  assert.equal(itemStorageLabel('beam'),'');
  assert.deepEqual(itemHelpLink(material),{topic:'refit',label:'改造说明'});
  assert.deepEqual(itemHelpLink(goods),{topic:'trade',label:'贸易规则'});
  assert.match(equipmentEffect(material),/改造材料 · 单格存储/);
  assert.match(renderLootChoices([material]),/蓝色 · 1 格 · 改造材料/);
  assert.doesNotMatch(renderLootChoices([material]),/贸易货物/);
});

test('rarity presentation accepts templates, instances and resolved gear with identical colors',()=>{
  const item={type:'beam_blue',enhancements:{power:1}},resolved=resolveItem(item);
  assert.deepEqual(itemRarity(item),itemRarity('beam_blue'));
  assert.deepEqual(itemRarity(resolved),itemRarity(CATALOG.beam_blue));
  assert.equal(itemRarityStyle(item),itemRarityStyle(resolved));
  assert.match(itemRarityStyle(item,{includeItemColor:true}),/^--item-color:/);
  assert.match(equipmentEffect('beam_blue'),/1\.73 电能 \/ 发/);
  assert.match(equipmentEffect('siegebeam'),/照射 3s/);
  assert.match(equipmentEffect('emp'),/清除敌弹与非首领单位/);
});

test('trade headings render imported NPC names as text while retaining explicit action markup',()=>{
  const npcName='<img src=x onerror="alert(1)"> & <script>bad()</script>',action='<button data-action="nav">返回</button>';
  const page=renderPageHeading('PERSONAL EXCHANGE',`与${npcName}交易`,action);
  const panel=renderPanelHeading(npcName,'<库存>',action);
  for(const html of [page,panel]){
    assert.doesNotMatch(html,/<img\b|<script\b|onerror="/);
    assert.match(html,/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.match(html,/&amp; &lt;script&gt;bad\(\)&lt;\/script&gt;/);
    assert.ok(html.includes(action));
  }
  assert.match(panel,/&lt;库存&gt;/);
});
