/** Shared radio contacts for the chart, relay stations and port interiors. */
import { icon, npcPortrait } from './art.js';
import { portSites, portOverviewArt } from './port-art.js';
import { getStationProfile } from './location-profiles.js';
import { shipPages } from './ui/tool-windows.js';
import { PORT_FACILITIES, tradeReturn } from './ui/locations.js';
import { esc, fmt } from './ui/view-helpers.js';

function personCard(npc) {
  const shop = npc.kind === 'standard';
  return `<button type="button" class="contact-person${shop?' shopkeeper':''}" data-action="npc-talk" data-npc="${esc(npc.id)}"
    aria-label="与${shop?esc(npc.role)+' ':''}${esc(npc.name)}交谈" data-hint="${esc(npc.name)} · ${esc(npc.role)} · 友好${npc.stockLabel?' · '+esc(npc.stockLabel):''}">
    <span class="contact-face">${npcPortrait(npc)}</span>
    <span class="contact-copy">
      <strong>${esc(shop?npc.role:npc.name)}</strong>
      <span class="contact-role">${esc(shop?npc.name:npc.role)}</span>
      <span class="npc-wallet">${icon('credits',13)}${fmt(npc.credits)}</span>
    </span>
    <span class="contact-open">交谈 ${icon('chevron',12)}</span>
    ${shop?`<span class="docking-shop-ledger"><span>补货 · ${fmt(npc.refreshInSteps)} 周</span><b>营业中</b></span>`:''}
  </button>`;
}

export function renderContactRail(cards, { title='附近人员', onChart=false }={}) {
  if (onChart && !cards.length) return '';
  return `<aside class="contact-rail${onChart?' chart-contacts':''}" aria-label="${esc(title)}">
    <div class="contact-heading">${icon('scan',15)}<strong>${esc(title)}</strong><span>${cards.length}</span></div>
    <div class="contact-list">${cards.join('')||'<span class="contact-none">暂无联系人</span>'}</div>
  </aside>`;
}

export function renderContacts(npcs, options) {
  return renderContactRail(npcs.map(personCard), options);
}

function marker({key,x,y,narrow:[nx,ny]}) {
  const entry = PORT_FACILITIES[key];
  return `<div class="facility-marker marker-${key}" style="--px:${x/10}%;--py:${y/4.8}%;--nx:${nx/10}%;--ny:${ny/4.8}%">
    <button class="facility-link" data-action="visit-facility" data-facility="${key}">
      ${icon(entry.icon,22)}<span><strong>${entry.name}</strong><small>${entry.service}</small></span>${icon('chevron',14)}
    </button>
  </div>`;
}

function portActions(rest,dispatchHtml) {
  return `<div class="port-ops" role="group" aria-label="星港操作">
    ${rest?`<button type="button" class="port-op port-rest" data-action="inn" aria-haspopup="dialog">${icon('rest')}休息</button>`:''}
    ${dispatchHtml}
    <button type="button" class="port-op port-depart" data-action="depart-port" data-hint="进入航行地图">
      ${icon('engine')}出港${icon('chevron',14)}
    </button>
  </div>`;
}

export function renderPortHeading({node,facility,tools='',intelHtml=''}) {
  const site=facility==='gate'?{name:'跃迁站',icon:'engine'}:PORT_FACILITIES[facility];
  const subtitle=site?node.name:getStationProfile(node)?.name||'空间站';
  return `<div class="port-meta">
    <div class="port-identity">${icon(site?.icon||'home',18)}<h1>${esc(site?.name||node.name)}</h1><small>${esc(subtitle)}</small></div>
    ${intelHtml}${tools}
  </div>`;
}

/** No roster on the port plan. Only facilities can expose resident NPCs. */
export function renderPortOverview({node, intelHtml, dispatchHtml='', rest=false, economy, blockedReason, tools=''}) {
  const activeSites=blockedReason?[]:portSites;
  return `<section class="port-hub" data-station="${esc(node.stationType)}" aria-label="星港全图">
    ${renderPortHeading({node,intelHtml,tools})}
    <div class="port-chart">
      <div class="port-stage">
        ${blockedReason?'':portActions(rest,dispatchHtml)}
        <div class="port-diagram">
          ${portOverviewArt(activeSites)}
          ${activeSites.map(marker).join('')}
        </div>
      </div>
      ${blockedReason?`<div class="port-lock">${esc(blockedReason)}</div>`:''}
    </div>
    ${economy}
  </section>`;
}

export function renderFacility({node,facility,npcs,back='',body='',side=''}) {
  const channel=facility==='shop'?'常驻店主':facility==='market'?'集市人员':'附近人员';
  return `<div class="facility-layout scene-${facility}" data-station="${esc(node.stationType||'')}">
    <div class="facility-column">${back}${side||renderContacts(npcs,{title:channel})}</div>
    ${body}
  </div>`;
}

const returnLabels={...shipPages,refit:'装备改造',fleet:'编队',catalog:'图鉴',map:'航行地图',trade:'交易'};

export function closeButton(action,destination) {
  const label=esc('关闭，'+destination);
  return `<button type="button" class="window-close" data-action="${action}" aria-label="${label}" data-hint="${label} (Esc)">${icon('close',20)}</button>`;
}

export function serviceReturn(ui) {
  const origin=ui.serviceOrigin?.page ?? (ui.page==='map'?'commercial':'map');
  const destination=ui.preparingEncounter&&ui.page==='hangar'?'返回战斗准备'
    :origin==='commercial'?(ui.facility?tradeReturn(ui.facility):'返回星港')
    :origin==='map'&&ui.serviceOrigin?.previous?'返回只读星图':'返回'+returnLabels[origin];
  const action=ui.page==='catalog'?'catalog-return':'service-return';
  return closeButton(action,destination);
}
