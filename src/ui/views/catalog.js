/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { CATALOG, RARITIES } from '../../catalog.js';
import { COMMODITY_CATEGORIES, STATION_TYPES } from '../../location-profiles.js';
import { scoreRange } from '../../affixes.js';
import { DEFAULT_TEST_RARITY, isTestGrant } from '../../test-grants.js';
import { resolveItem } from '../../equipment.js';
import { icon, moduleArt } from '../../art.js';
import { esc, pageHead, rarityStyle, rarityBadge } from '../view-helpers.js';
import { affixLabel, affixPoolText, equipmentEffect, ITEM_CATEGORY_LABELS as categoryNames } from '../../item-presentation.js';
import { renderEquipmentStats } from './equipment-stats.js';
import { footprint } from './industrial-metal.js';
import { serviceReturn } from '../../docking-ui.js';
import { renderEnemyGuide } from '../../enemy-guide.js';

/** A read-only diagram preserves holes without allocating a full inventory grid. */
export function renderCatalogShape(shape){
 if(!shape?.length)return '';
 const {cols,rows}=footprint(shape);
 const cells=shape.map(([x,y])=>`<i style="grid-column:${x+1};grid-row:${y+1}"></i>`).join('');
 return `<span class="catalog-shape" role="img" aria-label="${shape.length} 格占用形状，宽 ${cols} 格，高 ${rows} 格" style="--shape-w:${cols};--shape-h:${rows}">${cells}</span>`;
}

/** Template limits are distinct from rolled affixes, even in an instance's help dialog. */
export function renderAffixLimits(item) {
 if(!item.affixPool?.length)return '';
 return `<div class="gear-limits"><strong>候选词条上限</strong>${item.affixPool.map(key=>`<span>${esc(affixLabel(item,key,1))}</span>`).join('')}</div>`;
}

function catalogFields(key, item) {
 if (item.category !== 'commodity') return {
   label:categoryNames[item.category], effect:item.cargoOnly?equipmentEffect(item):'', note:item.synergy,
 };
 const ports = Object.values(STATION_TYPES);
 const producer = ports.find(port => port.specialties.includes(key));
 const buyers = ports.filter(port => port.demandGoods.includes(key)).map(port => port.name);
 return {
   label:COMMODITY_CATEGORIES[item.commodityCategory].name,
   effect:'特产供应 · '+producer.name,
   note:'高价收购 · '+buyers.join('、'),
 };
}

const ordinaryColors=Object.entries(RARITIES).filter(([key])=>scoreRange(key)).map(([,grade])=>grade.label+' '+grade.name).join(' ');
const testItems = Object.entries(CATALOG).filter(([type]) => isTestGrant(type));
const ordinaryItems = testItems.filter(([,item]) => !item.hullPart);
const visibleItems = ui => ui.testMode ? testItems : ordinaryItems;

function grantButtons(type,item,filter) {
 const grade=item.affixPool?.length ? (scoreRange(filter)?filter:DEFAULT_TEST_RARITY) : item.rarity;
 const label=item.affixPool?.length?'领取'+RARITIES[grade].label:'领取';
 const bulk=item.material||item.hullPart;
 const hint=item.affixPool?.length?' data-hint="按上方稀有度领取，词条随机。选择全部稀有度时领取橙装。"':'';
 const grant=(quantity,text)=>`<button type="button" data-action="catalog-grant" data-type="${esc(type)}" data-quantity="${quantity}"
   aria-label="${label}${esc(item.name)}${bulk?' × '+quantity:''}"${hint}>${text}</button>`;
 return `<div class="catalog-grants" style="${rarityStyle({rarity:grade})}">
   ${grant(1,label)}${bulk?grant(10,'×10'):''}
 </div>`;
}

export function catalogEntries(ui){
 const query=ui.catalogQuery.trim().toLowerCase();
 const band=scoreRange(ui.catalogRarity);
 return visibleItems(ui).filter(([key, item]) => {
   if (ui.catalogCategory !== 'all' && item.category !== ui.catalogCategory) return false;
   if (ui.catalogRarity !== 'all' && (item.affixPool?.length ? !band : item.rarity!==ui.catalogRarity)) return false;
   if (!query) return true;
   const rarity = RARITIES[item.rarity], fields = catalogFields(key,item);
   const limits=item.affixPool?.length?'候选词条上限 '+affixPoolText(item,{limits:true}):'';
   const keywords=item.affixPool?.includes('crossGuard')?'交叉减伤':'';
   const stats=item.cargoOnly?'':'主属性 '+equipmentEffect(resolveItem(key));
   return [item.name, keywords, stats, limits, item.description, item.synergy, categoryNames[item.category], rarity.label,
     rarity.name, item.affixPool?.length?ordinaryColors:'', fields.label, fields.effect, fields.note].join(' ').toLowerCase().includes(query);
 });

}

export function renderCatalogRows({ui,items=catalogEntries(ui)}){
 if(!items.length)return '<tr><td colspan="4" class="catalog-empty">没有符合条件的物品，换个名称、稀有度或分类试试。</td></tr>';
 return items.map(([key,d])=>{
   const fields = catalogFields(key,d);
   const band=d.affixPool?.length&&scoreRange(ui?.catalogRarity);
   const grade=band?{rarity:ui.catalogRarity}:key;
   return `<tr style="${rarityStyle(grade)}">
     <td><div class="catalog-name"><span class="catalog-art rarity-surface" style="${rarityStyle(grade)}">${moduleArt(key)}</span>
       <div><strong>${esc(d.name)}</strong><small>${esc(fields.label)}</small>${d.affixPool?.length&&!band?'<small class="rarity-badge">白至橙</small>':rarityBadge(grade)}</div></div>
       ${d.cargoOnly?'':`<p class="catalog-description">${esc(d.description)}</p>`}
       ${d.untradeable?'<small class="special-item-tag">赠送 · 不可出售</small>':d.rarity==='red'?`<small class="reserved-label">${key==='beam_red'?'最终目标奖励':'暂未开放获取'}</small>`:''}
       ${ui?.testMode?grantButtons(key,d,ui.catalogRarity):''}</td>
     <td><div class="catalog-footprint">${renderCatalogShape(d.shape)}<span>${d.shape.length} 格</span>${d.storageGroup?'<span>可专用收纳</span>':''}</div></td>
     <td class="catalog-effect">${d.cargoOnly?`<strong>${esc(fields.effect)}</strong>`:renderEquipmentStats(resolveItem(key),{showAffixes:false,compact:true})}</td>
     <td class="catalog-synergy">${esc(fields.note)}${renderAffixLimits(d)}</td></tr>`;
 }).join('');
}

export function renderCatalogTabs({ui}){return `${serviceReturn(ui)}<div class="map-view-tabs catalog-view-tabs" role="group" aria-label="图鉴类别">${[['equipment','装备'],['enemies','敌舰']].map(([tab,label])=>`<button data-action="catalog-tab" data-tab="${tab}" aria-pressed="${ui.catalogTab===tab}">${label}</button>`).join('')}</div>`;}

export function renderCatalogPage({ui}){
 if(ui.catalogTab==='enemies')return `${pageHead(ui,'ENEMY DATABASE','敌舰图鉴','',renderCatalogTabs({ui}))}<section class="panel enemy-catalog-panel" id="enemy-catalog">${renderEnemyGuide(ui.enemyRank,{embedded:true})}</section>`;
 const items=catalogEntries(ui);
 const categories=[['all','全部'],...Object.entries(categoryNames)].filter(([key])=>ui.testMode||key!=='hullPart');
 return `${pageHead(ui,'MODULE DATABASE','装备图鉴','',`${renderCatalogTabs({ui})}<span class="catalog-count">${visibleItems(ui).length}<small>种物品已收录</small></span>`)}<section class="panel catalog-panel"><div class="catalog-toolbar"><div class="catalog-categories">${categories.map(([key,label])=>`<button data-action="catalog-category" data-category="${key}" aria-pressed="${ui.catalogCategory===key}">${label}</button>`).join('')}</div><label class="catalog-search">${icon('scan',17)}<input id="catalog-search" type="search" placeholder="搜索名称、效果或港口" aria-label="搜索物品" value="${esc(ui.catalogQuery)}"></label></div><div class="rarity-filters" aria-label="按稀有度筛选"><button data-action="catalog-rarity" data-rarity="all" aria-pressed="${ui.catalogRarity==='all'}">全部稀有度</button>${Object.entries(RARITIES).map(([key,r])=>`<button data-action="catalog-rarity" data-rarity="${key}" aria-pressed="${ui.catalogRarity===key}" style="--rarity-color:${r.color};--rarity-bg:${r.bg}"><i></i>${r.label} · ${r.name}</button>`).join('')}<span id="catalog-result-count" role="status">${items.length} 件</span></div><div class="catalog-table-wrap"><table class="catalog-table"><thead><tr><th scope="col">物品 / 稀有度</th><th scope="col">占格形状</th><th scope="col">${ui.catalogCategory==='commodity'?'供应港口':'装配效果 / 供应'}</th><th scope="col">${ui.catalogCategory==='commodity'?'需求港口':'协同与词条 / 收购'}</th></tr></thead><tbody id="catalog-rows">${renderCatalogRows({ui,items})}</tbody></table></div></section>`;
}
