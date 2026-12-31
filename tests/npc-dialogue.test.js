import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNpcDialogue } from '../src/npc-dialogue.js';
import { createGame, getRumors, hearRumor, restAtInn, validateState } from '../src/domain.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { createDialogController } from '../src/ui/controllers/dialog-controller.js';

const contact=()=>({id:'npc-test',name:'伊岚',role:'巡航商人',portrait:'pilot',accent:'#d7b47b',scene:'station',locationName:'泊湾空间站',greeting:'让我看看你的货物。',rumor:'航道上的巡逻最近变多了。',relationship:'friendly',level:8,credits:12000});

test('conversation shows both speakers and keeps talk presentation free of state changes',()=>{
  const npc=contact(),player={name:'雨燕',color:'blue',hullType:'spinal'},before=structuredClone({npc,player});
  const greeting=renderNpcDialogue(npc,{player}),chat=renderNpcDialogue(npc,{player,topic:'chat'});
  assert.match(greeting,/aria-label="伊岚"/);
  assert.match(greeting,/aria-label="舰长头像"/);
  assert.match(greeting,/雨燕号舰长/);
  assert.match(greeting,/让我看看你的货物/);
  assert.match(chat,/最近航路上有什么消息/);
  assert.match(chat,/航道上的巡逻最近变多了/);
  assert.match(greeting,/data-action="npc-chat"/);
  assert.match(chat,/data-action="npc-talk"/);
  for(const html of [greeting,chat]){
    assert.match(html,/data-action="npc-trade"/);
    assert.match(html,/data-action="close-modal"/);
    assert.match(html,/友好/);
    assert.doesNotMatch(html,/等级|level|12000/);
  }
  assert.deepEqual({npc,player},before);
});

test('saved names and dialogue cannot inject markup or styles into the conversation',()=>{
  const npc={...contact(),id:'"><script>bad()</script>',name:'<img src=x>',greeting:'<script>bad()</script>',accent:'red;--x:url(bad)',locationName:'" onfocus="bad()'};
  const html=renderNpcDialogue(npc,{player:{name:'<img src=x>',color:'"><script>'}});
  assert.doesNotMatch(html,/<script>|<img|--x:url|" onfocus="/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/--npc-accent:#8bbfd3/);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.equal(renderNpcDialogue(null),'');
});

test('the trade action advertises specialties without exposing internal level data',()=>{
  const html=renderNpcDialogue({...contact(),stockLabel:'波动炮与战术脉冲'});
  assert.match(html,/看看你的货物 · 波动炮与战术脉冲/);
  assert.doesNotMatch(html,/等级|level/);
});

test('one local speaker per week shares a stable lead without changing the clock or reopening known places',()=>{
  const state=createGame(42,{ruleset:'open'});
  const sources=state=>getCommercialNpcs(state).filter(npc=>hearRumor(structuredClone(state),npc.id).ok);
  const before=structuredClone(state),[source]=sources(state);
  assert.deepEqual(sources(JSON.parse(JSON.stringify(state))),[source]);
  assert.equal(hearRumor(state,'missing').ok,false);
  for(const npc of getCommercialNpcs(state))if(npc.id!==source.id)assert.equal(hearRumor(state,npc.id).ok,false);
  assert.deepEqual(state,before);
  const {rumor}=hearRumor(state,source.id);
  assert.equal(state.day,1);
  assert.equal(rumor.expiresDay,9);
  assert.deepEqual(getRumors(state),[rumor]);
  assert.ok(state.log[0].message.includes(source.name));
  assert.deepEqual(sources(state),[]);
  assert.ok(validateState(JSON.parse(JSON.stringify(state))));
  assert.ok(restAtInn(state,1).ok);
  assert.equal(sources(state).length,1);
  assert.deepEqual(sources(createGame(42,{ruleset:'open',fullExploration:true})),[]);
  assert.deepEqual(sources(createGame(42)),[]);
});

test('a lead is shown and saved only on explicit chat, after any scripted dialogue event',()=>{
  const state=createGame(7,{ruleset:'open'}), people=getCommercialNpcs(state);
  const source=people.find(npc=>hearRumor(structuredClone(state),npc.id).ok);
  const neighbor=people.find(npc=>npc.kind===source.kind && npc.id!==source.id);
  const ui={page:'commercial',facility:source.kind==='standard'?'shop':'market',modal:null};
  let html,intercept=true;
  const saves=[];
  const {openNpcDialogue}=createDialogController({
    getState:()=>state,getUI:()=>ui,
    events:{visit:()=>intercept},
    host:{show(body,kind){html=body;ui.modal=kind;}},
    act(result,options){assert.equal(options.quiet,true);saves.push(result.rumor);},
  });
  openNpcDialogue(source.id);
  assert.ok(html.includes(source.greeting));
  openNpcDialogue(source.id,'chat');
  assert.deepEqual(getRumors(state),[]);
  intercept=false;
  openNpcDialogue(neighbor.id);
  openNpcDialogue(source.id,'chat');
  openNpcDialogue(neighbor.id,'chat');
  assert.ok(html.includes(neighbor.rumor));
  assert.deepEqual(getRumors(state),[]);
  openNpcDialogue(source.id);
  openNpcDialogue(source.id,'chat');
  const [rumor]=getRumors(state);
  assert.ok(html.includes(rumor.message));
  assert.match(html,/已记入航行日志 · 第 9 周失效/);
  assert.match(html,/data-action="npc-trade"/);
  openNpcDialogue(source.id);
  openNpcDialogue(source.id,'chat');
  assert.ok(html.includes(source.rumor));
  assert.deepEqual(saves,[rumor]);
});
