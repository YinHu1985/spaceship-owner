/** Shared radio contacts for the chart, relay stations and port interiors. */
import { icon, npcPortrait } from './art.js';
import { portArt, portOverviewArt } from './port-art.js';
import { facilityArt } from './port-interior-art.js';
import { getStationProfile } from './location-profiles.js';
import { PORT_FACILITIES } from './ui/locations.js';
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

const sites = [
  { key:'shop',   x:172, y:94,  narrow:[275,44],  anchor:[316,231] },
  { key:'market', x:829, y:96,  narrow:[725,44],  anchor:[688,188] },
  { key:'yard',   x:172, y:382, narrow:[275,436], anchor:[415,276] },
  { key:'board',  x:829, y:377, narrow:[725,436], anchor:[681,263] },
  { key:'arena',  x:500, y:382, narrow:[500,592], anchor:[500,285] },
];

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
  const activeSites=blockedReason?[]:sites;
  return `<section class="port-hub panel" aria-label="星港全图">
    <div class="port-chart">
      <div class="port-meta"><strong>${icon('home',15)}${esc(type)}</strong>${intelHtml}</div>
      <div class="port-diagram">
        ${portOverviewArt(node,activeSites)}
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
  return `<div class="facility-layout scene-${facility}">
    <section class="facility-main">
      <div class="panel facility-scene">
        ${gate?portArt(node):facilityArt(node,facility)}
        <div class="facility-caption"><small>${esc(node.name)}</small><h2>${esc(label)}</h2>${caption}</div>
      </div>
      ${body}
    </section>
    ${side||renderContacts(npcs,{title:channel})}
  </div>`;
}

export function backToYard(ui) {
  return ui.facility==='yard'?button('visit-facility','返回船坞','home','subtle','data-facility="yard"'):'';
}
