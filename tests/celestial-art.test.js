import test from 'node:test';
import assert from 'node:assert/strict';
import { CELESTIAL_TYPES,getCelestialBody,renderCelestialBody } from '../src/celestial-art.js';

test('stellar identity is deterministic, survives round trips and is independent of gameplay roles',()=>{
  const state={seed:814,sector:3},node={id:'n17',type:'station',visited:true},before=structuredClone({state,node});
  const body=getCelestialBody(state,node);
  assert.deepEqual(getCelestialBody(JSON.parse(JSON.stringify(state)),JSON.parse(JSON.stringify(node))),body);
  for(const type of ['combat','station','gate','anomaly','salvage'])assert.deepEqual(getCelestialBody(state,{...node,type,visited:false,finalBoss:true}),body);
  assert.deepEqual({state,node},before);
  assert.notDeepEqual(getCelestialBody({...state,seed:191},node),body);
});

test('stellar catalogue covers ordinary, compact and exotic objects with finite distinct portraits',()=>{
  const seen=new Map(),state={seed:114,sector:1};
  for(let i=0;i<2000;i++){
    const node={id:`n${i}`},body=getCelestialBody(state,node);if(!seen.has(body.type))seen.set(body.type,node);
    assert.ok(Number.isFinite(body.rotation)&&Number.isFinite(body.radius));
  }
  assert.equal(seen.size,CELESTIAL_TYPES.length);
  for(const type of CELESTIAL_TYPES){
    const html=renderCelestialBody(state,seen.get(type.id),{detail:true,instance:type.id});
    assert.match(html,new RegExp(`data-celestial-type="${type.id}"`));
    assert.match(html,new RegExp(`aria-label="${type.name}"`));
    assert.doesNotMatch(html,/NaN|undefined|<filter|<animate|<image|<script/);
    assert.ok(html.length<10000,'large maps retain bounded, static vector artwork');
  }
});

test('map and dossier use the same stellar type, with unique self-contained SVG paint references',()=>{
  const state={seed:55,sector:1},node={id:'n5',name:'<script>'};
  const portraits=[renderCelestialBody(state,node),renderCelestialBody(state,node,{detail:true}),renderCelestialBody(state,node,{detail:true,instance:'"/><script>'})];
  const allIds=[];
  for(const html of portraits){
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    const refs=[...html.matchAll(/url\(#([^)]*)\)/g)].map(m=>m[1]);
    assert.ok(refs.length>0);for(const ref of refs)assert.ok(ids.includes(ref));allIds.push(...ids);
    assert.match(html,new RegExp(`data-celestial-type="${getCelestialBody(state,node).type}"`));
    assert.doesNotMatch(html,/<script>/);
  }
  assert.equal(new Set(allIds).size,allIds.length);
  assert.match(portraits[0],/aria-hidden="true"/);assert.match(portraits[1],/role="img"/);
});
