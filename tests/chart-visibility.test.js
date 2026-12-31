import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, configureTroops, createInstance, getIntelSource, isLiveLocation, validateState, investigate, moveTo, setDocked} from '../src/domain.js';
import {advanceWorldTime} from '../src/campaign-operations.js';
import {chartDistances} from '../src/routes.js';
import {getCelestialBody} from '../src/celestial-data.js';
import {localPreferenceKey} from '../src/ui/map-display.js';
import {createMapPreferences} from '../src/map-view.js';
import {planMapLabels} from '../src/map-labels.js';
import {renderStarMap,renderMapLegend} from '../src/ui/views/star-chart.js';

function button(state,node) {
  const html=renderStarMap(state,node.id,{difficulty:true});
  const start=html.indexOf('data-node="'+node.id+'"');
  assert.ok(start!==-1);
  return html.slice(html.lastIndexOf('<button',start),html.indexOf('</button>',start));
}

test('changing the destination keeps every system name anchored on the same side in both modes',()=>{
  for (const ruleset of ['open','invasion']) {
    const state=createGame(42,{ruleset,sectorSize:50});
    const layout=id=>[...renderStarMap(state,id,{names:'all'}).matchAll(/data-node="([^"]+)"[^>]*data-label="([^"]+)"/g)]
      .map(([,node,side])=>[node,side]);
    const initial=layout(state.map.currentId);
    assert.equal(initial.length,state.map.nodes.length);
    assert.match(renderStarMap(state),/data-map-names="all"/);
    for(const id of ['n1','n12','n31']) assert.deepEqual(layout(id),initial);
  }
});

test('all systems keep their real stellar body and chart name even where no survey data is available',()=>{
  const s=createGame(62,{ruleset:'open'});
  const html=renderStarMap(s);
  assert.match(html,/data-map-names="all"/);
  assert.doesNotMatch(html,/uncharted-pip|>\?<\/span>/);
  assert.equal(html.match(/class="starmap-body"/g).length,s.map.nodes.length);
  assert.equal(html.match(/data-explored="true"/g).length,1);
  assert.equal(html.match(/data-explored="false"/g).length,s.map.nodes.length-1);
  const star=s.map.nodes.find(n=>getIntelSource(s,n)==='unknown' && !['station','gate'].includes(n.type));
  const unknown=button(s,star);
  assert.ok(unknown.includes('<strong>'+star.name+'</strong>'));
  assert.ok(unknown.includes('data-celestial-type="'+getCelestialBody(s,star).id+'"'));
  assert.doesNotMatch(unknown,/data-chart-signal|starmap-level|data-occupation|data-hostile|data-faction|--node-difficulty|signal-rift/);
  assert.match(button(s,s.map.nodes[0]),/data-explored="true"/);
});

test('every port and gate broadcasts its position without surveying the host system',()=>{
  const s=createGame(68,{ruleset:'open'});
  const before=structuredClone(s);
  const ports=s.map.nodes.filter(n=>n.type==='station');
  const gates=s.map.nodes.filter(n=>n.type==='gate');
  const html=renderStarMap(s);
  assert.equal(html.match(/signal-port/g).length,ports.length);
  assert.equal(html.match(/signal-gate/g).length,gates.length);
  assert.deepEqual(s,before);
  const symbols=new Set();
  for(const port of ports.filter(n=>!n.visited)) {
    const chart=button(s,port);
    assert.match(chart,/data-explored="false"[^]*星港，未探明星系/);
    assert.doesNotMatch(chart,/特产|供货等级|能源工程站|矿业|工业|科研站|控制/);
    symbols.add(chart.match(/<span data-chart-signal="landmark"[^]*?<\/span>/)[0]);
  }
  assert.equal(symbols.size,1,'every undiscovered industry uses the same generic port icon');
  for(const gate of gates) {
    const chart=button(s,gate);
    assert.match(chart,/data-explored="false"[^]*星门[^]*signal-gate/);
    assert.ok(chart.includes('通往第 '+gate.targetSector+' 星区'));
    assert.doesNotMatch(chart,/星门已关闭|控制方|跃迁出口|可安全通行/);
  }
});

test('a visit records the temporary entrance until it closes without revealing distant troops',()=>{
  const s=createGame(318,{ruleset:'open'});
  const distance=chartDistances(s.map,s.map.currentId);
  const port=s.map.nodes.find(n=>n.type==='station' && distance.get(n.id)>1);
  const here=s.map.currentId;
  const adjacent=s.map.edges.find(e=>e.includes(port.id)).find(id=>id!==port.id);
  assert.ok(configureTroops(port,[{id:'pirate',factionId:'pirates',name:'隐秘小队'}],s));
  assert.ok(createInstance(s,{entry:{mapId:s.map.mapId,nodeId:port.id},duration:2}).ok);
  assert.match(button(s,port),/星港，未探明星系[^]*signal-port/);
  assert.doesNotMatch(button(s,port),/data-hostile|signal-rift/);
  s.map.currentId=adjacent;
  assert.equal(isLiveLocation(s,port),true);
  const firstScan=button(s,port);
  assert.match(firstScan,/data-explored="false"[^]*data-hostile="true"[^]*signal-enemy/);
  assert.match(firstScan,/signal-port/);
  assert.doesNotMatch(firstScan,/signal-rift|控制|特产/);
  port.visited=true;
  assert.match(button(s,port),/data-explored="true"[^]*data-hostile="true"[^]*signal-rift[^]*signal-port/);
  s.map.currentId=here;
  const loaded=JSON.parse(JSON.stringify(s));
  assert.equal(validateState(loaded),true);
  const oldPort=loaded.map.nodes.find(n=>n.id===port.id);
  assert.equal(isLiveLocation(loaded,oldPort),false);
  const distant=button(loaded,oldPort);
  assert.match(distant,/data-intel="visited"[^]*data-explored="true"[^]*敌情未知[^]*signal-port/);
  assert.match(distant,/data-chart-signal="rift"[^]*signal-rift/);
  assert.doesNotMatch(distant,/data-hostile|data-occupation|data-faction|starmap-level|敌舰|控制/);
  oldPort.controllerId='ai';
  oldPort.troops=[];
  // SVG gradient references receive a unique sequence on every render.
  const stable=markup=>markup.replace(/celestial-(\d+)-\d+/g,'celestial-$1');
  assert.equal(stable(button(loaded,oldPort)),stable(distant));
  advanceWorldTime(loaded,2);
  assert.doesNotMatch(button(loaded,oldPort),/临时航路|signal-rift/);
  assert.match(button(loaded,oldPort),/signal-port/);
});

test('both rulesets draw charted data and local scan boundaries independently without recording visits',()=>{
  for(const ruleset of ['invasion','open'])for(const fullExploration of [true,false])for(const fogOfWar of [true,false]){
    const s=createGame(318,{ruleset,fullExploration,fogOfWar,sectorSize:50});
    const distance=chartDistances(s.map,s.map.currentId);
    const n=s.map.nodes.find(n=>distance.get(n.id)>1&&n.investigationMode==='repeat');
    assert.ok(configureTroops(n,[{id:'pirate',factionId:'pirates',name:'隐秘小队'}],s));
    assert.ok(createInstance(s,{entry:{mapId:s.map.mapId,nodeId:n.id}}).ok);
    const before=structuredClone(s);
    const html=renderStarMap(s), star=button(s,n);
    assert.equal(html.includes('class="scan-range"'),fogOfWar);
    assert.equal(html.match(/data-explored="true"/g).length,fullExploration?s.map.nodes.length:1);
    assert.equal(star.includes('signal-resource'),fullExploration);
    assert.equal(star.includes('signal-rift'),fullExploration);
    assert.equal(star.includes('signal-enemy'),!fogOfWar);
    assert.equal(s.map.nodes.filter(node=>node.visited).length,1);
    assert.deepEqual(s,before);
  }
});

test('a one-off signal stays visible without exposing the system or its fleet after losing sight',()=>{
  const s=createGame(9,{ruleset:'open',chartShape:'square'});
  const distances=chartDistances(s.map,s.map.currentId);
  const n=s.map.nodes.find(n=>distances.get(n.id)===1 && n.investigationMode==='once');
  configureTroops(n,[{id:'friendly',name:'来访商队',factionId:'guild'}],s);
  const scanned=button(s,n);
  assert.match(scanned,/data-chart-signal="passing"[^]*data-investigation="signal"/);
  assert.match(scanned,/调查信号/);
  assert.doesNotMatch(scanned,/异常信号|可再次调查|cooldown|ready|data-chart-signal="landmark"|--node-difficulty/);
  const far=structuredClone(s);
  far.map.currentId=far.map.nodes.find(x=>distances.get(x.id)>2).id;
  const distant=button(far,far.map.nodes.find(x=>x.id===n.id));
  assert.match(distant,/data-explored="false"[^]*调查信号[^]*data-investigation="signal"/);
  assert.doesNotMatch(distant,/来访商队|data-faction|data-hostile|异常信号|可采集/);
  setDocked(s,false);
  assert.ok(moveTo(s,n.id).ok);
  assert.match(button(s,n),/异常信号[^]*可调查[^]*data-investigation="ready"/);
  assert.ok(investigate(s).ok);
  assert.doesNotMatch(button(s,n),/data-investigation|调查信号|待调查|可采集/);
  advanceWorldTime(s,9);
  assert.doesNotMatch(button(s,n),/data-investigation|调查信号|待调查|可采集/);
  assert.equal(validateState(s),true);
});

test('a renewable resource requires a visit, then reappears outside scanner range exactly on recovery',()=>{
  const s=createGame(1,{ruleset:'open',chartShape:'square'});
  const distances=chartDistances(s.map,s.map.currentId);
  const n=s.map.nodes.find(n=>distances.get(n.id)===1 && n.investigationMode==='repeat');
  assert.doesNotMatch(button(s,n),/data-investigation|调查信号|可采集|signal-resource/);
  setDocked(s,false);
  assert.ok(moveTo(s,n.id).ok);
  const ready=button(s,n);
  assert.match(ready,/可采集[^]*data-chart-signal="resource"[^]*signal-resource/);
  assert.doesNotMatch(ready,/data-investigation|signal-survey/);
  assert.ok(investigate(s).ok);
  assert.doesNotMatch(button(s,n),/data-investigation|可采集|signal-resource/);
  s.map.currentId=s.map.nodes.find(x=>distances.get(x.id)>2).id;
  assert.equal(isLiveLocation(s,n),false);
  advanceWorldTime(s,2);
  assert.doesNotMatch(button(s,n),/可采集|signal-resource|signal-survey/);
  advanceWorldTime(s,1);
  const before=structuredClone(s);
  assert.match(button(s,n),/预计可采集[^]*signal-resource/);
  assert.doesNotMatch(button(s,n),/data-hostile|data-occupation|data-faction|data-investigation/);
  assert.match(renderStarMap(s,n.id,{resources:false}),/data-map-resources="false"[^]*signal-resource/);
  assert.deepEqual(s,before);
});

test('both legends show just the five independently switchable place and activity markers',()=>{
  const keys=['ports','gates','surveys','resources','rifts'];
  for(const ruleset of ['invasion','open']) {
    const state=createGame(123,{ruleset});
    const normal=renderMapLegend();
    assert.deepEqual([...normal.matchAll(/data-map-action="(\w+)" aria-pressed="true"/g)].map(m=>m[1]),keys);
    assert.doesNotMatch(normal,/舰队|不拦截|航道|探索|白名|灰名|预警|失守|沦陷/);
    for(const key of keys){
      const options={[key]:false}, html=renderStarMap(state,state.map.currentId,options);
      const legend=renderMapLegend(options);
      for(const other of keys){
        assert.ok(html.includes(`data-map-${other}="${other!==key}"`));
        assert.ok(legend.includes(`data-map-action="${other}" aria-pressed="${other!==key}"`));
      }
    }
  }
  const temporary=renderMapLegend({instance:true});
  assert.match(temporary,/data-map-action="surveys"/);
  assert.doesNotMatch(temporary,/星港|星门|资源|可采集|临时航路/);
});

test('label preferences follow the chart type across game modes and browser restarts',()=>{
  const storage=new Map();
  const store={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
  const prefs=createMapPreferences(store);
  const openKey=localPreferenceKey(createGame(12,{ruleset:'open'}));
  const invasionKey=localPreferenceKey(createGame(13));
  assert.equal(prefs.get(openKey).names,'all');
  assert.equal(prefs.get('local').names,'all');
  assert.equal(prefs.get('sectors').names,'focus');
  prefs.update(openKey,{names:'none',zoom:.75});
  const restored=createMapPreferences(store);
  assert.equal(restored.get(invasionKey).names,'none');
  assert.equal(restored.get(invasionKey).zoom,.75);
  assert.equal(restored.get('instance').names,'all');
  assert.equal(restored.get('sectors').names,'focus');
  const star={id:'one',x:30,y:60,exploration:true};
  const crowded={...star,id:'two',priority:30};
  const plan=planMapLabels([star,crowded],{zoom:.42,names:'all'});
  assert.deepEqual(plan.nodes.map(n=>n.label),[false,true]);
  assert.equal(planMapLabels([star],{zoom:.42,names:'none'}).nodes[0].label,false);
});

test('an explored star name makes room for a nearby scan signal on a crowded chart',()=>{
  const labelBox={x:35,y:40,width:36,height:18};
  const stars=[
    {id:'visited',x:53,y:25,exploration:true,labelBox,priority:30,signalBoxes:[]},
    {id:'survey',x:26,y:33,exploration:true,signalBoxes:[{x:39,y:42,width:14,height:14}]},
  ];
  const {nodes}=planMapLabels(stars,{zoom:.72,names:'all'});
  assert.equal(nodes[0].label,false);
  assert.deepEqual(nodes[1].signals,[true]);
  assert.equal(planMapLabels(stars,{zoom:.72,names:'all',markers:false}).nodes[0].label,true);
});
