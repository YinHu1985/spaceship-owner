/** Shared HTML vocabulary and formatting. No application state or browser services. */
import { icon } from '../art.js';
import { renderPageHeading, renderPanelHeading } from '../ui-headings.js';
import { itemRarity as rarityOf, itemRarityStyle } from '../item-presentation.js';
export { renderPanelHeading as panelHead };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
export const pct = n => Math.round(n * 100);
export const precise = n => Number((Number(n)||0).toFixed(2)).toLocaleString('zh-CN');
export const currentNode = state => state.map.nodes.find(n => n.id === state.map.currentId);
export const installed = item => Number.isInteger(item.x) && Number.isInteger(item.y);
export const typeNames = { station:'贸易空间站', combat:'敌对巡逻区', salvage:'残骸打捞场', anomaly:'异常信号', gate:'星际跃迁门' };
export const statIcons = {beam:'beam',kinetic:'target',missile:'missile',energy:'bolt',regen:'bolt',shield:'shield',armor:'armor',antiAir:'target',speed:'engine',scanner:'scan',repair:'upgrade',aiLevel:'cpu',shieldReduction:'shield',armorReduction:'armor',antiAirReduction:'target',maxHull:'ship',weaponCount:'target',fireEnergyPerSecond:'bolt'};
export const MODE_NAMES={off:'关闭',on:'启动',auto:'自动发射',manual:'手动发射'};
export function contextHelp(topic,label='说明'){return `<button class="context-help" data-action="context-help" data-topic="${topic}" aria-label="${label}">${icon('help',15)}<span>${label}</span></button>`;}
export function sceneTools(topic,actions='') {
  return `<div class="scene-tools">${actions}${contextHelp(topic)}</div>`;
}
export function pageHead(ui,eyebrow,title,_subtitle,action='',selector=''){const topic=ui.page==='catalog'&&ui.catalogTab==='enemies'?'enemy-rules':ui.page==='map'&&ui.mapView==='sectors'?'sectors':{commercial:ui.facility==='arena'?'arena':'trade'}[ui.page]||ui.page;return renderPageHeading(eyebrow,title,action+contextHelp(topic),selector);}
export function button(action,label,ico='',cls='',extra=''){return `<button class="btn ${cls}" data-action="${action}" ${extra}>${ico?icon(ico,17):''}${label}</button>`;}
export function rarityStyle(item){return itemRarityStyle(item,{includeItemColor:true});}
export function rarityBadge(type){const r=rarityOf(type);return `<span class="rarity-badge" style="${rarityStyle(type)}">${r.label} · ${r.name}</span>`;}
