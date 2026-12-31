import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEvent } from '../src/ui/views/events.js';

function show(trigger, ...choices) {
  return renderEvent({
    id:'host-only-id', trigger, title:'失压货舱', description:'备用电源只能打开一道舱门。', choices,
  });
}

test('collection and one-time investigations identify the action that opened the same event',()=>{
  const event={trigger:'investigation',title:'失压货舱',description:'停靠在货舱旁。',choices:[]};
  assert.match(renderEvent(event,null,{collecting:true}),/采集事件/);
  assert.match(renderEvent(event),/调查事件/);
});

test('event choices distinguish costs from rewards and group repeated cargo without changing the payload', () => {
  const items = Object.freeze(['beam', 'capacitor', 'beam']);
  const html = show('investigation', Object.freeze({
    id:'reclaim', label:'回收货物', cost:{credits:1500, scrap:4}, credits:200, scrap:16, items,
  }));
  assert.match(html, /调查事件/);
  assert.match(html, /<h2>失压货舱<\/h2>/);
  assert.match(html, /data-action="event-choice" data-choice="reclaim"/);
  assert.doesNotMatch(html, /host-only-id|data-site|investigation-choice/);
  assert.match(html, /消耗.*1,500 信用点/);
  assert.doesNotMatch(html, /合金|4 运行日志/);
  assert.match(html, /收益.*200 信用点.*16 运行日志.*红激光炮 × 2.*电解电容器/);
  assert.equal(html.match(/红激光炮/g).length, 1);
});

test('dialogue shows actual repair, a full hull and a visible reason on disabled options only', () => {
  const html = show('npc-dialogue',
    {id:'partial', label:'修补甲板', repair:7},
    {id:'full', label:'检查船体', repair:0},
    {id:'paid', label:'雇用维修艇', cost:{credits:700}, repair:17, disabledReason:'信用点不足'},
  );
  assert.match(html, /通讯事件/);
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g);
  assert.equal(buttons.length, 3);
  assert.match(buttons[0], /恢复 7 点舰体耐久/);
  assert.match(buttons[1], /舰体耐久已满/);
  assert.doesNotMatch(buttons[0] + buttons[1], / disabled|恢复 0 点|信用点不足/);
  assert.match(buttons[2], /data-choice="paid" disabled>/);
  assert.match(buttons[2], /700 信用点[\s\S]*恢复 17 点舰体耐久[\s\S]*信用点不足/);
});

test('location encounters announce preparation only for battle choices', () => {
  const html = show('location-enter',
    {id:'engage', label:'接近信标', battle:true},
    {id:'leave', label:'继续航行', items:[], cost:{credits:0}},
  );
  assert.match(html, /抵达事件/);
  assert.match(html, /接近信标[\s\S]*进入战前准备[\s\S]*继续航行/);
  assert.equal(html.match(/战前准备/g).length, 1);
  assert.doesNotMatch(html, /收益|消耗|undefined|NaN/);
});

test('duplicate equipment models keep separate affix lines and colors in reward previews', () => {
  const html = show('investigation', {
    id:'recover',label:'回收',items:['beam','beam'],
    itemRolls:[{type:'beam',affixes:{power:1}},{type:'beam',affixes:{rate:.4}}],
  });
  assert.equal(html.match(/红激光炮/g).length, 2);
  assert.doesNotMatch(html,/\stitle=/);
  const previews=[...html.matchAll(/data-gear-preview="([^"]+)"/g)].map(([,encoded])=>JSON.parse(encoded.replaceAll('&quot;','"')));
  assert.deepEqual(previews,[{type:'beam',affixes:{power:1}},{type:'beam',affixes:{rate:.4}}]);
  const rows=html.split('class="event-item"').slice(1);
  assert.match(rows[0], /红激光炮.*词条加成.*威力 \+35%.*满变/);
  assert.match(rows[1], /红激光炮.*词条加成.*射速 \+10%/);
});

test('all event text and choice identifiers are escaped', () => {
  const html = renderEvent({
    id:'hidden', trigger:'npc-dialogue', title:'<h2>', description:'"<i>"',
    choices:[{id:'" onclick="go', label:'<script>', disabledReason:'<img>&'}],
  });
  assert.match(html, /<h2>&lt;h2&gt;<\/h2>/);
  assert.match(html, /&quot;&lt;i&gt;&quot;/);
  assert.match(html, /data-choice="&quot; onclick=&quot;go"/);
  assert.match(html, /&lt;script&gt;[\s\S]*&lt;img&gt;&amp;/);
  assert.doesNotMatch(html, /<script>|<img>|" onclick="/);
});
