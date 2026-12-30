import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { createOwnedItem } from '../src/item-instances.js';
import { resolveItem } from '../src/equipment.js';
import { computeStats } from '../src/ship-stats.js';
import { resolveHit } from '../src/combat-damage.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { previewLoadout } from '../src/loadout-preview.js';
import { equipmentEffect } from '../src/item-presentation.js';
import { renderItemDetail, renderLoadoutPreview, renderStatsPanel } from '../src/ui/views/hangar.js';
import { renderBattleModuleControls } from '../src/battle-bay.js';

function fixture(family, modifier) {
  const state=createGame(804);state.items=[];
  const gun=createOwnedItem(state,family,2,2);
  const width=1+Math.max(...resolveItem(gun).shape.map(([x])=>x));
  const addon=createOwnedItem(state,modifier,gun.x+width,gun.y);
  state.items.push(gun,addon);
  return {state,gun,addon};
}
const profile=(state,id)=>computeStats(state).weapons.find(weapon=>weapon.id===id);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' ≠ '+b);

test('new mount rolls reach the emitted projectile without changing wave growth or drone flight',()=>{
  for(const [type,mount,affixes,range,speed,pierce] of [
    ['wave_arc','beam_charge',{mountRange:1,mountPierce:1},1.15,1,.1],
    ['cannon','swing_mount',{mountRange:1,mountPierce:1},1.15,1,.1],
    ['cannon','servo_mount',{mountRange:1,mountPierce:1},1.15,1,.1],
    ['missile','missile_side',{mountRange:1,swingSpeed:1},1.15,1.18,0],
    ['drone','drone_autonomy',{swingSpeed:1,mountPierce:1},1,1.18,.1],
  ]){
    const {state,gun,addon}=fixture(type,mount);
    gun.mode='manual';
    addon.affixes=affixes;
    const base=resolveItem(gun).weapon;
    const stats={...computeStats(state),energy:100};
    const sim=createCombatSimulation({stats,encounter:{seed:7}});
    assert.ok(sim.manualFire(gun.id).ok,type);
    if(mount==='beam_charge')sim.step(18);
    const shot=sim.frame().bullets.find(b=>b.friendly);
    close(shot.range,base.range*range);
    close(Math.hypot(shot.vx,shot.vy),base.projectileSpeed*speed);
    close(shot.pierce||0,pierce);
    assert.equal(shot.rippleGrowthDistance,base.rippleGrowthDistance);
    assert.equal(stats.weapons[0].droneSpeed,base.droneSpeed);
    sim.destroy();
  }
});

test('adjacent mount rolls respect model compatibility, position and the combat piercing cap',()=>{
  const {state,gun,addon}=fixture('beam_uv','beam_charge');
  const left=createOwnedItem(state,'beam_charge',1,2);
  const swing=createOwnedItem(state,'swing_mount',1,4);
  state.items.push(left,swing);
  gun.affixes={pierce:1,velocity:.25};
  swing.affixes={mountPierce:1,mountRange:1};
  addon.affixes={mountPierce:1,mountRange:1};
  close(profile(state,gun.id).pierce,.4);
  close(profile(state,gun.id).range,840*1.15);
  left.mode='off';
  close(profile(state,gun.id).pierce,.5);
  close(profile(state,gun.id).range,840*1.15*1.15);
  gun.type='magnetic';
  close(profile(state,gun.id).pierce,.55);
  close(profile(state,gun.id).range,980*1.15);
});

test('only overlimit pierce bypasses the shared cap on a live magnetic shot',()=>{
  const {state,gun,addon}=fixture('magnetic','swing_mount');
  gun.mode='manual';
  for(const [item,key] of [[gun,'pierce'],[addon,'mountPierce']]){
    item.affixes={[key]:1.2};
    item.refit={baseRarity:'blue',baseScore:1,promoted:false,rollCount:0,overlimit:key};
  }
  const stats={...computeStats(state),energy:100};
  close(stats.weapons[0].pierce,.63);
  const sim=createCombatSimulation({stats,encounter:{seed:7}});
  assert.ok(sim.manualFire(gun.id).ok);
  const shot=sim.frame().bullets.find(b=>b.friendly);
  close(resolveHit({hull:100,armorReduction:10},shot).blocked,3.7);
  sim.destroy();
});

test('autonomy changes positioning and consumption without converting the payload',()=>{
  for(const type of ['drone','drone_pair','drone_missile','drone_bomber','drone_fighter','drone_sniper']){
    const {state,gun,addon}=fixture(type,'drone_autonomy');
    gun.enhancements={power:2,efficiency:1};
    addon.affixes={autonomousSaving:1,flight:.4,search:.5};
    const base=resolveItem(gun),w=profile(state,gun.id);
    assert.ok(w.autonomous);
    assert.equal(w.attackType,base.weapon.attackType);
    close(w.damage,base.stats[w.attackType]);
    assert.equal(w.droneSeekRadius,550);close(w.droneSpeed,352);
    close(w.interval,base.weapon.interval);
    close(w.energyCost,base.weapon.energyCost*1.36);
    assert.match(equipmentEffect(addon),/自主寻敌 550.*36%/);
  }
});

test('one controller supports both edge-adjacent bays, but neither diagonal nor off bays',()=>{
  const {state,gun,addon}=fixture('drone','drone_autonomy');
  state.items.push(createOwnedItem(state,'drone',4,2),createOwnedItem(state,'drone',4,4));
  const enabled=()=>computeStats(state).weapons.filter(w=>w.autonomous).map(w=>w.id);
  assert.deepEqual(enabled(),[gun.id,state.items[2].id]);
  gun.mode='off';assert.deepEqual(enabled(),[state.items[2].id]);
  addon.mode='off';assert.deepEqual(enabled(),[]);
});

test('long narrow and short wide waves preserve their range and contact rules through charging',()=>{
  for (const [type,range,width] of [['wave_lance',900,180],['wave_arc',600,270],['wave_fan',360,450]]){
    const {state,gun,addon}=fixture(type,'beam_charge');
    gun.affixes={range:1,width:1};addon.affixes={preheat:1,chargePower:.5};
    const w=profile(state,gun.id),base=resolveItem(gun);
    close(w.range,range*1.2);close(w.rippleMaxWidth,width*1.2);
    assert.equal(w.rippleGrowthDistance,range);
    assert.equal(w.rippleMaxTargets,undefined);
    close(w.damage,base.stats.beam*2.4*1.06);
    close(w.chargeTime,.21);
    close(w.interval,base.weapon.interval*3);
    close(w.energyCost,base.weapon.energyCost*2.7);
    assert.match(renderItemDetail({state,item:gun,ui:{rotation:0}}),/不限目标数/);
  }
});

test('swinging changes the aim, keeps pellet count and can trade mounting space for efficiency',()=>{
  const {state,gun,addon}=fixture('shotgun','swing_mount');
  addon.affixes={swingSaving:1,swingRate:1,swingSpeed:.5};
  const w=profile(state,gun.id);
  assert.equal(w.projectileCount,5);
  close(w.spreadAngle,32*Math.PI/180);close(w.swingAngle,24*Math.PI/180);
  close(w.energyCost,2.8*.92);close(w.interval,.7/1.1);
  close(w.projectileSpeed,720*1.09);
  const incompatible=fixture('wave_arc','swing_mount');
  assert.equal(profile(incompatible.state,incompatible.gun.id).swingAngle,undefined);
  assert.deepEqual(computeStats(incompatible.state).synergies,[]);
});

test('servo and swing share a slot, never stack their rolls and can be switched in the bay',()=>{
  const {state,gun,addon}=fixture('shotgun','servo_mount');
  const base=resolveItem(gun),servo=profile(state,gun.id);
  close(servo.servoAngle,Math.PI/6);
  close(servo.interval,base.weapon.interval);
  close(servo.energyCost,base.weapon.energyCost);
  close(servo.damage,base.stats.kinetic);
  assert.equal(resolveItem(addon).shape.length,2);
  for(const view of [renderBattleModuleControls(state,gun.id),renderItemDetail({state,item:gun,ui:{rotation:0}})]){
    assert.match(view,/自动瞄准.*±30°/);
  }
  addon.affixes={swingSaving:1,swingRate:1,swingSpeed:.5};
  const left=createOwnedItem(state,'swing_mount',1,2);
  state.items.push(left);
  for(const items of [state.items,[...state.items].reverse()]){
    const selected=profile({...state,items},gun.id);
    assert.deepEqual(selected.modifierFamilies,['swing_mount']);
    assert.equal(selected.servoAngle,undefined);
    close(selected.energyCost,base.weapon.energyCost);
  }
  left.mode='off';
  const active=profile(state,gun.id);
  assert.deepEqual(active.modifierFamilies,['servo_mount']);
  assert.equal(active.swingAngle,undefined);
  close(active.energyCost,2.8*.92);
  close(active.interval,.7/1.1);
  close(active.projectileSpeed,720*1.09);
  for(const type of ['wave_arc','missile','drone','dual_heavy']){
    const other=fixture(type,'servo_mount');
    assert.equal(profile(other.state,other.gun.id).servoAngle,undefined);
  }
});

test('side launch preserves each rack’s round and does not add free missiles',()=>{
  for(const type of ['missile','cluster','swarm','missile_hunter','loiter','torpedo']){
    const {state,gun,addon}=fixture(type,'missile_side');
    addon.affixes={sideSaving:1,sideTurn:1,bank:.5};
    const w=profile(state,gun.id),base=resolveItem(gun).weapon;
    assert.equal(w.projectileCount,base.projectileCount);
    assert.equal(w.clusterCount,base.clusterCount);
    assert.equal(w.interval,base.interval);
    if(type==='torpedo'){
      assert.equal(w.launchMode,undefined);assert.equal(w.energyCost,base.energyCost);
    }else{
      assert.equal(w.launchMode,'side');close(w.energyCost,base.energyCost*1.04);
      close(w.turnRate,base.turnRate*1.2);close(w.sideDistance,76.5);
    }
  }
});

test('mounted details, battle controls and removal previews show the effective volley',()=>{
  const {state,gun,addon}=fixture('swarm','missile_side');
  for(const view of [renderBattleModuleControls(state,gun.id),renderItemDetail({state,item:gun,ui:{rotation:0}})]){
    assert.match(view,/侧向制导/);assert.match(view,/整轮伤害.*80/);assert.match(view,/6\.16/);
    assert.doesNotMatch(view,/NaN|undefined/);
  }
  assert.match(renderStatsPanel({state,stats:computeStats(state)}),/16 × 5 枚/);
  const result=previewLoadout(state,addon.id,{remove:true});
  assert.ok(result.ok);
  assert.match(renderLoadoutPreview(result,'拆下导轨'),/侧向制导.*6\.16 → 5\.6/);
  assert.equal(result.after.weapons[0].launchMode,undefined);
});

test('two adjacent mounts of one kind use position, never price, color or iteration order',()=>{
  const {state,gun,addon}=fixture('beam','beam_charge');
  const left=createOwnedItem(state,'beam_charge',1,2);
  state.items.push(left);addon.affixes={chargePower:1,chargeSaving:1};
  close(profile(state,gun.id).damage,24);
  state.items.reverse();
  close(profile(state,gun.id).damage,24);
  left.mode='off';
  close(profile(state,gun.id).damage,26.88);
  assert.equal(computeStats(state).synergies[0].sourceId,addon.id);
});

test('linked discounts require two participating weapons and an automatic receiver',()=>{
  const {state,gun,addon}=fixture('beam','linked_fire');
  addon.affixes={linkCost:1,linkSaving:.5,sync:1};
  assert.equal(profile(state,gun.id).linkId,undefined);
  close(profile(state,gun.id).energyCost,.55);
  const other=createOwnedItem(state,'cannon',5,3);
  state.items.push(other);
  gun.mode='manual';
  const w=profile(state,gun.id);
  assert.equal(w.linkId,addon.id);close(w.linkBoost,.2);
  close(w.energyCost,.55*.94);close(profile(state,other.id).linkSaving,.05);
  other.mode='manual';
  assert.equal(profile(state,gun.id).linkId,undefined);
  assert.deepEqual(computeStats(state).synergies,[]);
});

test('only a live fire-control group receives the link damage and projectile speed rolls',()=>{
  const {state,gun,addon}=fixture('beam','linked_fire');
  addon.affixes={linkDamage:1,swingSpeed:1};
  const other=createOwnedItem(state,'cannon',5,3);
  state.items.push(other);
  gun.mode='manual';
  for(const mode of ['manual','auto','off']){
    other.mode=mode;
    for(const item of [gun,other]){
      const w=profile(state,item.id),base=resolveItem(item);
      close(w.damage,base.stats[w.attackType]*(mode==='auto'?1.06:1));
      close(w.projectileSpeed,base.weapon.projectileSpeed*(mode==='auto'?1.18:1));
    }
  }
});
