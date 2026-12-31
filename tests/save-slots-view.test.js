import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSaveSlots, renderSlotConfirm } from '../src/ui/views/save-slots.js';

const state = {
  ship:{name:'晨星',color:'blue',hullType:'spinal'},day:23,sector:3,
  map:{currentId:'n1',nodes:[{id:'n0',name:'旧港'},{id:'n1',name:'天琴座 B'}]},
};
const auto = {id:'auto-1',kind:'auto',ruleset:'open',status:'loaded',state,name:'',savedAt:Date.UTC(2026,1,7,13,2)};
const manual = {...auto,id:'manual-1',kind:'manual',name:'穿过星门前',ruleset:'invasion',savedAt:auto.savedAt-1000};
const legacy = {...manual,id:'legacy',kind:'legacy',name:'',savedAt:0};
const invalid = {...manual,id:'manual-2',status:'invalid',name:'旧版本',ruleset:null,savedAt:0,state:null};
const slots = [auto,manual,legacy,invalid];

test('load slots identify the voyage, actual ship and position while preserving the supplied order',()=>{
  const before=structuredClone(slots);
  const html=renderSaveSlots({slots,activeId:manual.id,mode:'load'});
  assert.deepEqual(slots,before);
  const rows=html.match(/<li [^]*?<\/li>/g);
  assert.equal(rows.length,4);
  assert.match(rows[0],/开放世界[^]*自动存档[^]*<time datetime="2026-02-07T13:02:00.000Z"/);
  assert.match(rows[0],/spinal-blue\.png/);
  assert.match(rows[0],/晨星号[^]*第 23 周 · 第 3 星区 · 天琴座 B/);
  assert.doesNotMatch(html,/旧港/);
  assert.match(rows[1],/aria-current="true"[^]*逃亡模式[^]*手动存档[^]*当前[^]*穿过星门前[^]*晨星号/);
  assert.equal((html.match(/aria-current/g)||[]).length,1);
  assert.match(rows[2],/旧存档[^]*时间未知/);
  assert.doesNotMatch(rows[2],/<time|1970/);
  assert.match(rows[3],/旧版本[^]*不兼容/);
  assert.doesNotMatch(rows[3],/开放世界|逃亡模式|晨星号/);
  for (const [i,slot] of slots.entries()) {
    const load=rows[i].match(/<button [^>]+data-action="load-slot"[^>]*>/)[0];
    assert.ok(load.includes(`data-slot="${slot.id}"`));
    assert.equal(load.includes('disabled'),slot===invalid);
    assert.ok(rows[i].includes(`data-action="delete-slot" data-slot="${slot.id}">`));
  }
  assert.match(html,/data-action="import"[^]*id="save-import" type="file" accept="application\/json,.json" hidden/);
  assert.doesNotMatch(html,/create-slot|overwrite-slot|id="save-name"/);
});

test('manual saves allow an optional new name and only compatible manual slots can be overwritten',()=>{
  const html=renderSaveSlots({slots,mode:'save'});
  const name=html.match(/<input id="save-name"[^>]*>/)[0];
  assert.match(name,/maxlength="28"/);
  assert.doesNotMatch(name,/required|disabled|value="[^"]+"/);
  assert.match(html,/data-action="create-slot"/);
  assert.doesNotMatch(html,/data-action="(?:load-slot|import)"|id="save-import"/);
  assert.deepEqual(html.match(/data-action="overwrite-slot" data-slot="[^"]+"/g),['data-action="overwrite-slot" data-slot="manual-1"']);
  assert.equal(html.match(/data-action="delete-slot"/g).length,4);
});

test('empty and unavailable libraries are distinct, and import remains accessible',()=>{
  for (const mode of ['load','save']) {
    const empty=renderSaveSlots({slots:[],mode});
    assert.match(empty,/暂无本地存档/);
    assert.doesNotMatch(empty,/disabled|delete-slot/);
    const blocked=renderSaveSlots({slots:[],mode,unavailable:true});
    assert.match(blocked,/本地存储不可用/);
    assert.doesNotMatch(blocked,/暂无本地存档/);
    if (mode==='save') assert.match(blocked,/data-action="create-slot"[^>]*disabled/);
    else assert.match(blocked,/data-action="import"[^>]*>/);
  }
});

test('confirmations identify the exact target and carry no direct slot action',()=>{
  for (const [action,slot,mode,label] of [['delete',invalid,'load','删除'],['overwrite',manual,'save','覆盖']]) {
    const html=renderSlotConfirm({slot,action,mode});
    assert.ok(html.includes(slot.name));
    assert.ok(html.includes('确认'+label));
    assert.match(html,/无法恢复/);
    assert.match(html,/data-action="cancel-slot"/);
    assert.match(html,/data-action="confirm-slot"\s*>/);
    assert.doesNotMatch(html,/data-slot=|disabled/);
  }
  for (const slot of [auto,legacy,invalid]) {
    assert.match(renderSlotConfirm({slot,action:'overwrite',mode:'save'}),/data-action="confirm-slot"[^>]*disabled/);
  }
});

test('slot names, IDs and temporary system names are escaped in the list and confirmation',()=>{
  const slot={...manual,id:'a" data-action="fake',name:'<b>名字</b>',savedAt:Infinity,
    state:{...state,ship:{...state.ship,name:'<舰&船>'},
      map:{instanceId:'rift',name:'<虫洞>',currentId:'n0',nodes:[{id:'n0',name:'<锚点>'}]}}};
  const list=renderSaveSlots({slots:[slot],mode:'load'});
  assert.match(list,/data-slot="a&quot; data-action=&quot;fake"/);
  for(const html of [list,renderSlotConfirm({slot,action:'delete',mode:'load'})]) {
    assert.match(html,/&lt;b&gt;名字&lt;\/b&gt;/);
    assert.match(html,/&lt;舰&amp;船&gt;号 · 第 23 周 · &lt;虫洞&gt; · &lt;锚点&gt;/);
    assert.doesNotMatch(html,/data-action="fake"|<舰|<虫|<锚|<b>名字|Invalid Date/);
  }
});
