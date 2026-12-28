/** Shared radio contacts for the chart, relay stations and port interiors. */
import { icon, npcPortrait } from './art.js';
import { portSites, portOverviewArt } from './port-art.js';
import { getStationProfile } from './location-profiles.js';
import { shipPages, isShipPage } from './ui/tool-windows.js';
import { PORT_FACILITIES, tradeReturn } from './ui/locations.js';
import { esc, fmt, button } from './ui/view-helpers.js';

function personCard(npc) {
  const shop = npc.kind === 'standard';
  return `<button type="button" class="contact-person${shop?' shopkeeper':''}" data-action="npc-talk" data-npc="${esc(npc.id)}"
    aria-label="与${shop?esc(npc.role)+' ':''}${esc(npc.name)}交谈" title="${esc(npc.name)} · ${esc(npc.role)} · 友好">
    <span class="contact-face">${npcPortrait(npc)}</span>
    <span class="contact-copy">
      <strong>${esc(shop?npc.role:npc.name)}</strong>
      <span class="contact-role">${esc(shop?npc.name:npc.role)}</span>
      <span class="npc-wallet">${icon('credits',13)}${fmt(npc.credits)}</span>
    </span>
    <span class="contact-open">交谈 ${icon('chevron',12)}</span>
    ${shop?`<span class="docking-shop-ledger"><span>补货 · ${fmt(npc.refreshInSteps)} 步</span><b>营业中</b></span>`:''}
  </button>`;
}

export function renderContacts(npcs, { title='附近人员', onChart=false }={}) {
  if (onChart && !npcs.length) return '';
  return `<aside class="contact-rail${onChart?' chart-contacts':''}" aria-label="${esc(title)}">
    <div class="contact-heading">${icon('scan',15)}<strong>${esc(title)}</strong><span>${npcs.length}</span></div>
    <div class="contact-list">${npcs.map(personCard).join('')||'<span class="contact-none">暂无联系人</span>'}</div>
  </aside>`;
}

function marker({key,x,y,narrow:[nx,ny]}, dispatchHtml) {
  const entry = PORT_FACILITIES[key];
  const control = key==='depart' ? `<button type="button" class="facility-link" data-action="depart-port" aria-label="出港">
    ${icon('engine',22)}<span><strong>出港</strong><small>进入航行地图</small></span>${icon('chevron',14)}
  </button>` : entry ? `<button class="facility-link" data-action="visit-facility" data-facility="${key}">
    ${icon(entry.icon,22)}<span><strong>${entry.name}</strong><small>${entry.service}</small></span>${icon('chevron',14)}
  </button>` : dispatchHtml;
  return `<div class="facility-marker marker-${key}" style="--px:${x/10}%;--py:${y/4.8}%;--nx:${nx/10}%;--ny:${ny/4.8}%">${control}</div>`;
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
export function renderPortOverview({node, intelHtml, dispatchHtml, economy, blockedReason, tools=''}) {
  const activeSites=blockedReason?[]:portSites.filter(site=>site.key!=='board'||dispatchHtml);
  return `<section class="port-hub" data-station="${esc(node.stationType)}" aria-label="星港全图">
    ${renderPortHeading({node,intelHtml,tools})}
    <div class="port-chart">
      <div class="port-stage"><div class="port-diagram">
        ${portOverviewArt(activeSites)}
        ${activeSites.map(site=>marker(site,dispatchHtml)).join('')}
      </div></div>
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

const returnLabels={...shipPages,fleet:'编队',catalog:'图鉴',map:'航行地图',trade:'交易'};

export function closeButton(action,destination) {
  const label=esc('关闭，'+destination);
  return `<button type="button" class="window-close" data-action="${action}" aria-label="${label}" title="${label} (Esc)">${icon('close',20)}</button>`;
}

export function serviceReturn(ui) {
  const origin=ui.serviceOrigin?.page ?? (ui.page==='map'?'commercial':'map');
  const destination=ui.preparingEncounter&&ui.page==='hangar'?'返回战斗准备'
    :origin==='commercial'?(ui.facility?tradeReturn(ui.facility):'返回星港')
    :origin==='map'&&ui.serviceOrigin?.previous?'返回只读星图':'返回'+returnLabels[origin];
  const shortcuts=isShipPage(ui.page)&&!ui.preparingEncounter
    ?`<div class="ship-tools" role="group" aria-label="舰船管理">${Object.entries(shipPages)
      .filter(([page])=>page!==ui.page)
      .map(([page,label])=>button('nav',label,'','subtle',`data-page="${page}"`)).join('')}</div>`:'';
  const action=ui.page==='catalog'?'catalog-return':'service-return';
  return shortcuts+closeButton(action,destination);
}
