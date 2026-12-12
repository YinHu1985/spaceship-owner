/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { CATALOG, RARITIES } from '../../catalog.js';
import { resolveItem } from '../../equipment.js';
import { icon, moduleArt } from '../../art.js';
import { esc, fmt, pageHead, button, rarityStyle, rarityBadge } from '../view-helpers.js';
import { equipmentEffect, ITEM_CATEGORY_LABELS as categoryNames } from '../../item-presentation.js';
import { renderSlotFootprint } from '../../slot-grid.js';
import { renderEnemyGuide } from '../../enemy-guide.js';

export function renderCatalogShape(shape){return renderSlotFootprint(shape,{label:`${shape.length} 格占用形状`,className:'catalog-shape'});}

export function catalogEntries(ui){
 const query=ui.catalogQuery.trim().toLowerCase();
 return Object.entries(CATALOG).filter(([key, item]) => {
   if (ui.catalogCategory !== 'all' && item.category !== ui.catalogCategory) return false;
   if (ui.catalogRarity !== 'all' && item.rarity !== ui.catalogRarity) return false;
   if (!query) return true;
   const rarity = RARITIES[item.rarity];
   return [item.name, item.description, item.synergy, categoryNames[item.category], rarity.label,
     rarity.name, equipmentEffect(resolveItem(key))].join(' ').toLowerCase().includes(query);
 });

}

export function renderCatalogRows({ui,items=catalogEntries(ui)}){
 return items.length?items.map(([key,d])=>`<tr style="${rarityStyle(key)}"><td><div class="catalog-name"><span class="catalog-art rarity-surface" style="${rarityStyle(key)}">${moduleArt(key)}</span><div><strong>${esc(d.name)}</strong><small>${categoryNames[d.category]}</small>${rarityBadge(key)}</div></div></td><td><div class="catalog-footprint">${renderCatalogShape(d.shape)}<span>${d.cargoOnly?'货仓专用':d.shape.length+' 格'}</span></div></td><td class="catalog-price">${fmt(d.price)}${d.untradeable?'<small class="special-item-tag">赠送 · 不可出售</small>':d.rarity==='red'?`<small class="reserved-label">${key==='beam_red'?'最终目标奖励':'暂未开放获取'}</small>`:''}</td><td class="catalog-effect"><strong>${esc(equipmentEffect(resolveItem(key)))}</strong></td><td class="catalog-synergy">${esc(d.synergy)}</td></tr>`).join(''):'<tr><td colspan="5" class="catalog-empty">没有符合条件的装备，换个名称、稀有度或分类试试。</td></tr>';
}

export function renderCatalogTabs({ui}){return `${button('catalog-return','返回','close','subtle')}<div class="map-view-tabs catalog-view-tabs" role="group" aria-label="图鉴类别">${[['equipment','装备'],['enemies','敌舰']].map(([tab,label])=>`<button data-action="catalog-tab" data-tab="${tab}" aria-pressed="${ui.catalogTab===tab}">${label}</button>`).join('')}</div>`;}

export function renderCatalogPage({ui}){
 if(ui.catalogTab==='enemies')return `${pageHead(ui,'ENEMY DATABASE','敌舰图鉴','',renderCatalogTabs({ui}))}<section class="panel enemy-catalog-panel" id="enemy-catalog">${renderEnemyGuide(ui.enemyRank,{embedded:true})}</section>`;
 const items=catalogEntries(ui);
 return `${pageHead(ui,'MODULE DATABASE','装备图鉴','',`${renderCatalogTabs({ui})}<span class="catalog-count">${Object.keys(CATALOG).length}<small>种物品已收录</small></span>`)}<section class="panel catalog-panel"><div class="catalog-toolbar"><div class="catalog-categories">${[['all','全部'],...Object.entries(categoryNames)].map(([key,label])=>`<button data-action="catalog-category" data-category="${key}" aria-pressed="${ui.catalogCategory===key}">${label}</button>`).join('')}</div><label class="catalog-search">${icon('scan',17)}<input id="catalog-search" type="search" placeholder="搜索名称、效果或协同" aria-label="搜索装备" value="${esc(ui.catalogQuery)}"></label></div><div class="rarity-filters" aria-label="按稀有度筛选"><button data-action="catalog-rarity" data-rarity="all" aria-pressed="${ui.catalogRarity==='all'}">全部稀有度</button>${Object.entries(RARITIES).map(([key,r])=>`<button data-action="catalog-rarity" data-rarity="${key}" aria-pressed="${ui.catalogRarity===key}" style="--rarity-color:${r.color};--rarity-bg:${r.bg}"><i></i>${r.label} · ${r.name}</button>`).join('')}<span id="catalog-result-count" role="status">${items.length} 件</span></div><div class="catalog-table-wrap"><table class="catalog-table"><thead><tr><th scope="col">装备 / 稀有度</th><th scope="col">占格形状</th><th scope="col">基础价格</th><th scope="col">装配效果</th><th scope="col">相邻协同</th></tr></thead><tbody id="catalog-rows">${renderCatalogRows({ui,items})}</tbody></table></div></section>`;
}
