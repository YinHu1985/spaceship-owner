import test from 'node:test';
import assert from 'node:assert/strict';
import { renderVoyageLog } from '../src/ui/views/voyage-log.js';

test('the voyage log keeps the original order and groups entries under one heading per day', () => {
  const log = Array.from({length: 31}, (_, i) => ({day: 12 - Math.floor(i / 3), message: `记录 ${i}`}));
  const html = renderVoyageLog({log});
  assert.match(html, /<h2>航行日志<\/h2>/);
  assert.match(html, /30 条记录/);
  assert.deepEqual([...html.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]), log.slice(0, 30).map(e => e.message));
  assert.deepEqual([...html.matchAll(/<h3>航行第 (\d+) 周<\/h3>/g)].map(m => Number(m[1])), [12,11,10,9,8,7,6,5,4,3]);
  assert.match(html, /tabindex="0"/);
  assert.doesNotMatch(html, /close-modal/);
});

test('old travel notices are omitted without changing saved entries or leaving empty days', () => {
  const log = [
    {day: 6, message: '抵达旧港。应急帆航耗费了额外一天。港口已补满燃料，可以交易和整备。'},
    {day: 5, message: '解析远古信号，获得 9 合金与 3 格燃料。'},
    {day: 4, message: '舰体修复至 55%，燃料已补满。'},
    {day: 3, message: '应急帆航耗费了额外一天。'},
  ];
  const before = structuredClone(log);
  const html = renderVoyageLog({log});
  assert.doesNotMatch(html, /燃料|帆航|航行第 3 周/);
  assert.match(html, /抵达旧港。港口开放，可以交易和整备。/);
  assert.match(html, /获得 9 运行日志。/);
  assert.match(html, /舰体修复至 55%。/);
  assert.match(html, /3 条记录/);
  assert.deepEqual(log, before);
});

test('saved patrol and invasion notices use weeks without rewriting the history',()=>{
  const log=[
    {day:8,message:'已击退占领军。入侵额外暂停 2 步，接下来 2 次航行可安全穿过已沦陷地点。'},
    {day:5,message:'抵达旧日泊位。区域仍在恢复，约 2 天后可能出现新巡逻。'},
  ];
  const html=renderVoyageLog({log});
  assert.match(html,/航行第 8 周/);
  assert.match(html,/入侵额外暂停 2 周/);
  assert.match(html,/旧日泊位。区域仍在恢复，约 2 周后/);
  assert.match(log[0].message,/2 步/);
});

test('legacy workshop entries omit scores while keeping names and current effects intact',()=>{
  const log=[
    '红激光炮 · 重铸威力 0.50 → 0.85。',
    '红激光炮 · 威力已超限至 1.20，无法再次改造。',
    '红激光炮 · 重铸后威力 +17.5%，词条效果提升。',
  ];
  const html=renderVoyageLog({log});
  assert.match(html,/红激光炮 · 重铸威力。/);
  assert.match(html,/红激光炮 · 威力已超限，无法再次改造。/);
  assert.ok(html.includes(log[2]));
  assert.doesNotMatch(html,/0\.50|0\.85|1\.20/);
  assert.equal(log[0],'红激光炮 · 重铸威力 0.50 → 0.85。');
});

test('the log escapes plain text and handles undated and empty history', () => {
  const html = renderVoyageLog({log: [{text: '<em>星港</em>'}, 'A & B']});
  assert.match(html, /日期不详/);
  assert.match(html, /&lt;em&gt;星港&lt;\/em&gt;/);
  assert.match(html, /A &amp; B/);
  assert.match(renderVoyageLog({log: []}), /暂无记录/);
});
