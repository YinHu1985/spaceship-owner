import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { resolveItem } from '../src/equipment.js';
import { affixLabel } from '../src/item-presentation.js';
import { renderEquipmentStats, renderItemTooltip, gearPreviewData, renderAffixSummary } from '../src/ui/views/equipment-stats.js';

const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

test('a tooltip displays only current values and actual effects, with no roll scores or meters',()=>{
  const item={type:'beam',affixes:{power:1,rate:.05,efficiency:.45}};
  const original=structuredClone(item);
  const html=renderItemTooltip(item);
  const [primary,rolls]=html.split('<div class="gear-rolls">');
  assert.match(text(primary),/红激光炮.*蓝色 · 稀有.*主属性 光束伤害 13.5.*射击间隔 0.198 秒/);
  assert.match(primary,/gear-gain">13\.5.*gear-gain">0\.198 秒.*gear-gain">0\.4956/);
  assert.doesNotMatch(html,/→|gear-prior|gear-roll-value|--roll:|强度|占用|含邻接/);
  assert.doesNotMatch(primary,/威力 \+|射速 \+|耗电 −/);
  assert.equal(text(rolls.split('<div class="tooltip-synergy">')[0]).trim(),'词条加成 威力 +35% 满变 射速 +1.25% 耗电 −9.9%');
  assert.equal(html.match(/class="gear-roll-effect"/g).length,3);
  assert.doesNotMatch(html,/\stitle=/);
  assert.deepEqual(item,original);
});

test('cross-guards and neighbor-only effects do not become innate on a plain model',()=>{
  const item={type:'armor',affixes:{crossGuard:.75,neighborRange:.5}};
  const [primary,rolls]=renderEquipmentStats(item).split('<div class="gear-rolls">');
  assert.match(text(primary),/装甲耐久 45.*装甲减实弹 4/);
  assert.doesNotMatch(primary,/装甲减光束|邻接武器射程/);
  assert.match(rolls,/装甲减光束 \+1\.5.*邻接武器射程 \+6%/);
  const mirror=renderEquipmentStats({type:'armor_mirror',affixes:{crossGuard:.75}});
  assert.match(text(mirror),/装甲减光束 6.5.*词条加成.*装甲减光束 \+1.5/);
});

test('ballistic stats highlight improvements without repeating their unmodified values',()=>{
  const html=renderEquipmentStats({type:'cannon',affixes:{blast:.5,splash:1}});
  assert.match(text(html),/爆炸半径 40.5.*溅射 75%.*词条加成.*爆炸半径 \+12.5%.*溅射比例 \+15%/);
  assert.match(html,/gear-gain">40\.5.*gear-gain">75%/);
  assert.doesNotMatch(html,/36|60%|→/);
});

test('missile durability and gun output are separate from payload damage and fixed reduction',()=>{
  const torpedo=renderItemTooltip({type:'torpedo',affixes:{missileHp:1}});
  assert.match(text(torpedo),/导弹伤害 168.*弹体耐久 92\.4.*重型鱼雷.*弹体耐久 \+40%/);
  assert.match(torpedo,/gear-gain">92\.4</);
  assert.match(text(renderItemTooltip('cluster')),/每枚伤害 18.*母弹耐久 28.*重型导弹/);
  const gun={id:'pd',type:'pointdefense',x:2,y:2,affixes:{interceptPower:1}};
  const state={items:[gun,{type:'scanner',id:'scan',x:2,y:1}]};
  const html=renderItemTooltip(gun,state);
  assert.match(text(html),/自身 含邻接.*近防射速 4 发\/秒 4\.6 发\/秒.*单发拦截威力 17\.55 17\.55.*制导减伤 3 3/);
  assert.match(text(html),/每秒拦截威力 70\.2 80\.73.*词条加成 拦截威力 \+35%/);
});

test('system energy costs keep their units and small savings in both tooltips and trade-sized cards',()=>{
  for(const [item,expected] of [
    [{type:'shield',affixes:{shieldSaving:.05,rechargeSaving:.5}},/维持耗能 \/ 秒 0\.1379.*每点回盾耗能 0\.102.*词条加成.*运行节能 \+1\.5%.*回盾节能 \+15%/],
    [{type:'thruster',affixes:{driveSaving:1}},/移动耗能 \/ 秒 0\.252.*推进节能 \+30%/],
    [{type:'pointdefense',affixes:{interceptSaving:1}},/近防单发耗能 0\.154.*拦截节能 \+30%/],
  ]){
    assert.match(text(renderItemTooltip(item)),expected);
    assert.match(text(renderEquipmentStats(item,{compact:true})),expected);
    assert.match(renderEquipmentStats(item),/gear-gain/);
    assert.doesNotMatch(renderEquipmentStats(item),/gear-loss|→/);
  }
  for(const type of ['scanner','ai_basic','armor'])assert.doesNotMatch(renderItemTooltip(type),/耗能/);
});

test('installed tooltip compares the rolled item with its neighbors and marks benefits and drawbacks separately',()=>{
  const gun={id:'gun',type:'beam',x:2,y:2,affixes:{power:.5}};
  const charge={id:'mount',type:'beam_charge',x:3,y:2};
  const prism={id:'lens',type:'prism',x:1,y:2};
  const state={items:[gun,charge,prism,{id:'cpu',type:'ai_basic',x:2,y:1}]};
  const html=renderItemTooltip(gun,state);
  assert.match(text(html),/主属性 自身 含邻接 .*光束伤害 11\.75 32\.43 .*宽度 8 6\.4 .*预热 — 0\.3 秒/);
  assert.match(html,/gear-gain">32\.43<.*gear-loss">0\.6 秒<.*gear-loss">1\.485<.*gear-loss">6\.4<.*gear-loss">0\.3 秒</);
  assert.doesNotMatch(html,/gear-prior|→|强度/);
  charge.mode=prism.mode='off';
  assert.doesNotMatch(renderItemTooltip(gun,state),/含邻接|gear-loss/);
  assert.doesNotMatch(renderItemTooltip({...gun,x:null,y:null},state),/含邻接/);
});

test('installed system comparison highlights capacity and lower charges, not the template stats',()=>{
  const shield={id:'shield',type:'shield',x:2,y:2,affixes:{capacity:.5,rechargeSaving:1}};
  const state={items:[shield,{id:'power',type:'reactor',x:4,y:2},
    {id:'scan',type:'scanner',x:2,y:4,affixes:{neighborSystemSaving:1}}]};
  const html=renderItemTooltip(shield,state);
  assert.match(text(html),/自身 含邻接 .*护盾容量 84 100\.8 .*每点回盾耗能 0\.084 0\.0739/);
  assert.match(html,/gear-gain">100\.8<.*gear-gain">0\.0739</);
  assert.doesNotMatch(html,/gear-loss|>70<|>0\.12</);
});

test('serialized previews preserve old upgrades and identify an overlimit roll once',()=>{
  const item={type:'beam',upgradeLevel:1,statBonuses:{beam:1},enhancements:{power:1},affixes:{power:1.2,rate:.4},
    refit:{baseRarity:'blue',baseScore:1.4,rollCount:0,promoted:true,overlimit:'power'}};
  const copy=JSON.parse(gearPreviewData(item));
  const html=renderEquipmentStats(copy);
  assert.equal(html,renderEquipmentStats(resolveItem(item)));
  assert.match(text(html),/光束伤害 18.4.*威力 \+42% 超限/);
  assert.doesNotMatch(html,/12\.96|强度|1\.20|→/);
  assert.doesNotMatch(html,/满变/);
  assert.match(text(renderAffixSummary(copy)),/词条加成 威力 \+42% 超限 射速 \+10%/);
});

test('all equipment families have a main section, cargo and plain items have no synthetic bonuses',()=>{
  for(const [type,d] of Object.entries(CATALOG)){
    if(d.legacy)continue;
    const html=renderEquipmentStats(type);
    if(d.cargoOnly){assert.equal(html,'');continue;}
    assert.match(html,/主属性.*<dt>/,type);
    assert.doesNotMatch(html,/NaN|undefined|词条加成|gear-rolls|基础 →/,type);
    assert.equal(renderAffixSummary(type),'');
    for(const key of d.affixPool??[]){
      const item={type,affixes:{[key]:.5}};
      const body=renderItemTooltip(item);
      assert.ok(body.includes(affixLabel(resolveItem(item),key,.5)),type+' '+key);
      assert.doesNotMatch(body,/undefined|NaN|Infinity|\stitle=|gear-roll-value|gear-prior|词条强度|总强度|→/,type);
    }
  }
});
