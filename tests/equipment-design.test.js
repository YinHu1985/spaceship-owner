import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { affixRule, affixScore, qualityFor } from '../src/affixes.js';
import { resolveItem } from '../src/equipment.js';
import { makeItemInstance } from '../src/item-instances.js';
import { computeStats } from '../src/ship-stats.js';
import { SYSTEM_POWER_COSTS } from '../src/system-models.js';
import { effectiveReduction, resolveHit } from '../src/combat-damage.js';
import { affixPoolText, affixText, equipmentEffect } from '../src/item-presentation.js';
import { catalogEntries, renderCatalogPage, renderCatalogRows, renderCatalogShape } from '../src/ui/views/catalog.js';
import { renderItemHelp } from '../src/ui/views/dialogs.js';

const gear=Object.values(CATALOG).filter(d=>d.model);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' != '+b);
const fitted=(type,x,y,affixes={})=>makeItemInstance(type,{id:type+'-'+x+'-'+y,x,y,source:{affixes}});
const loadout=(...items)=>computeStats({ship:{upgrades:{}},items});

test('quality bands include their right endpoint and never give a second damage multiplier',()=>{
  assert.equal(qualityFor(0),'white');
  for(const [rarity,low,high] of [['green',.25,.75],['blue',.80,1.50],['purple',1.55,2],['orange',2.05,2.5]]){
    assert.equal(qualityFor(low),rarity);
    assert.equal(qualityFor(high),rarity);
  }
  assert.equal(affixScore({a:.1,b:.2,c:.2}),.5);
  const gun=resolveItem({type:'magnetic',affixes:{power:.7,rate:.6,efficiency:.3,velocity:.5}});
  assert.equal(gun.affixScore,2.1);
  assert.equal(gun.rarity,'orange');
  close(gun.stats.kinetic,46*1.245);
  close(gun.weapon.interval,.9/1.15);
  close(gun.weapon.energyCost,2.7*.934);
  assert.equal(gun.price,Math.round(CATALOG.magnetic.price*5**2.1));
  const refit=resolveItem({...gun,enhancements:{power:5}});
  assert.equal(refit.rarity,'orange');assert.equal(refit.price,gun.price);
  close(refit.stats.kinetic,46*1.245*1.4);
  assert.equal(resolveItem({type:'beam',rarity:'red'}).rarity,'white');
});

test('all listed rolls change an actual value without mutating the base, their peers or the slot shape',()=>{
  const catalog=structuredClone(CATALOG);
  for(const base of gear){
    const keys=base.affixPool;
    assert.equal(new Set(keys).size,keys.length,base.model);
    for(const key of keys){
      const name=base.model+'/'+key;
      const d=resolveItem({type:base.model,affixes:{[key]:1}});
      const rule=affixRule(base,key);
      assert.ok(rule,name);
      assert.deepEqual(d.shape,base.shape,name);
      assert.equal(d.rarity,'blue',name);
      assert.ok(affixText(d).includes(rule.label),name);
      assert.ok(affixPoolText(d).includes(rule.label),name);
      assert.doesNotMatch(equipmentEffect(d),/undefined|NaN/,name);
      const pair=def=>[def.stats,def.weapon,def.weaponModifier];
      assert.notDeepEqual(pair(d),pair(base),name);
      for(const fields of pair(d))for(const value of Object.values(fields||{})){
        if(typeof value==='number')assert.ok(Number.isFinite(value)&&value>=0,name);
      }
      d.affixPool.pop();
      if(d.weapon)d.weapon.compatible.push('invalid');
      if(d.weaponModifier)d.weaponModifier.kind='invalid';
    }
  }
  assert.deepEqual(CATALOG,catalog);
});

test('invalid rolls fail closed, including red rewards and retired template IDs',()=>{
  for(const affixes of [{power:0},{power:1.01},{power:-1},{power:NaN},{guard:1},{fake:1},[],
    {rate:1,power:1,range:.51},{rate:.1,power:.1,range:.1,velocity:.1,efficiency:.1}]){
    assert.equal(resolveItem({type:'beam',affixes}),null);
  }
  assert.equal(resolveItem('beam_purple'),null);
  assert.equal(resolveItem({type:'beam_red',affixes:{power:.01}}),null);
  assert.equal(resolveItem({type:'ore_titanium',affixes:{power:1}}),null);
  const source={affixes:{power:.1}};
  const gun=makeItemInstance('beam',{id:'gun',source});
  gun.affixes.power=.5;
  assert.equal(source.affixes.power,.1);
  assert.equal(resolveItem(gun).rarity,'green');
});

test('no system with the same or smaller footprint matches every base strength of another',()=>{
  const systems=gear.filter(d=>!d.weapon&&!d.weaponModifier);
  assert.equal(systems.length,40);
  for(const model of systems)for(const other of systems){
    if(model===other||other.shape.length>model.shape.length)continue;
    assert.ok(Object.entries(model.stats).some(([key,n])=>!SYSTEM_POWER_COSTS.includes(key)&&n>(other.stats[key]||0)),
      other.model+' dominates '+model.model);
  }
  const mounts=gear.filter(d=>d.weaponModifier);
  for(const mount of mounts){
    const users=gear.filter(d=>d.weapon?.compatible.includes(mount.model));
    assert.ok(users.length>0&&users.length<39,mount.model);
    assert.equal(mount.weaponModifier.kind,mount.model);
  }
});

test('each guided projectile has its own durability roll independent of payload and salvo count',()=>{
  const models=gear.filter(d=>d.weapon?.attackType==='missile').map(d=>d.model);
  const profiles={
    missile_hunter:['light',8],swarm:['light',6],drone_missile:['medium',13],
    loiter:['medium',16],missile:['medium',22],cluster:['heavy',28],torpedo:['torpedo',66],
  };
  assert.deepEqual(models.sort(),Object.keys(profiles).sort());
  for(const [model,[kind,hp]] of Object.entries(profiles)){
    const base=loadout(fitted(model,0,0)).weapons[0];
    const rolled=loadout(fitted(model,0,0,{missileHp:1})).weapons[0];
    assert.equal(base.missileClass,kind);
    assert.equal(base.missileHp,hp);
    close(rolled.missileHp,hp*1.4);
    assert.deepEqual({...rolled,missileHp:hp},base);
  }
  assert.equal(resolveItem({type:'cannon',affixes:{missileHp:.5}}),null);
});

test('gun rolls and scanner bonuses apply only to the intended point defense',()=>{
  const gun=fitted('pointdefense',2,2,{capacity:1,interceptPower:1,reach:.5});
  const scan=fitted('scanner',2,1,{scanAA:1}),plate=fitted('armor_tile',1,2,{neighborAA:1});
  const other=fitted('pointdefense',6,4);
  const stats=loadout(gun,scan,other,plate);
  const [boosted,plain]=stats.pointDefenses;
  close(boosted.antiAir,4*1.4*(1+.23+.15));
  close(boosted.interceptPower,13*1.35);
  assert.equal(boosted.interceptRange,193);
  assert.equal(plain.antiAir,4);
  assert.equal(plain.interceptPower,13);
  assert.equal(plain.interceptRange,175);
  close(stats.interceptDps,4*1.4*(1+.23+.15)*13*1.35+4*13);
});

test('powered systems sum upkeep and keep gun-specific firing costs separate from recharge',()=>{
  const shield=fitted('shield',1,1,{capacity:1}),small=fitted('shield_micro',6,2);
  const core=fitted('reactor',0,2);
  const near=fitted('pointdefense_short',1,6),far=fitted('pointdefense_far',5,6,{capacity:.5});
  const scan=fitted('scanner',1,5);
  const drive=fitted('thruster',4,3),booster=fitted('booster',7,2);
  const stats=loadout(shield,small,core,near,far,scan,drive,booster);
  close(stats.shield,70*1.4*1.2+26);
  close(stats.shieldEnergyPerPoint,(70*1.4*1.2*.12+26*.14)/stats.shield);
  close(stats.shieldEnergyPerSecond,.14+.05);
  const nearRate=2.875,farRate=1.98;
  assert.deepEqual(stats.pointDefenses,[
    {id:near.id,type:near.type,antiAir:nearRate,interceptPower:22,interceptRange:110,interceptEnergyCost:.18},
    {id:far.id,type:far.type,antiAir:farRate,interceptPower:28,interceptRange:300,interceptEnergyCost:.48},
  ]);
  close(stats.antiAir,nearRate+farRate);
  close(stats.antiAirReduction,(nearRate*5+farRate)/stats.antiAir);
  close(stats.interceptEnergyCost,(nearRate*.18+farRate*.48)/stats.antiAir);
  close(stats.interceptDps,nearRate*22+farRate*28);
  assert.equal(stats.maxInterceptCost,.48);
  assert.equal(stats.interceptRange,300);
  close(stats.driveEnergyPerSecond,.36+.48);
  close(stats.totalEnergyPerSecond,.36+.48+.14+.05);
  const idle=loadout(scan,core,fitted('armor',7,1),fitted('ai_advanced',3,1),{...drive,mode:'off'},{...shield,mode:'off'},{...near,mode:'off'});
  assert.equal(idle.totalEnergyPerSecond,0);
  assert.equal(idle.antiAir,0);
  assert.deepEqual(idle.pointDefenses,[]);
  assert.equal(idle.interceptDps+idle.maxInterceptCost+idle.interceptRange,0);
  for(const field of SYSTEM_POWER_COSTS)assert.equal(idle[field],0);
  assert.equal(idle.scanner,1);
  assert.equal(idle.aiDamageBonus,.14);
});

test('upgrades do not increase running costs, and each saving roll lowers its own draw',()=>{
  const cases=[
    ['thruster','driveSaving','driveEnergyPerSecond'],
    ['booster','driveSaving','driveEnergyPerSecond'],
    ['shield','shieldSaving','shieldEnergyPerSecond'],
    ['shield','rechargeSaving','shieldEnergyPerPoint'],
    ['pointdefense','interceptSaving','interceptEnergyCost'],
  ];
  for(const [type,key,field] of cases){
    const base=CATALOG[type].stats[field];
    const old=resolveItem({type,upgradeLevel:3});
    close(old.stats[field],base);
    const roll=resolveItem({type,upgradeLevel:3,affixes:{[key]:1}});
    close(roll.stats[field],base*.7);
    assert.match(affixText(roll),/节能 \+30%/);
    assert.ok(equipmentEffect(roll).includes(String(roll.stats[field])));
  }
});

test('weight both defenses independently, ignore broken shield bonuses and pierce the combined total once',()=>{
  const target=loadout(fitted('armor_mirror',0,0),fitted('armor',1,0,{crossGuard:.5}),
    fitted('shield',1,2,{crossGuard:1}),fitted('shield_magnetic',4,2));
  const beam=(40*5+45)/85,kinetic=(40+45*4)/85;
  const shieldBeam=(70*5+46)/116,shieldKinetic=(70*2+46*4)/116;
  close(target.armorBeamReduction,beam);
  close(effectiveReduction(target,'kinetic'),kinetic+shieldKinetic);
  close(effectiveReduction(target,'beam'),beam+shieldBeam);
  const hit=resolveHit({...target,hull:100,shield:1},{attackType:'beam',damage:20,pierce:.3});
  close(hit.blocked,(beam+shieldBeam)*.7);close(hit.shield,0);
  close(hit.hull,81+hit.blocked);
  const broken={...target,...hit};
  close(effectiveReduction(broken,'beam'),beam);
  close(effectiveReduction(broken,'kinetic'),kinetic);
  close(resolveHit(broken,{type:'kinetic',damage:20,pierce:1}).blocked,kinetic*.45);
  close(resolveHit(broken,{type:'missile',damage:20}).blocked,0);
  close(effectiveReduction({...broken,shield:.001},'kinetic'),kinetic+shieldKinetic);
});

test('supply, prism and scan bonuses do not stack on themselves or overwrite unrelated rolls',()=>{
  const beam=loadout(fitted('beam',2,2),fitted('prism',1,2,{lens:.5,focus:1,focusSpeed:1}),
    fitted('battery',3,2),fitted('capacitor_field',2,4));
  const w=beam.weapons[0];
  close(w.damage,10*(1+.28+.2));close(w.width,8*.85);close(w.projectileSpeed,880*1.1);
  assert.equal(beam.synergies.length,2);
  const wave=loadout(fitted('wave_arc',2,2),fitted('prism',1,2));
  assert.equal(wave.synergies.length,0);
  const scan=loadout(fitted('scanner',2,2,{scanAA:1,scanSpeed:.5,scanDamage:.5}),
    fitted('missile',2,0),fitted('pointdefense',2,3));
  close(scan.weapons[0].damage,66);close(scan.weapons[0].projectileSpeed,430*1.125);
  close(scan.antiAir,4*1.23);
});

test('catalog lists attainable colors and equipment help separates actual rolls from limits',()=>{
  const ui={catalogRarity:'blue',catalogCategory:'all',catalogQuery:'交叉减伤'};
  const matches=catalogEntries(ui).map(([key])=>key);
  assert.ok(matches.includes('shield')&&matches.includes('armor'));
  assert.deepEqual(catalogEntries({...ui,catalogRarity:'red',catalogQuery:''}).map(([key])=>key),['beam_red']);
  const selected=renderCatalogRows({ui:{catalogRarity:'blue'},items:[['beam',CATALOG.beam]]});
  assert.match(selected,/蓝色 · 稀有/);
  assert.match(selected,/主属性[^]*光束伤害[^]*候选词条上限[^]*威力 \+35%/);
  assert.doesNotMatch(selected,/词条加成|\stitle=/);
  assert.doesNotMatch(selected,/689–2,124|catalog-price/);
  const green=renderCatalogRows({ui:{catalogRarity:'green'},items:[['beam',CATALOG.beam]]});
  assert.match(green,/绿色 · 精良/);
  assert.doesNotMatch(green,/284–635|catalog-price/);
  const detail=renderItemHelp(fitted('shield',0,0,{crossGuard:.4,capacity:.75}));
  assert.match(detail,/主属性[^]*护盾容量[^]*gear-gain">91[^]*词条加成[^]*护盾减实弹 \+0\.8[^]*候选词条上限[^]*护盾减实弹 \+2/);
  assert.doesNotMatch(detail,/基础 →|gear-prior|1\.15 \/ 1\.50/);
  assert.doesNotMatch(detail.split('词条加成')[0],/护盾减实弹/);
  assert.doesNotMatch(renderItemHelp({type:'refit_singularity',id:'material'}),/主属性|词条加成|候选词条上限/);
});

test('catalog shows four columns without prices while retaining rewards, grants and empty results',()=>{
  const ui={page:'catalog',catalogTab:'equipment',catalogRarity:'all',catalogCategory:'all',catalogQuery:''};
  for(const filter of [{catalogQuery:'快子光矛'},{catalogRarity:'blue',catalogQuery:'红激光炮'},{catalogCategory:'commodity'}]){
    const html=renderCatalogPage({ui:{...ui,...filter}});
    assert.equal(html.match(/<th scope="col">/g).length,4);
    assert.doesNotMatch(html,/基础价格|该品质标价|参考价|catalog-price/);
    assert.match(html,/class="catalog-art rarity-surface"[^]*class="catalog-shape"/);
    for(const [,row] of html.matchAll(/<tr style="[^"]*">([\s\S]*?)<\/tr>/g))assert.equal(row.match(/<td\b/g).length,4);
  }
  const reward=renderCatalogRows({ui:{...ui,testMode:true},items:[['beam_red',CATALOG.beam_red]]});
  assert.match(reward,/最终目标奖励[^]*data-action="catalog-grant"/);
  assert.match(renderCatalogRows({ui,items:[]}),/colspan="4" class="catalog-empty"/);
});

test('catalog shape diagrams keep irregular cells and holes without full inventory tracks',()=>{
  const html=renderCatalogShape([[0,0],[0,1],[1,1]]);
  assert.match(html,/aria-label="3 格占用形状[^"]*" style="--shape-w:2;--shape-h:2"/);
  assert.deepEqual([...html.matchAll(/grid-column:(\d+);grid-row:(\d+)/g)].map(m=>m.slice(1)),[['1','1'],['1','2'],['2','2']]);
  assert.doesNotMatch(html,/slot-grid|slot-footprint/);
});
