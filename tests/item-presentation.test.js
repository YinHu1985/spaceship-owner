import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { resolveItem } from '../src/equipment.js';
import { itemDisplayName, itemCategoryLabel, itemStorageLabel, itemHelpLink, itemRarity, itemRarityStyle, equipmentEffect, affixText } from '../src/item-presentation.js';
import { renderCargoGrid, renderLootChoices } from '../src/cargo-ui.js';
import { renderRefit } from '../src/refit-ui.js';
import { renderPageHeading, renderPanelHeading } from '../src/ui-headings.js';
import { renderItemHelp } from '../src/ui/views/dialogs.js';

test('every rarity keeps a solid accent and a translucent item background',()=>{
  for(const rarity of Object.keys(RARITIES)){
    const style=itemRarityStyle({rarity});
    assert.match(style,/--rarity-color:#[a-f0-9]{6};/i);
    const alpha=style.match(/--rarity-bg:#[a-f0-9]{6}([a-f0-9]{2})/i)?.[1];
    assert.ok(parseInt(alpha,16)>0 && parseInt(alpha,16)<255,rarity);
  }
});

test('instance names and weapon descriptions agree across cargo and refit without changing the item',()=>{
  const item={id:'custom-beam',type:'beam',x:null,y:null,cargoX:0,cargoY:0,rotation:0,upgradeLevel:2,enhancements:{power:1,cooldown:1},statBonuses:{},mode:'auto'};
  const before=structuredClone(item),resolved=resolveItem(item),name=itemDisplayName(item);
  assert.equal(name,'红激光炮 +2 · 改造 2');
  assert.equal(itemDisplayName(resolved),name);
  assert.match(renderCargoGrid({items:[item]}),/红激光炮 \+2 · 改造 2，白色，货仓/);
  assert.match(renderLootChoices([item]),/红激光炮 \+2 · 改造 2/);
  const workshop=renderRefit({items:[item],ship:{hullType:'spinal',upgrades:{grid:0}},cargo:{width:8,height:8}},{selectedId:item.id});
  assert.match(workshop,/<h2>红激光炮 \+2<\/h2>/);
  assert.match(workshop,/旧版改造 2/);
  assert.match(workshop,/0\.19 秒/);
  assert.match(equipmentEffect(item),/光束 12\.96/);
  assert.match(equipmentEffect(item),/0\.58 电能 \/ 轮/);
  assert.deepEqual(item,before);
});

test('refitted equipment identifies the locked affix and stored color without showing the quality budget',()=>{
  const item={id:'refitted',type:'beam',affixes:{power:1.2,rate:1,velocity:.5},
    refit:{baseRarity:'purple',baseScore:1.9,rollCount:8,promoted:true,overlimit:'power'}};
  assert.equal(itemDisplayName(item),'红激光炮 · 超限');
  assert.equal(itemRarity(item).label,'橙色');
  assert.match(affixText(item),/威力 \+42%（超限）/);
  const help=renderItemHelp(item);
  assert.doesNotMatch(help,/2\.70 \/ 2\.50|总强度|gear-roll-value/);
  assert.match(help,/威力 \+42%.*超限/);
  assert.match(help,/重铸 8 次 · 已升品 · 超限锁定/);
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
  assert.match(renderLootChoices([material]),/紫色 · 1 格 · 改造材料/);
  assert.match(renderLootChoices([{...material,type:'refit_singularity'}]),/橙色 · 1 格 · 改造材料/);
  assert.doesNotMatch(renderLootChoices([material]),/贸易货物/);
});

test('rarity presentation accepts templates, instances and resolved gear with identical colors',()=>{
  const item={type:'beam_uv',affixes:{power:.85},enhancements:{power:1}},resolved=resolveItem(item);
  assert.equal(itemRarity(item).label,'蓝色');
  assert.equal(itemRarity(CATALOG.beam_uv).label,'白色');assert.deepEqual(itemRarity(resolved),itemRarity(item));
  assert.equal(itemRarityStyle(item),itemRarityStyle(resolved));
  assert.match(itemRarityStyle(item,{includeItemColor:true}),/^--item-color:/);
  assert.match(equipmentEffect('beam_uv'),/2\.4 电能 \/ 轮/);
  assert.match(equipmentEffect('siegebeam'),/持续 3 秒/);
  assert.match(equipmentEffect('emp'),/全屏消弹，击毁普通敌机/);
});

test('neighbor bonuses appear once as rolled affixes and never as raw stats on their provider',()=>{
  for(const [type,def] of Object.entries(CATALOG)){
    for(const key of def.affixPool?.filter(k=>k.startsWith('neighbor'))||[]){
      const item={type,id:'provider',affixes:{[key]:.5}};
      const label=affixText(item),html=renderItemHelp(item);
      assert.match(label,/邻接.+ \+[\d.]+%/,key);
      assert.equal(equipmentEffect(item),equipmentEffect(type),key);
      assert.equal(html.split(label).length,2,key);
      assert.doesNotMatch(html,/neighbor[A-Z]|undefined|NaN/);
    }
  }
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
