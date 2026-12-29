import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIP_COLORS, SHIP_NAME_POOL, randomShipName, renderPlayerShip, drawPlayerShip, drawWingDrone } from '../src/player-art.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { moduleArt } from '../src/art.js';
import { renderNewGame } from '../src/main-menu.js';

test('ship previews escape names and distinguish paint and functional hull silhouettes',()=>{
  const base={hullType:'spinal',color:'teal',name:'<测试&"舰>'},before=structuredClone(base);
  const html=renderPlayerShip(base);
  assert.match(html,/&lt;测试&amp;&quot;舰&gt;/);assert.doesNotMatch(html,/<测试|NaN|undefined/);
  assert.match(html,/src="\.\/src\/assets\/fleet\/spinal-teal\.png"/);assert.deepEqual(base,before);
  const variants=Object.keys(HULL_TYPES).map(hullType=>renderPlayerShip({...base,hullType}));
  assert.equal(new Set(variants.map(html=>html.match(/src="([^"]+)"/)[1])).size,8);
  for(const color of Object.keys(SHIP_COLORS))assert.ok(renderPlayerShip({...base,color}).includes(`spinal-${color}.png`));
  assert.equal(renderPlayerShip(base),html,'repeated rendering is stable and cache data is not mutated');
});

test('Canvas hull drawing uses finite bounded cached geometry and low detail removes small markings',()=>{
  function paint(hullType,color,detail){
    const calls=[],ctx=new Proxy({}, {get:(_,key)=>(...args)=>{for(const value of args)if(typeof value==='number')assert.ok(Number.isFinite(value));calls.push([key,...args]);},set:(_,key,value)=>{calls.push([key,value]);return true;}});
    drawPlayerShip(ctx,{hullType,color},{detail,thrust:1});return calls;
  }
  for(const hullType of Object.keys(HULL_TYPES))for(const color of Object.keys(SHIP_COLORS)){
    const full=paint(hullType,color,true),low=paint(hullType,color,false);
    assert.ok(low.length<full.length);assert.ok(full.length<900);
    assert.deepEqual(full[0],['save']);assert.deepEqual(full.at(-1),['restore']);
    assert.ok(full.some(([key,value])=>key==='fillStyle'&&value===SHIP_COLORS[color].paint));
    for(const [key,x,y]of full)if(['moveTo','lineTo'].includes(key))assert.ok(Math.abs(x)<=37&&y>=-44&&y<=58);
    assert.deepEqual(paint(hullType,color,true),full);
  }
});

test('wing drones use the player paint, stay compact, and bank around the beam origin',()=>{
  function paint(color,options){
    const calls=[];
    const ctx=new Proxy({},{
      get:(_,key)=>(...args)=>{assert.ok(args.every(Number.isFinite));calls.push([key,...args]);},
      set:(_,key,value)=>{calls.push([key,value]);return true;},
    });
    drawWingDrone(ctx,{color},options);
    return calls;
  }
  for(const [color,palette] of Object.entries(SHIP_COLORS)){
    const options={detail:true,bank:-1,flash:.8};
    const full=paint(color,options),low=paint(color,{...options,detail:false});
    assert.deepEqual(full,paint(color,options));
    assert.ok(low.length<full.length);
    for(const calls of [full,low]){
      assert.equal(calls[0][0],'save');
      assert.equal(calls.at(-1)[0],'restore');
      assert.ok(calls.some(([key,value])=>key==='fillStyle'&&value===palette.paint));
      assert.deepEqual(calls.filter(([key])=>key==='translate'),[['translate',0,-11],['translate',0,11]]);
      assert.ok(calls.some(([key,x,y])=>key==='arc'&&x===0&&y===-11));
      for(const [key,x,y] of calls)if(['moveTo','lineTo'].includes(key))assert.ok(Math.abs(x)<=11&&y>=-11&&y<=14);
    }
  }
  const idle=paint('teal',{flash:0,thrust:0});
  assert.ok(!idle.some(([key,x,y])=>key==='arc'&&x===0&&y===-11));
  assert.ok(!idle.some(([key,,y])=>key==='lineTo'&&y>8));
});

test('every drone launcher tile shows its parked airframe on its own rack',()=>{
  const airframe='<image href="./src/assets/fleet/drone.png"';
  for(const type of ['drone','drone_pair','drone_sniper','drone_fighter','drone_bomber','drone_missile']){
    const tile=moduleArt(type);
    assert.equal(tile.split(airframe).length-1,['drone_pair','drone_missile'].includes(type)?2:1);
    assert.match(tile,/industrial-parts\.webp/);
    assert.ok(tile.indexOf(airframe)>tile.indexOf('industrial-parts.webp'));
    assert.doesNotMatch(tile,/undefined|NaN/);
  }
  assert.ok(moduleArt('drone_autonomy').includes(airframe));
});

test('random ship names are selected from a fixed pool without immediately repeating the current name',()=>{
  assert.equal(new Set(SHIP_NAME_POOL).size,SHIP_NAME_POOL.length);assert.ok(SHIP_NAME_POOL.length>=20);
  for(const previous of SHIP_NAME_POOL)for(const roll of [0,.25,.5,.99,1,NaN]){
    const name=randomShipName(()=>roll,previous);assert.ok(SHIP_NAME_POOL.includes(name));assert.notEqual(name,previous);
  }
});

test('new voyage renders ship choices with accurate cargo capacity and escaped input',()=>{
  const html=renderNewGame(undefined,{hullType:'guardian',color:'red',name:'<赤星>号'});
  assert.match(html,/主仓 28 格 · 舰队货仓 8×8/);
  assert.match(html,/data-hull-type="guardian" aria-pressed="true"/);
  assert.match(html,/data-color="red" aria-label="朱红涂装" aria-pressed="true"/);
  assert.match(html,/value="&lt;赤星&gt;号"/);assert.doesNotMatch(html,/<赤星>/);
  assert.equal((html.match(/data-action="new-ship-hull"/g)||[]).length,8);
  assert.doesNotMatch(html,/构型|data-configuration=/);
  assert.equal((html.match(/data-action="new-ship-color"/g)||[]).length,6);
  assert.match(html,/aria-label="随机舰名"/);
});
