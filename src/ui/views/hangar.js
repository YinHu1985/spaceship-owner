/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { renderShipWindow, formatDps } from './ship-overview.js';
export { renderStatsPanel } from './ship-overview.js';
import { resolveItem } from '../../equipment.js';
import { SYSTEM_POWER_COSTS } from '../../system-models.js';
import { computeStats } from '../../ship-stats.js';
import { cargoShape as getShape, getCargoSize } from '../../cargo.js';
import { shipBaySize } from '../../ship-config.js';
import { expansionButton } from './bay-expansion.js';
import { getTradePrice, getCommodityMarkets } from '../../commerce.js';
import { COMMODITY_CATEGORIES } from '../../location-profiles.js';
import { icon, moduleArt } from '../../art.js';
import { esc, fmt, precise, currentNode, installed, button, contextHelp, rarityStyle, MODE_NAMES } from '../view-helpers.js';
import { itemDisplayName as itemName, refitHistory, itemStorageLabel, itemRarity, itemCategoryLabel, ITEM_STAT_LABELS as statNames, statValue, weaponVolleyText, weaponPatternText } from '../../item-presentation.js';
import { renderEquipmentStats } from './equipment-stats.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { renderSpecialStorage } from './special-storage.js';
import { renderInstalledGrid } from './installed-grid.js';
import { renderWeaponBindings } from '../../weapon-controls.js';
import { isWeaponDefinition } from '../../weapon-profiles.js';
import { previewLoadout, suggestedPlacement } from '../../loadout-preview.js';
import { getActiveContracts } from '../../contracts.js';
import { isKnownLocation, isLiveLocation } from '../../intel.js';
import { renderContractTracker } from './contracts.js';
import { createSynergyView, renderSynergyDetails } from '../../synergy-view.js';

function deckHeading(title, glyph, used, total, action='') {
 const fill = Math.min(100, used / total * 100);
 return `<header class="deck-heading">
   <h2>${icon(glyph,18)}${title}</h2>
   <span class="deck-capacity" aria-label="已占用 ${used} 格，共 ${total} 格"><b>${used}</b> / ${total} 格</span>
   ${action}
   <span class="deck-fill" aria-hidden="true" style="--fill:${fill}%"></span>
 </header>`;
}

function deckToolbar(state, stats, selected) {
 const links = stats.synergies;
 const summary = links.length ? new Set(links.flatMap(link => link.ids)).size+' 件模块已连通' : '无生效连接';
 let controls = '';
 const definition = selected && resolveItem(selected);
 if (selected && !definition.storageGroup) {
   const id = `data-module-id="${esc(selected.id)}"`;
   const transfer = installed(selected) ? button('store','收入货仓','cargo','subtle',id) :
     !state.encounter && !definition.cargoOnly ? button('refit-open','前往改造','upgrade','subtle',id) : '';
   controls = `<div class="deck-actions" role="group" aria-label="${esc(itemName(selected))}">
     ${button('rotate','<span>旋转</span>','rotate','subtle','aria-label="旋转"')}
     ${transfer}
   </div>`;
 }
 return `<div class="synergy-strip deck-toolbar">
   ${icon('bolt',18)}
   <div class="deck-summary"><strong>邻接协同 <b>${links.length}</b></strong><span>${selected ? esc(itemName(selected)) : summary}</span></div>
   ${contextHelp('hangar','协同说明')}${controls}
 </div>`;
}

export function renderHangar({state,campaign=state,ui,stats:st}){
 const cargo=state.items.filter(i=>!installed(i)),selected=state.items.find(i=>i.id===ui.selected),preparing=state.encounter?.phase==='preparation';
 const cargoSize=getCargoSize(state);
 const cargoUsed=cargo.reduce((count,item)=>count+getShape(item.type).length,0);
 const used=state.items.filter(installed).reduce((a,i)=>a+getShape(i.type,i.rotation).length,0);
 const total=shipBaySize(state.ship).usable;
 const expanded=ui.hangarInspect===(selected?.id??'ship');
 const cancelSwap=selected&&ui.clickSwapId===selected.id
   ?button('deselect','取消<span>替换</span>','','subtle cancel-swap','aria-label="取消替换"'):'';
 const inspect=`<button type="button" class="hangar-inspect" hidden data-action="hangar-inspect" aria-expanded="${expanded}">${expanded?'返回舱格':selected?'物品详情':'舰船属性'}</button>`;
 const decks=`
 <section class="panel equipment-panel"><div class="bay-decks">
   <section class="bay-deck main-deck">
     ${deckHeading('主格仓','ship',used,total,expansionButton(state,'grid')+inspect)}
     <div class="grid-surround">${renderInventoryGrid({state,ui,stats:st})}</div>
     ${deckToolbar(state,st,selected)}
   </section>
   <section class="bay-deck cargo-deck">
     ${deckHeading('货仓','cargo',cargoUsed,cargoSize.width*cargoSize.height,cancelSwap+expansionButton(state,'cargo'))}
     <div class="cargo-grid-wrap" id="cargo-drop">${renderCargoGrid({items:cargo,...cargoSize,selectedId:ui.selected})}${renderSpecialStorage(state,ui)}</div>
     <div class="cargo-deck-controls">
       <label class="hangar-pan" hidden><input type="checkbox" aria-label="平移两仓格盘"><span>平移</span></label>
       ${button('cargo-arrange','整理货仓','cargo','subtle')}${ui.contractPort===state.map.currentId&&!preparing?button('contracts','返回委托','trade','primary'):''}${contextHelp('cargo','货仓说明')}
     </div>
   </section>
 </div></section>`;
 const details=`<div class="item-inspector">
   ${selected?renderItemDetail({state,ui,item:selected,stats:st}):''}
   <section id="loadout-preview" class="panel loadout-preview" ${selected?'':'hidden'}>${selected?renderInitialPreview({state,ui,item:selected}):''}</section>
 </div>`;
 return renderShipWindow({state,campaign,ui,stats:st},decks,details);
}

export function renderInventoryGrid({state,ui,stats}){
 return renderInstalledGrid({state,stats,selectedId:ui.selected});
}

const energyCosts = new Set(['totalEnergyPerSecond','fireEnergyPerSecond',...SYSTEM_POWER_COSTS]);

function previewValue(key,value){
 if(key.endsWith('Dps'))return formatDps(value);
 return key==='escapeChance'?precise(value*100)+'%':statValue(key,value);
}

function weaponChange(before,after){
 const a=precise(before),b=precise(after);
 return a!==b?`${a} → ${b}`:`${Number(before.toFixed(5))} → ${Number(after.toFixed(5))}`;
}

export function renderLoadoutPreview(result,label){
 if(!result?.ok)return `<h3>装配预览</h3><p class="preview-warning">${esc(result?.reason||'没有足够的连续空格，试试旋转装备或先卸下其他模块。')}</p>`;
 const fields=['totalDps','beamDps','kineticDps','missileDps',...energyCosts,'regen','energy','maxHull','weaponCount','droneCount','beam','kinetic','missile','shield','shieldReduction','shieldKineticReduction','shieldRegen','shieldDelayCut','armor','armorReduction','armorBeamReduction','collisionReduction','interceptDps','interceptRange','antiAir','antiAirReduction','speed','aiLevel','aiDamageBonus','scanner','repair','escapeChance'];
 const changed=fields.filter(k=>Math.abs((result.after[k]||0)-(result.before[k]||0))>(energyCosts.has(k)?0:.001));
 const relevant=new Set(changed);
 for(const [c,r] of [['shield','shieldReduction'],['armor','armorReduction'],['antiAir','antiAirReduction']])if(relevant.has(c)||relevant.has(r)){relevant.add(c);relevant.add(r);}
 const down=['shieldReduction','shieldKineticReduction','armorBeamReduction','armorReduction','antiAirReduction'].some(k=>result.after[k]<result.before[k]);
 const patterns=result.after.weapons.flatMap(weapon=>{
  const before=result.before.weapons.find(value=>value.id===weapon.id);
  if(!before)return [];
  const changes=[],from=weaponPatternText(before),to=weaponPatternText(weapon);
  if(from!==to)changes.push(`${from||'常规弹道'} → ${to||'常规弹道'}`);
  // Range and guidance bonuses can change a weapon without moving ship DPS.
  for(const [key,name,scale=1] of [['range','射程'],['projectileSpeed','弹速'],['turnRate','转速（度/秒）',180/Math.PI],['droneSpeed','僚机移速']]){
   if(before[key]!==weapon[key])changes.push(`${name} ${weaponChange(before[key]*scale,weapon[key]*scale)}`);
  }
  const mounted=before.modifierFamilies?.length||weapon.modifierFamilies?.length;
  if(mounted&&(before.damage!==weapon.damage||before.projectileCount!==weapon.projectileCount))changes.push(`伤害 ${weaponVolleyText(before)} → ${weaponVolleyText(weapon)}`);
  if(before.interval!==weapon.interval)changes.push(`冷却 ${weaponChange(before.interval,weapon.interval)} 秒`);
  if(before.energyCost!==weapon.energyCost)changes.push(`整轮耗能 ${weaponChange(before.energyCost,weapon.energyCost)}`);
  return changes.length?[`${itemName({type:weapon.type})} · ${changes.join(' · ')}`]:[];
 });
 const metrics=fields.filter(key=>relevant.has(key)).map(key=>{
  const from=result.before[key],to=result.after[key],delta=to-from;
  const positive=energyCosts.has(key)?delta<0:delta>0;
  const tone=!changed.includes(key)?'':positive?'increase':'decrease';
  const name=key==='interceptRange'?'最大拦截半径':key==='interceptEnergyCost'?'近防平均单发耗能':statNames[key]||key;
  return `<div class="preview-metric"><span>${name}</span><i>${previewValue(key,from)}</i><b class="${tone}">${previewValue(key,to)}</b></div>`;
 }).join('');
 return `<h3>${label}</h3>${result.remove?'':`<p>位置 ${result.x+1}, ${result.y+1}</p>`}<div class="preview-columns"><span>舰船属性</span><span>当前 / ${result.remove?'卸载后':'装配后'}</span></div><div class="preview-metrics">${metrics||(patterns.length?'':'<p>属性无变化</p>')}</div>${patterns.map(text=>`<p class="preview-caption">${esc(text)}</p>`).join('')}${down?'<p class="preview-note">固定减伤下降</p>':''}${result.after.maxHull>result.before.maxHull?'<p class="preview-caption">船体上限增加 · 耐久自动补满</p>':''}`;
}

export function renderInitialPreview({state,ui,item}){
 if(installed(item))return renderLoadoutPreview(previewLoadout(state,item.id,{remove:true}),'卸载效果预览');
 const definition=resolveItem(item);
 if(item.shipment){
   const job=getActiveContracts(state).find(job=>job.parcelId===item.id);
   return job?`<h3>运输单</h3><div class="commodity-reference"><span>目的港</span><b>${esc(job.target.name)}</b></div>
     <div class="commodity-reference"><span>签收报酬</span><b>${fmt(job.credits)}</b></div>`:'';
 }
 if(definition.category==='commodity'&&!state.encounter&&!definition.untradeable)return renderMarkets(state,item);
 if(definition.cargoOnly)return `<h3>${itemStorageLabel(item)}</h3><p>${esc(definition.description)}</p>`;
 const position=suggestedPlacement(state,item.id,ui.rotation);
 return renderLoadoutPreview(position?previewLoadout(state,item.id,position):{ok:false,reason:'可用空间不足'},'装配效果预览');
}

function renderMarkets(state,item) {
 const tracking=getActiveContracts(state).find(job=>job.kind==='purchase'&&job.type===item.type);
 const markets=getCommodityMarkets(state,item).filter(m=>m.hops>0 && isKnownLocation(state,m.node)).slice(0,3);
 const rows=markets.map(({node,hops,price})=>`
   <button class="cargo-quote" data-action="locate-market" data-node-id="${esc(node.id)}">
     <span>${esc(node.name)}<small>${hops} 周${isLiveLocation(state,node)?'':' · 视野外'}</small></span>
     <b>${fmt(price)}</b>${icon('chevron',13)}
   </button>`).join('');
 return `<h3>本区其他港口 · 回收单价</h3>
   ${tracking?renderContractTracker(tracking,state):''}
   ${rows||'<p>暂无其他港口报价</p>'}`;
}

function renderShipment(state,item) {
 const job=getActiveContracts(state).find(job=>job.parcelId===item.id);
 if(!job)return '';
 return `<div class="cargo-only-note">港口封存 · 委托货物</div>
   ${state.encounter?'':renderContractTracker(job,state)}`;
}

export function renderItemDetail({state,ui,item,stats=computeStats(state)}){
 const d=resolveItem(item);
 const quality=itemRarity(d),helpLabel=d.category==='material'?'材料说明':d.cargoOnly?'货物说明':'装备说明';
 return `<section class="panel detail-panel" aria-label="${d.category==='material'?'材料详情':d.cargoOnly?'货物详情':'模块详情'}">
 <header class="tooltip-title detail-heading" style="${rarityStyle(d)}">
   ${moduleArt(item.type)}
   <div><h2><strong>${esc(itemName(item))}</strong></h2><small><b>${quality.label} · ${quality.name}</b> · ${itemCategoryLabel(d,{compact:true})}</small></div>
   <button class="context-help" data-action="item-info" data-module-id="${esc(item.id)}" aria-label="${helpLabel}" data-hint="${helpLabel}">${icon('help',15)}</button>
   <button class="icon-button" data-action="deselect" aria-label="关闭详情" data-hint="关闭详情">${icon('close',17)}</button>
 </header>
 ${d.cargoOnly?'':renderEquipmentStats(d,{state:installed(item)?state:null})}
 ${d.cargoOnly?'':renderModuleModeControls(item)}${renderWeaponBindings(state,item)}
 ${d.cargoOnly?'':'<p class="gear-design">基础特性 · '+esc(d.description)+'</p>'}
 ${item.shipment?renderShipment(state,item):d.hullPart?'<div class="cargo-only-note">舰船零件 · 可专用收纳 · 不可出售</div>':d.cargoOnly?`<div class="cargo-only-note">${d.storageGroup?esc(d.storageGroup)+' · 可专用收纳 · 同类堆叠':esc(COMMODITY_CATEGORIES[d.commodityCategory].name)+' · '+d.shape.length+' 格'}</div><div class="commodity-reference"><span>标准货值</span><b>${fmt(d.price*(d.quantity??1))}</b></div>${currentNode(state).type==='station'?`<div class="commodity-reference"><span>本港回收价</span><b>${fmt(getTradePrice(state,item,'sell'))}</b></div>`:''}`:renderSynergyDetails(createSynergyView(state,stats,item.id),item.id)}
 <small class="detail-serial">序列号 ${esc(item.id)}${esc(refitHistory(d))}</small><div class="detail-meta"><span>${d.cargoOnly&&!d.storageGroup?'货仓专用':getShape(item.type).length+' 格占用'}</span><span>${installed(item)?'已安装':'备用货仓'}${d.cargoOnly?'':' · '+ui.rotation*90+'°'}</span></div>${d.untradeable?'<span class="special-item-tag">特殊物品 · 不可出售</span>':''}</section>`;}

export function renderModuleModeControls(item){
 const d=resolveItem(item),modes=isWeaponDefinition(d)?['off','auto','manual']:['off','on'];
 return `<div class="hangar-module-controls"><div class="module-control-title"><h3>运行模式</h3>${contextHelp('modes')}</div><div class="bay-mode-controls" role="group" aria-label="${esc(d.name)}运行模式">${modes.map(mode=>`<button data-action="module-mode" data-module-id="${esc(item.id)}" data-mode="${mode}" aria-pressed="${mode===d.mode}">${MODE_NAMES[mode]}</button>`).join('')}</div></div>`;
}
