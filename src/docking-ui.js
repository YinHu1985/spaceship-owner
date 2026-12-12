/** Shared docking scene: fixed storefronts and local contacts have separate zones. */
import { icon, npcPortrait } from './art.js';
import { portArt } from './port-art.js';
import { getStationProfile, getLootProfile } from './location-profiles.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>Math.round(Number(value)||0).toLocaleString('zh-CN');
const accent=npc=>/^#[\da-f]{3,8}$/i.test(npc.accent||'')?npc.accent:'#8bbfd3';

function personCard(npc){
  return `<button type="button" class="panel npc-card docking-person" data-action="npc-talk" data-npc="${esc(npc.id)}" style="--npc-accent:${accent(npc)}" aria-label="与${esc(npc.name)}交谈"><span class="npc-portrait">${npcPortrait(npc)}</span><span class="npc-info"><strong class="docking-person-name">${esc(npc.name)}</strong><span class="npc-relationship">友好</span><span class="npc-wallet">${icon('credits',13)}<span>${fmt(npc.credits)}</span></span></span><span class="npc-card-footer"><span>${esc(npc.role)}</span><strong>交谈 ${icon('chevron',12)}</strong></span></button>`;
}

function shopCard(npc){
  return `<button type="button" class="docking-shop" data-action="npc-talk" data-npc="${esc(npc.id)}" style="--npc-accent:${accent(npc)}" aria-label="与${esc(npc.name)}交谈"><span class="docking-shop-sign">${icon('cargo',21)}<strong>${esc(npc.shopName||'舰装供应商')}</strong><span>营业中</span></span><span class="docking-shop-owner"><span class="docking-shop-portrait">${npcPortrait(npc)}</span><span><strong>${esc(npc.name)}</strong><small>${esc(npc.role)}</small><span class="npc-relationship">友好</span></span></span><span class="docking-shop-ledger"><span>资金 <b>${fmt(npc.credits)}</b></span><span>补货 <b>${fmt(npc.refreshInSteps)} 步</b></span></span><span class="docking-shop-entry"><span>舰装 ≤ 蓝色 · 贸易货物</span><strong>交谈 ${icon('chevron',13)}</strong></span></button>`;
}

export function renderDocking({node={},npcs=[],specialtyHtml='',dispatchHtml='',intelHtml='',encounter=false,serviceBlocked=false,blockedReason='服务暂不可用'}={}){
  const station=node.type==='station',blocked=encounter||serviceBlocked,available=blocked?[]:npcs;
  const shops=station?available.filter(n=>n.kind==='standard'):[],people=available.filter(n=>n.kind!=='standard');
  return `<div class="docking">
    <header class="docking-header">
    <section class="panel docking-location">
      ${portArt(node)}
      <div class="port-identification">
        <span class="docking-channel"><i></i>${encounter?'遭遇处理中':serviceBlocked?esc(blockedReason):esc(getStationProfile(node)?.name||getLootProfile(node)?.name||'通讯已接通')}</span>
        <h2>${esc(node.name||'当地停泊点')}</h2>
        ${dispatchHtml}
      </div>
    </section>
    ${intelHtml}
    </header>
    <div class="docking-zones">
      <section class="docking-zone docking-market" aria-labelledby="docking-market-title"><header class="docking-zone-heading"><h2 id="docking-market-title">${icon('trade',17)} 商店区</h2><span>${shops.length} 家营业</span></header><div class="docking-shops">${shops.map(shopCard).join('')||`<div class="docking-empty docking-empty-shops">${icon('cargo',24)}<span>${encounter?'请先处理当前遭遇':serviceBlocked?esc(blockedReason):station?'暂无营业商店':'此处无常驻商店'}</span></div>`}</div></section>
      ${station?specialtyHtml:''}
      <section class="docking-zone docking-contacts" aria-labelledby="docking-contacts-title"><header class="docking-zone-heading"><h2 id="docking-contacts-title">${icon('scan',17)} 附近人员</h2><span>${people.length} 位联系人</span></header>${people.length?`<div class="npc-roster docking-roster">${people.map(personCard).join('')}</div>`:`<div class="docking-empty docking-empty-contacts">${icon('scan',30)}<strong>${encounter?'请先处理当前遭遇':serviceBlocked?esc(blockedReason):'暂未发现附近人员'}</strong></div>`}</section>
    </div>
  </div>`;
}
