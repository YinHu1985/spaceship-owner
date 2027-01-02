/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { officerBadge } from './officer.js';
import { getSectorInfo } from '../../campaign.js';
import { getReputation } from '../../reputation.js';
import { shortQuantity } from '../../item-presentation.js';
import { isDocked } from '../../location-access.js';
import { facilityArt } from '../../port-interior-art.js';
import { renderStarBackdrop } from './star-chart.js';
import { windowName } from '../tool-windows.js';
import { esc, fmt, currentNode } from '../view-helpers.js';
import { TEST_CREDITS } from '../../test-grants.js';

function resource(name, amount, label, action='') {
  const value=fmt(amount);
  const compact=amount>=10000?`<strong class="compact-amount" aria-label="${label} ${value}">${shortQuantity(amount)}</strong>`:'';
  return `<div class="resource" data-hint="${label} ${value}">${icon(name,18)}<div><span>${label}</span><strong>${value}</strong>${compact}</div>${action}</div>`;
}

function renderTools(page, tracking) {
  return `<div class="header-actions" role="group" aria-label="辅助功能">
    <button class="icon-button" data-action="main-menu" aria-label="返回主菜单" data-hint="返回主菜单">${icon('home',19)}</button>
    <div class="reference-tools">
      <button class="icon-button task-launcher${tracking?' tracking':''}" data-action="voyage-log" aria-label="航行日志" data-hint="航行日志 · 任务、行情与情报"${page==='battle'?' disabled':''}>${icon('tasks',18)}<span>航行日志</span></button>
      <button class="icon-button" data-action="nav" data-page="catalog" aria-label="图鉴" data-hint="图鉴"${page==='catalog'?' aria-current="page"':''}${page==='battle'?' disabled':''}>${icon('catalog',18)}<span>图鉴</span></button>
      <button class="icon-button" data-action="help" aria-label="游戏说明" data-hint="游戏说明">${icon('help',18)}<span>帮助</span></button>
    </div>
    <button class="icon-button" data-action="settings" aria-label="设置" data-hint="设置">${icon('settings',19)}</button>
  </div>`;
}

// The physical location outlives any tool, including a second chart in flight.
function renderBackdrop(state,ui) {
  const location=ui.facility || (isDocked(state)?'overview':'flight');
  return `<div class="world-backdrop" data-scene="${esc(location)}" data-sector="${state.sector}" aria-hidden="true">
    ${location==='flight'?renderStarBackdrop(state):facilityArt(location)}
  </div>`;
}

function renderLaunchers() {
  const tools=[['map','map','星图'],['hangar','ship','舰船'],['fleet','fleet','编队'],['refit','upgrade','装备改造']];
  return `<nav class="tool-launchers" aria-label="快捷工具">
    ${tools.map(([page,glyph,name])=>`<button type="button" class="tool-launcher" data-action="nav" data-page="${page}" aria-haspopup="dialog" aria-label="${name}" data-hint="${page==='map'?'打开只读星图':name}">
      ${icon(glyph,25)}<span>${page==='refit'?'<span class="refit-prefix">装备</span>改造':name}</span>
    </button>`).join('')}
  </nav>`;
}

export function renderShell({state,ui,content}) {
  const node = currentNode(state), inBattle = ui.page === 'battle';
  const grant=ui.testMode&&!inBattle?`<button type="button" class="test-credits" data-action="test-credits"
    aria-label="增加 ${fmt(TEST_CREDITS)} 信用点" data-hint="测试模式 · 增加 ${fmt(TEST_CREDITS)} 信用点">
    ${icon('plus',14)}<span>${TEST_CREDITS/10000}万</span></button>`:'';
  const tool=windowName(state,ui);
  const scene=ui.serviceOrigin?.previous?.page??ui.serviceOrigin?.page??ui.page;
  const mode=inBattle?'':tool?' tool-open':' has-launchers';
  return `<div class="app-shell game-shell page-${ui.page}${mode}"><div class="main-shell">
    ${inBattle?'':renderBackdrop(state,ui)}
    <header class="topbar">
      <div class="bridge-position">
        ${icon('ship',23)}
        <div><strong>${esc(state.ship.name)}号</strong>
          <small>${inBattle?'战斗中':isDocked(state)?'已入港':'航行中'} · ${esc(node.name)}</small>
        </div>
      </div>
      <div class="resources">
        ${resource('credits',state.credits,'信用点',grant)}
        ${resource('operations',state.scrap,'运行日志')}
        ${resource('reputation',getReputation(state).points,'个人声望')}
      </div>
      <div class="captain"><span>第 <b>${state.day}</b> 周</span></div>
      ${scene==='map'?officerBadge(state.ship.hullType):''}
      ${renderTools(ui.page,!!state.contracts?.active?.length)}
    </header>
    ${tool||inBattle?'':renderLaunchers()}
    ${tool?`<section class="content tool-window" role="dialog" aria-label="${tool}">${content}</section>`
      :`<main class="content ${inBattle?'combat-content':''}">${content}</main>`}
    ${inBattle?`<footer class="statusbar"><span><i class="signal-dot"></i>${state.fleet?.ships.length?'旗舰 · ':''}${esc(state.ship.name)}号 · 战斗遥测</span><span>星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span><span>${icon('save',12)} 本地存档 <b>v0.6</b></span></footer>`:''}
  </div></div>`;
}
