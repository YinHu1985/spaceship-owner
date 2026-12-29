import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNpcDialogue } from '../src/npc-dialogue.js';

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
