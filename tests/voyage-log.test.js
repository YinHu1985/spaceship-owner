import test from 'node:test';
import assert from 'node:assert/strict';
import { renderVoyageLog } from '../src/ui/views/voyage-log.js';

test('the voyage log keeps the original order and groups entries under one heading per day', () => {
  const log = Array.from({length: 31}, (_, i) => ({day: 12 - Math.floor(i / 3), message: `记录 ${i}`}));
  const html = renderVoyageLog({log});
  assert.match(html, /<h2>航行日志<\/h2>/);
  assert.match(html, /30 条记录/);
  assert.deepEqual([...html.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]), log.slice(0, 30).map(e => e.message));
  assert.deepEqual([...html.matchAll(/<h3>航行日 (\d+)<\/h3>/g)].map(m => Number(m[1])), [12,11,10,9,8,7,6,5,4,3]);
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
  assert.doesNotMatch(html, /燃料|帆航|航行日 3/);
  assert.match(html, /抵达旧港。港口开放，可以交易和整备。/);
  assert.match(html, /获得 9 合金。/);
  assert.match(html, /舰体修复至 55%。/);
  assert.match(html, /3 条记录/);
  assert.deepEqual(log, before);
});

test('the log escapes plain text and handles undated and empty history', () => {
  const html = renderVoyageLog({log: [{text: '<em>星港</em>'}, 'A & B']});
  assert.match(html, /日期不详/);
  assert.match(html, /&lt;em&gt;星港&lt;\/em&gt;/);
  assert.match(html, /A &amp; B/);
  assert.match(renderVoyageLog({log: []}), /暂无记录/);
});
