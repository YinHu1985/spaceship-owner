/** Shared radio contacts for the chart, relay stations and port interiors. */
import { icon, npcPortrait } from './art.js';
import { portSites, portOverviewArt } from './port-art.js';
import { facilityArt } from './port-interior-art.js';
import { getStationProfile } from './location-profiles.js';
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

export function renderContacts(npcs, { title='附近人员', compact=false }={}) {
  if (compact && !npcs.length) return '';
  return `<aside class="contact-rail${compact?' chart-contacts':''}" aria-label="${esc(title)}">
    <div class="contact-heading">${icon('scan',15)}<strong>${esc(title)}</strong><span>${npcs.length}</span></div>
    <div class="contact-list">${npcs.map(personCard).join('')||'<span class="contact-none">暂无联系人</span>'}</div>
  </aside>`;
}

function marker({key,x,y,narrow:[nx,ny]}, dispatchHtml) {
  const entry = PORT_FACILITIES[key];
  const control = entry ? `<button class="facility-link" data-action="visit-facility" data-facility="${key}">
    ${icon(entry.icon,22)}<span><strong>${entry.name}</strong><small>${entry.service}</small></span>${icon('chevron',14)}
  </button>` : dispatchHtml;
  return `<div class="facility-marker marker-${key}" style="--px:${x/10}%;--py:${y/4.8}%;--nx:${nx/10}%;--ny:${ny/4.8}%">${control}</div>`;
}

/** No roster on the port plan. Only facilities can expose resident NPCs. */
export function renderPortOverview({node, intelHtml, dispatchHtml, economy, blockedReason}) {
  const type=getStationProfile(node)?.name||'空间站';
  const activeSites=blockedReason?[]:portSites.filter(site=>site.key!=='board'||dispatchHtml);
  return `<section class="port-hub" data-station="${esc(node.stationType)}" aria-label="星港全图">
    <div class="port-chart">
      ${facilityArt('overview')}
      <div class="port-meta"><strong>${icon('home',15)}${esc(type)}</strong>${intelHtml}</div>
      <div class="port-diagram">
        ${portOverviewArt(activeSites)}
        ${activeSites.map(site=>marker(site,dispatchHtml)).join('')}
      </div>
      ${blockedReason?`<div class="port-lock">${esc(blockedReason)}</div>`:''}
    </div>
    ${economy}
  </section>`;
}

export function renderFacility({node,facility,npcs,body='',side='',caption=''}) {
  const gate=facility==='gate';
  const label=gate?'跃迁站':PORT_FACILITIES[facility].name;
  const channel=facility==='shop'?'常驻店主':facility==='market'?'集市人员':'附近人员';
  return `<div class="facility-layout scene-${facility}" data-station="${esc(node.stationType||'')}">
    ${facilityArt(facility)}
    <section class="facility-main">
      <div class="facility-scene">
        <div class="facility-caption"><small>${esc(node.name)}</small><h2>${esc(label)}</h2>${caption}</div>
      </div>
      ${body}
    </section>
    ${side||renderContacts(npcs,{title:channel})}
  </div>`;
}

const returnLabels={hangar:'舱室',upgrade:'舰体',refit:'装备改造',fleet:'编队',catalog:'图鉴',map:'星图',trade:'交易'};

export function backButton(action,label,attributes='') {
  return button(action,label,'back','subtle page-back',attributes);
}

export function serviceReturn(ui) {
  const origin=ui.serviceOrigin?.page ?? (ui.page==='map'?'commercial':'map');
  const label=origin==='commercial'?(ui.facility?tradeReturn(ui.facility):'返回星港'):'返回'+returnLabels[origin];
  return backButton(ui.page==='catalog'?'catalog-return':'service-return',label);
}
