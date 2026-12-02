/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { getSectorInfo } from '../../campaign.js';
import { esc, fmt, currentNode, typeNames } from '../view-helpers.js';

function resource(name,value,label){return `<div class="resource">${icon(name,18)}<div><span>${label}</span><strong>${value}</strong></div></div>`;}

export function renderShell({state,ui,content}) {
 const node=currentNode(state),inBattle=ui.page==='battle',preparing=state.encounter?.phase==='preparation';
 return `<div class="app-shell game-shell page-${ui.page}"><div class="main-shell">
    <header class="topbar"><div class="brand">${icon('ship',24)}<div><strong>边境漫游者</strong><small>FRONTIER DRIFTER</small></div></div><div class="top-location"><span class="signal-dot"></span><b>${esc(node.name)}</b><span class="muted">${typeNames[node.type]}</span></div><div class="resources">${resource('credits',fmt(state.credits),'信用点')}${resource('scrap',fmt(state.scrap),'合金')}${resource('fuel',`${state.fuel}<em> / ${state.maxFuel||12}</em>`,'燃料')}</div><div class="captain"><span>航行日 <b>${state.day}</b></span></div><div class="header-actions"><button class="icon-button" data-action="main-menu" aria-label="返回主菜单" title="返回主菜单">${icon('home',19)}</button><button class="icon-button" data-action="help" aria-label="游戏说明" title="游戏说明">${icon('help',19)}</button><button class="icon-button" data-action="settings" aria-label="设置" title="设置">${icon('settings',19)}</button></div></header>
    <nav class="game-nav" aria-label="游戏菜单">${[['hangar','cargo','舱室'],['map','map','星图'],['commercial','home','停泊'],['upgrade','ship','舰船'],['refit','upgrade','改造'],['catalog','catalog','图鉴']].map(([page,i,label],index)=>`<button class="game-nav-item ${(ui.page===page||(page==='commercial'&&ui.page==='trade'))?'active':''}" data-action="nav" data-page="${page}" ${inBattle||(preparing&&!['hangar','map','catalog'].includes(page))?'disabled':''} ${ui.page===page?'aria-current="page"':''}><small class="nav-shortcut">0${index+1}</small>${icon(i,18)}<span>${label}</span></button>`).join('')}<span class="game-nav-status"><i class="signal-dot"></i>${inBattle?'交战中':preparing?'战前整备':node.type==='station'?'已停靠':'航行中'}</span></nav>
    <main class="content ${inBattle?'combat-content':''}">${content}</main>
    <footer class="statusbar"><span><i class="signal-dot"></i>${esc(state.ship.name)}号 · ${inBattle?'战斗遥测':'舰载系统'}</span><span>星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span><span>${icon('save',12)} 本地存档 <b>v0.6</b></span></footer>
  </div></div>`;
}
