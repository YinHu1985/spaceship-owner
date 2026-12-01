import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIP_COLORS, SHIP_NAME_POOL, randomShipName, renderPlayerShip, drawPlayerShip } from '../src/player-art.js';
import { renderNewGame } from '../src/main-menu.js';

test('ship previews escape names and distinguish paint and functional hull silhouettes',()=>{
  const base={configuration:'balanced',color:'teal',name:'<测试&"舰>'},before=structuredClone(base);
  const html=renderPlayerShip(base);
  assert.match(html,/&lt;测试&amp;&quot;舰&gt;/);assert.doesNotMatch(html,/<测试|NaN|undefined/);
  assert.match(html,new RegExp(SHIP_COLORS.teal.paint));assert.deepEqual(base,before);
  const variants=['balanced','freight','combat'].map(configuration=>renderPlayerShip({...base,configuration}));
  assert.equal(new Set(variants.map(svg=>svg.slice(svg.indexOf('<ellipse')))).size,3);
  for(const color of Object.keys(SHIP_COLORS))assert.match(renderPlayerShip({...base,color}),new RegExp(SHIP_COLORS[color].paint));
  assert.equal(renderPlayerShip(base),html,'repeated rendering is stable and cache data is not mutated');
});

test('Canvas hull drawing uses finite bounded cached geometry and low detail removes small markings',()=>{
  function paint(configuration,color,detail){
    const calls=[],ctx=new Proxy({}, {get:(_,key)=>(...args)=>{for(const value of args)if(typeof value==='number')assert.ok(Number.isFinite(value));calls.push([key,...args]);},set:(_,key,value)=>{calls.push([key,value]);return true;}});
    drawPlayerShip(ctx,{configuration,color},{detail,thrust:1});return calls;
  }
  for(const configuration of ['balanced','freight','combat'])for(const color of Object.keys(SHIP_COLORS)){
    const full=paint(configuration,color,true),low=paint(configuration,color,false);
    assert.ok(low.length<full.length);assert.ok(full.length<900);
    assert.deepEqual(full[0],['save']);assert.deepEqual(full.at(-1),['restore']);
    assert.ok(full.some(([key,value])=>key==='fillStyle'&&value===SHIP_COLORS[color].paint));
    for(const [key,x,y]of full)if(['moveTo','lineTo'].includes(key))assert.ok(Math.abs(x)<=37&&y>=-44&&y<=58);
    assert.deepEqual(paint(configuration,color,true),full);
  }
});

test('random ship names are selected from a fixed pool without immediately repeating the current name',()=>{
  assert.equal(new Set(SHIP_NAME_POOL).size,SHIP_NAME_POOL.length);assert.ok(SHIP_NAME_POOL.length>=20);
  for(const previous of SHIP_NAME_POOL)for(const roll of [0,.25,.5,.99,1,NaN]){
    const name=randomShipName(()=>roll,previous);assert.ok(SHIP_NAME_POOL.includes(name));assert.notEqual(name,previous);
  }
});

test('new voyage renders ship choices with accurate cargo capacity and escaped input',()=>{
  const html=renderNewGame(undefined,{configuration:'freight',color:'red',name:'<赤星>号'});
  assert.match(html,/主仓 36 格 · 货仓 64 格/);
  assert.match(html,/data-configuration="freight" aria-pressed="true"/);
  assert.match(html,/data-color="red" aria-label="朱红涂装" aria-pressed="true"/);
  assert.match(html,/value="&lt;赤星&gt;号"/);assert.doesNotMatch(html,/<赤星>/);
  assert.equal((html.match(/data-action="new-ship-configuration"/g)||[]).length,3);
  assert.equal((html.match(/data-action="new-ship-color"/g)||[]).length,6);
  assert.match(html,/aria-label="随机舰名"/);
});
