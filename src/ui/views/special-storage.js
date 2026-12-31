import { CATALOG } from '../../catalog.js';
import { SPECIAL_STORAGE_GROUPS, specialQuantity, getStoredMaterials } from '../../special-storage.js';
import { icon, moduleArt } from '../../art.js';
import { shortQuantity } from '../../item-presentation.js';
import { esc, fmt } from '../view-helpers.js';

function storageSlot(state,ui,mode,type,selected){
  const d=CATALOG[type],count=specialQuantity(state,type),label=d.name+'，持有 '+fmt(count)+' 件';
  const stack=mode==='trade'&&getStoredMaterials(state).find(item=>item.type===type);
  const sell=stack&&!stack.untradeable;
  const active=sell?ui.sell.includes(stack.id):selected===type;
  const attrs=sell?`data-trade-id="${esc(stack.id)}" data-side="sell" aria-pressed="${active}"`
    :`data-action="storage-select" data-type="${type}" aria-expanded="${active}"`;
  return `<button type="button" class="storage-slot${sell?' exchange-item':''}${count?'':' empty'}" style="--rim:${d.color}"
      ${attrs} aria-label="${esc(label)}" data-hint="${esc(label+(d.hullPart?' · 不可出售':sell?' · 选择出售':''))}">
    ${moduleArt(type)}<span${count>=1000?' class="compact-count"':''}>${shortQuantity(count)}</span>${active&&sell?'<i aria-hidden="true">✓</i>':''}
  </button>`;
}

function storageDetail(state,mode,type){
  if(!type)return '';
  const d=CATALOG[type],n=specialQuantity(state,type);
  const transfer=n&&mode!=='trade'?`<div class="storage-transfer">
    <input type="number" min="1" max="${n}" step="1" required inputmode="numeric" value="${n}" aria-label="取出${d.name}的数量">
    <button class="btn subtle" data-action="storage-withdraw" data-type="${type}">取回货仓</button>
  </div>`:'';
  return `<div class="storage-detail">
    <div><strong>${esc(d.name)} ×${fmt(n)}</strong><button data-action="storage-select" data-type="${type}" aria-label="关闭收纳详情">${icon('close',16)}</button></div>
    <p>${esc(d.hullPart?d.synergy+' 不可出售。':d.description)}</p>${transfer}
  </div>`;
}

export function renderSpecialStorage(state,ui,mode='hangar'){
  const open=ui.storageOpen?.[mode]??(mode!=='loot'&&!ui.compactStorage);
  const selected=ui.storageSelection?.mode===mode?ui.storageSelection.type:null;
  const groups=SPECIAL_STORAGE_GROUPS.map(({label,types})=>
    `<div class="storage-row" style="--bins:${Math.min(types.length,8)}"><b>${esc(label)}</b>
      <div>${types.map(type=>storageSlot(state,ui,mode,type,selected)).join('')}</div>
    </div>`).join('');
  return `<details class="special-storage" data-storage="${mode}" ${open?'open':''}>
    <summary data-action="storage-toggle">${icon('cargo',16)}<strong>专用收纳</strong><small>舰队共享 · 不占货仓格</small>${icon('chevron',15)}</summary>
    <div class="storage-rows">${groups}</div>
    ${storageDetail(state,mode,selected)}
  </details>`;
}
