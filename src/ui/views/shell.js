/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { officerBadge } from './officer.js';
import { getSectorInfo } from '../../campaign.js';
import { isDocked } from '../../location-access.js';
import { esc, fmt, currentNode, typeNames } from '../view-helpers.js';

const shipPages = [
  ['hangar', 'cargo', '舱室'],
  ['upgrade', 'shield', '舰体'],
  ['refit', 'upgrade', '装备改造'],
];

function resource(name, value, label) {
  return `<div class="resource">${icon(name,18)}<div><span>${label}</span><strong>${value}</strong></div></div>`;
}

function renderTools(page, tracking) {
  return `<div class="header-actions" role="group" aria-label="辅助功能">
    <button class="icon-button" data-action="main-menu" aria-label="返回主菜单" title="返回主菜单">${icon('home',19)}</button>
    <div class="reference-tools">
      <button class="icon-button task-launcher${tracking?' tracking':''}" data-action="task-journal" aria-label="任务追踪" title="任务追踪"${page==='battle'?' disabled':''}>${icon('tasks',18)}<span>任务</span></button>
      <button class="icon-button" data-action="nav" data-page="catalog" aria-label="图鉴" title="图鉴"${page==='catalog'?' aria-current="page"':''}${page==='battle'?' disabled':''}>${icon('catalog',18)}<span>图鉴</span></button>
      <button class="icon-button" data-action="help" aria-label="游戏说明" title="游戏说明">${icon('help',18)}<span>帮助</span></button>
    </div>
    <button class="icon-button" data-action="settings" aria-label="设置" title="设置">${icon('settings',19)}</button>
  </div>`;
}

function navigationItem(page, glyph, label, active, disabled, secondary = false) {
  const className = secondary ? 'ship-nav-item' : 'game-nav-item';
  return `<button class="${className}${active?' active':''}" data-action="nav" data-page="${page}"${disabled?' disabled':''}${active?' aria-current="page"':''}>
    ${icon(glyph,secondary?15:18)}<span>${label}</span>
  </button>`;
}

function renderNavigation({page,facility}, state) {
  const inBattle = page === 'battle';
  const shipActive = shipPages.some(([id]) => id === page);
  const preparing = state.encounter?.phase === 'preparation';
  const status = inBattle ? '交战中' : preparing ? '战前整备' : isDocked(state) ? '已入港' : '航行中';
  const shipMenu = shipActive ? `
    <div class="ship-nav" role="group" aria-label="舰船管理">
      ${shipPages.map(([id, glyph, label]) => navigationItem(id, glyph, label, page === id, preparing && id !== 'hangar', true)).join('')}
    </div>` : '';
  return `<nav class="game-nav" aria-label="游戏菜单">
    ${isDocked(state)&&!inBattle?navigationItem('commercial','home','星港',page==='commercial'&&!facility,false):''}
    ${navigationItem('map', 'map', '星图', page === 'map', inBattle)}
    ${navigationItem('hangar', 'ship', '舰船', shipActive, inBattle)}
    ${navigationItem('fleet', 'fleet', '编队', page === 'fleet', inBattle || preparing)}
    ${shipMenu}
    <span class="game-nav-status"><i class="signal-dot"></i>${status}</span>
  </nav>`;
}

export function renderShell({state,ui,content}) {
  const node = currentNode(state), inBattle = ui.page === 'battle';
  return `<div class="app-shell game-shell page-${ui.page}"><div class="main-shell">
    <header class="topbar">
      <div class="brand">${icon('ship',24)}<div><strong>边境漫游者</strong><small>FRONTIER DRIFTER</small></div></div>
      <div class="top-location"><span class="signal-dot"></span><b>${esc(node.name)}</b><span class="muted">${typeNames[node.type]}</span></div>
      <div class="resources">
        ${resource('credits',fmt(state.credits),'信用点')}
        ${resource('scrap',fmt(state.scrap),'合金')}
      </div>
      <div class="captain"><span>航行日 <b>${state.day}</b></span></div>
      ${ui.page==='map'?officerBadge(state.ship.hullType):''}
      ${renderTools(ui.page,!!state.contracts?.active)}
    </header>
    ${renderNavigation(ui, state)}
    <main class="content ${inBattle?'combat-content':''}">${content}</main>
    <footer class="statusbar"><span><i class="signal-dot"></i>${state.fleet?.ships.length?'旗舰 · ':''}${esc(state.ship.name)}号 · ${inBattle?'战斗遥测':'舰载系统'}</span><span>星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span><span>${icon('save',12)} 本地存档 <b>v0.6</b></span></footer>
  </div></div>`;
}
