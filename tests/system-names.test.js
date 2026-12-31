import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,validateState} from '../src/domain.js';
import {generateWorld} from '../src/world.js';
import {constellationNames} from '../src/system-names.js';

const designation=/^[\p{Script=Han}]{2,3}座[A-Z]{1,2}$/u;

test('all 88 constellations form unique designations across the largest campaign',()=>{
  const config={ruleset:'open',sectorSize:200,sectorCount:30};
  const names=new Set(),constellations=new Set();
  for(let sector=30;sector>=1;sector--) {
    const nameAt=constellationNames(983,sector,config);
    for(let i=0;i<config.sectorSize;i++) {
      const name=nameAt(i);
      assert.match(name,designation);
      assert.ok(!names.has(name),name);
      names.add(name);
      constellations.add(name.split('座')[0]);
    }
  }
  assert.equal(names.size,6000);
  assert.equal(constellations.size,88);
  assert.ok(names.has('半人马座A'));
  assert.ok(names.has('天鹅座B'));
});

test('all chart sizes and rulesets name systems from the same catalogue, including gates',()=>{
  for(const ruleset of ['invasion','open'])for(const layout of [
    {sectorSize:15},{sectorSize:30},{sectorSize:50},{sectorSize:80},{mode:'single',sectorSize:120}
  ]) {
    const config={ruleset,sectorCount:layout.mode==='single'?1:10,...layout};
    const single=config.mode==='single', seen=new Set();
    for(const sector of single?[1]:[10,3,2,1]) {
      const chart=generateWorld(631,sector,config);
      const again=generateWorld(631,sector,config);
      for(const node of chart.nodes) {
        if(node.finalBoss) {assert.equal(node.name,'静默中枢');continue;}
        if(node.id==='n0'&&sector===1) {assert.equal(node.name,'星环中继站');continue;}
        assert.match(node.name,designation);
        assert.equal(node.name,again.nodes.find(n=>n.id===node.id).name);
        assert.ok(!seen.has(node.name),node.name);
        seen.add(node.name);
      }
    }
  }
});

test('loading old numbered sites and ports only replaces generated names, once, by stable node ID',()=>{
  const state=createGame(215,{mode:'single',sectorSize:120});
  const nodes=state.map.nodes;
  const port=nodes.find(n=>n.type==='station'&&n.id!=='n0');
  const fields=nodes.filter(n=>n.type!=='station'&&!n.finalBoss);
  const oldNames=['旧日泊位','碎光巡逻域','低语回廊','烛光铸造港','尘封矿带','赤潮前哨','遗落锚地','裂隙航道','星尘回声','浮冰科研站','漂流者墓场','远岸暗礁','暮色航标'];
  const historic='抵达遗落锚地 19。';
  state.log.push({day:1,message:historic});
  fields[0].name='家园 08';
  nodes.reverse();
  const expected=structuredClone(state);
  port.name='补给港 01';
  for (const node of fields.slice(1)) {
    const i=Number(node.id.slice(1));
    node.name=oldNames[i%13]+' '+String(i).padStart(2,'0');
  }
  const saved=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(saved));
  assert.deepEqual(saved,expected);
  assert.ok(validateState(saved));
  assert.deepEqual(saved,expected);
});

test('compact chart upgrades preserve custom names',()=>{
  const state=createGame(382);
  const original=state.map.nodes[4].name;
  state.map.nodes[4].name='烛光铸造港';
  state.map.nodes[7].name='个人锚地';
  assert.ok(validateState(state));
  assert.equal(state.map.nodes[4].name,original);
  assert.equal(state.map.nodes[7].name,'个人锚地');
});

test('changing the ruleset alone does not rename a system',()=>{
  for(const sectorSize of [15,30,50,80]) {
    const config={sectorCount:4,sectorSize};
    for(const sector of [1,2,3,4]) {
      const open=generateWorld(382,sector,{...config,ruleset:'open'});
      const invasion=generateWorld(382,sector,config);
      for(const node of invasion.nodes)if(!node.finalBoss) {
        assert.equal(open.nodes.find(n=>n.id===node.id).name,node.name);
      }
    }
  }
});
