/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { backToYard } from '../../docking-ui.js';
import { SHIP_CONFIGURATIONS } from '../../ship-config.js';
import { resolveItem } from '../../equipment.js';
import { computeStats } from '../../ship-stats.js';
import { cargoShape as getShape, getCargoSize } from '../../cargo.js';
import { isCellAvailable } from '../../ship-layout.js';
import { getTradePrice, getCommodityMarkets } from '../../commerce.js';
import { icon, moduleArt, shipArt } from '../../art.js';
import { esc, fmt, pct, precise, currentNode, installed, pageHead, panelHead, button, contextHelp, rarityStyle, rarityBadge, MODE_NAMES, statIcons } from '../view-helpers.js';
import { itemDisplayName as itemName, itemRarity as rarityOf, itemStorageLabel, ITEM_CATEGORY_LABELS as categoryNames, ITEM_STAT_LABELS as statNames, AI_NAMES, weaponVolleyText, weaponPatternText } from '../../item-presentation.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { renderSlotGrid, renderSlotItem } from '../../slot-grid.js';
import { renderWeaponBindings } from '../../weapon-controls.js';
import { isWeaponDefinition } from '../../weapon-profiles.js';
import { previewLoadout, suggestedPlacement } from '../../loadout-preview.js';
import { getActiveContract } from '../../contracts.js';
import { renderContractTracker } from './contracts.js';
import { renderEncounterIntel } from './encounter-intel.js';
import { createSynergyView, synergyItemDecoration, renderSynergyConnections, renderSynergyDetails } from '../../synergy-view.js';

function deckHeading(title, glyph, used, total) {
 const fill = Math.min(100, used / total * 100);
 return `<header class="deck-heading">
   <h2>${icon(glyph,18)}${title}</h2>
   <span class="deck-capacity" aria-label="已占用 ${used} 格，共 ${total} 格"><b>${used}</b> / ${total} 格</span>
   <span class="deck-fill" aria-hidden="true" style="--fill:${fill}%"></span>
 </header>`;
}

function deckToolbar(state, stats, selected) {
 const links = stats.synergies;
 const summary = links.length ? new Set(links.flatMap(link => link.ids)).size+' 件模块已连通' : '无生效连接';
 let controls = '';
 if (selected) {
   const definition = resolveItem(selected), id = `data-module-id="${esc(selected.id)}"`;
   const transfer = installed(selected) ? button('store','收入货仓','cargo','subtle',id) :
     !state.encounter && !definition.cargoOnly ? button('refit-open','前往改造','upgrade','subtle',id) : '';
   controls = `<div class="deck-actions" role="group" aria-label="${esc(itemName(selected))}">
     ${button('rotate','<span>旋转</span>','rotate','subtle','aria-label="旋转"')}
     ${transfer}
     ${definition.protected ? '' : button('discard','丢弃','close','danger',id)}
   </div>`;
 }
 return `<div class="synergy-strip deck-toolbar">
   ${icon('bolt',18)}
   <div class="deck-summary"><strong>邻接协同 <b>${links.length}</b></strong><span>${selected ? esc(itemName(selected)) : summary}</span></div>
   ${contextHelp('hangar','协同说明')}${controls}
 </div>`;
}

export function renderHangar({state,ui,stats:st}){
 const cargo=state.items.filter(i=>!installed(i)),selected=state.items.find(i=>i.id===ui.selected),preparing=state.encounter?.phase==='preparation';
 const cargoSize=getCargoSize(state);
 const cargoUsed=cargo.reduce((count,item)=>count+getShape(item.type).length,0);
 const used=state.items.filter(installed).reduce((a,i)=>a+getShape(i.type,i.rotation).length,0);
 let total=0;for(let y=0;y<state.ship.gridHeight;y++)for(let x=0;x<state.ship.gridWidth;x++)if(isCellAvailable(state,x,y))total++;
 return `${pageHead(ui,'SHIP / COMPARTMENTS','舱室','',preparing?button('encounter-open','返回战斗准备','target','primary'):backToYard(ui)+button('nav','返回星图','map','primary','data-page="map"'))}${preparing?renderEncounterIntel(state.encounter,{compact:true}):''}
 <div class="hangar-layout"><section class="panel ship-panel"><div class="ship-identity"><span class="tag">${esc(SHIP_CONFIGURATIONS[state.ship.configuration||'balanced'].name)}构型</span></div><h2>${esc(state.ship.name)}<span>号</span></h2><div class="ship-visual"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="ship-axis"></div>${shipArt(state.ship)}</div><div class="hull-label"><span>船体</span><b>${fmt(state.hull)} <span>/ ${precise(st.maxHull)}</span></b></div><div class="progress-track"><i style="width:${Math.min(100,state.hull/st.maxHull*100)}%"></i></div><div class="ship-info"><span>状态</span><strong>${state.hull/st.maxHull>.6?'适航':'船体受损'}</strong></div><div class="ship-info"><span>驾驶核心</span><strong>${st.aiLevel?AI_NAMES[st.aiLevel]:'未接入'}</strong></div><div class="ship-info"><span>启用武器</span><strong>${st.weaponCount} / ${st.installedWeaponCount}</strong></div>${preparing?'':button('nav','维修 / 改装','upgrade','subtle wide','data-page="upgrade"')}${ui.lastBattleReport?button('battle-report','上次战斗统计','target','subtle wide'):''}</section>
 <section class="panel equipment-panel"><div class="bay-decks">
   <section class="bay-deck main-deck">
     ${deckHeading('主格仓','ship',used,total)}
     <div class="grid-surround">${renderInventoryGrid({state,ui,stats:st})}</div>
     ${deckToolbar(state,st,selected)}
   </section>
   <section class="bay-deck cargo-deck">
     ${deckHeading('货仓','cargo',cargoUsed,cargoSize.width*cargoSize.height)}
     <div class="cargo-grid-wrap" id="cargo-drop">${renderCargoGrid({items:cargo,...cargoSize,selectedId:ui.selected})}</div>
     <div class="cargo-deck-controls">${button('cargo-arrange','整理货仓','cargo','subtle')}${ui.contractPort===state.map.currentId&&!preparing?button('contracts','返回委托','trade','primary'):''}${contextHelp('cargo','货仓说明')}</div>
   </section>
 </div></section>
 <aside class="right-stack">${selected?renderItemDetail({state,ui,item:selected,stats:st}):renderStatsPanel({state,stats:st})}<section id="loadout-preview" class="panel loadout-preview" ${selected?'':'hidden'}>${selected?renderInitialPreview({state,ui,item:selected}):''}</section></aside></div>`;
}

export function renderInventoryGrid({state,ui,stats=computeStats(state)}){
 const columns=state.ship.gridWidth,rows=state.ship.gridHeight,synergy=createSynergyView(state,stats,ui.selected);
 const items=state.items.filter(installed).map(item=>{
  const def=resolveItem(item),decoration=synergyItemDecoration(synergy,item);
  return renderSlotItem({item,x:item.x,y:item.y,className:`grid-item ${def.mode==='off'?'module-off':''}`,selected:ui.selected===item.id,
   attributes:{'data-item':item.id,'data-inventory':'ship',...decoration.attributes},label:`${itemName(item)}，${rarityOf(item.type).label}，已安装，${MODE_NAMES[def.mode]}${decoration.label?'，'+decoration.label:''}`,
   after:`${decoration.marker}<span class="item-indicator mode-${def.mode}"></span>${def.mode==='off'||def.mode==='manual'?`<span class="hangar-mode-badge">${def.mode==='off'?'关':'手动'}</span>`:''}`});
 }).join('');
 const selected=state.items.find(i=>i.id===ui.selected&&installed(i));
 const corner=selected?[...getShape(selected.type,selected.rotation)].sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0]:null;
 const overlays=renderSynergyConnections(synergy,columns,rows)+(selected?`<button class="component-rotate grid-rotate" data-action="rotate" data-module-id="${esc(selected.id)}" style="grid-column:${selected.x+corner[0]+1};grid-row:${selected.y+corner[1]+1}" aria-label="旋转${esc(itemName(selected))}" title="旋转 90°">${icon('rotate',17)}</button>`:'');
 return renderSlotGrid({id:'ship-grid',columns,rows,label:'主格仓',className:'ship-grid',kind:'ship',cellClass:'grid-cell',cellTag:'button',cellLabel:'装配格',unavailable:(x,y)=>!isCellAvailable(state,x,y),items,overlays});
}

function energyBalanceMarkup(st){
 const balance=st.regen-st.fireEnergyPerSecond,deficit=balance<-.001;
 return `<div class="energy-budget ${deficit?'deficit':''}"><span>自动火力收支</span><b>${balance>=0?'+':''}${precise(balance)} / 秒</b><small>${deficit?st.energy>0?'连续开火约 '+Math.ceil(st.energy/-balance)+' 秒':'无储能容量':'持续供电'}</small></div>`;
}

export function renderStatsPanel({state,stats:st}){
 const beams=st.droneCount?`光束火力 · 含 ${st.droneCount} 架僚机`:statNames.beam;
 return `<section class="panel stats-panel">${panelHead('舰船属性','',contextHelp('defense','属性说明'))}<div class="power-summary"><span>单轮合计火力</span><strong>${fmt(st.beam+st.kinetic+st.missile)}<small>FP</small></strong></div><div class="weapon-summary"><span>启用 ${st.weaponCount} / ${st.installedWeaponCount}</span><b>自动耗能 ${precise(st.fireEnergyPerSecond)} / 秒</b></div><div class="stat-group"><h3>火力输出</h3>${statLine('beam',st.beam,'cyan',beams)}${statLine('kinetic',st.kinetic,'amber')}${statLine('missile',st.missile,'coral')}</div><div class="defense-summary">${[['shield','shieldReduction','护盾尚存时抵御光束'],['armor','armorReduction','耐久增加船体上限 · 抵御实弹'],['antiAir','antiAirReduction','处理量决定拦截频率 · 抵御制导']].map(([scale,reduction,note])=>`<div class="defense-readout"><div><span>${statNames[scale]}</span><b>${precise(st[scale])}</b></div><div><span>每次固定减伤</span><b>${precise(st[reduction])}</b></div></div>`).join('')}</div><div class="stat-group">${statLine('speed',st.speed)}</div><div class="energy-row">${icon('bolt',18)}<span>能量续航</span><strong>${precise(st.energy)}<small> +${precise(st.regen)}/s</small></strong></div>${energyBalanceMarkup(st)}<div class="ai-overview">${icon('cpu',18)}<span>驾驶智能</span><b>${AI_NAMES[st.aiLevel]||AI_NAMES[1]} · 火控 +${pct(st.aiDamageBonus)}%</b></div><div class="escape-row"><span>基础逃离概率</span><b>${pct(st.escapeChance)}%</b></div>${st.weapons?.length?`<details class="weapon-list"><summary>查看武器明细</summary><ul>${st.weapons.map(w=>`<li><b>${esc(itemName(state.items.find(i=>i.id===w.id)||{type:w.type}))}</b><span>${MODE_NAMES[w.mode]} · ${weaponVolleyText(w)} · ${precise(w.interval)}s</span></li>`).join('')}</ul></details>`:''}</section>`;}

function statLine(key,value,color='',label=statNames[key]||key){return `<div class="stat-line ${color}">${icon(statIcons[key]||'bolt',16)}<span>${label}</span><strong>${typeof value==='number'?(key==='aiDamageBonus'?pct(value)+'%':precise(value)):value}</strong></div>`;}

export function renderLoadoutPreview(result,label){
 if(!result?.ok)return `<h3>装配预览</h3><p class="preview-warning">${esc(result?.reason||'没有足够的连续空格，试试旋转装备或先卸下其他模块。')}</p>`;
 const fields=['maxHull','weaponCount','droneCount','beam','kinetic','missile','shield','shieldReduction','armor','armorReduction','antiAir','antiAirReduction','energy','regen','fireEnergyPerSecond','speed','aiLevel','aiDamageBonus','scanner','repair','escapeChance'];
 const changed=fields.filter(k=>Math.abs((result.after[k]||0)-(result.before[k]||0))>.001);
 const relevant=new Set(changed);
 for(const [c,r] of [['shield','shieldReduction'],['armor','armorReduction'],['antiAir','antiAirReduction']])if(relevant.has(c)||relevant.has(r)){relevant.add(c);relevant.add(r);}
 const down=['shieldReduction','armorReduction','antiAirReduction'].some(k=>result.after[k]<result.before[k]);
 const patterns=result.after.weapons.flatMap(weapon=>{
  const before=result.before.weapons.find(value=>value.id===weapon.id);
  if(!before||(!before.modifierFamilies?.length&&!weapon.modifierFamilies?.length))return [];
  if(weaponPatternText(before)===weaponPatternText(weapon)&&['damage','interval','energyCost','projectileCount'].every(key=>before[key]===weapon[key]))return [];
  return [`${itemName({type:weapon.type})}：${weaponPatternText(before)||'常规弹道'} → ${weaponPatternText(weapon)||'常规弹道'}`,
   `伤害：${weaponVolleyText(before)} → ${weaponVolleyText(weapon)}`,
   `冷却：${precise(before.interval)} → ${precise(weapon.interval)} 秒；整轮耗能：${precise(before.energyCost)} → ${precise(weapon.energyCost)}`];
 });
 return `<h3>${label}</h3>${result.remove?'':`<p>位置 ${result.x+1}, ${result.y+1}</p>`}<div class="preview-columns"><span>舰船属性</span><span>当前 / ${result.remove?'卸载后':'装配后'}</span></div><div class="preview-metrics">${fields.filter(k=>relevant.has(k)).map(k=>{const delta=result.after[k]-result.before[k],positive=k==='fireEnergyPerSecond'?delta<0:delta>0;return `<div class="preview-metric"><span>${statNames[k]||k}</span><i>${['escapeChance','aiDamageBonus'].includes(k)?precise(result.before[k]*100)+'%':precise(result.before[k])}</i><b class="${Math.abs(delta)<.001?'':positive?'increase':'decrease'}">${['escapeChance','aiDamageBonus'].includes(k)?precise(result.after[k]*100)+'%':precise(result.after[k])}</b></div>`;}).join('')||'<p>属性无变化</p>'}</div>${patterns.map(text=>`<p class="preview-caption">${esc(text)}</p>`).join('')}${down?'<p class="preview-note">固定减伤下降</p>':''}${result.after.maxHull>result.before.maxHull?'<p class="preview-caption">船体上限增加 · 当前耐久不变</p>':''}`;
}

export function renderInitialPreview({state,ui,item}){
 if(installed(item))return renderLoadoutPreview(previewLoadout(state,item.id,{remove:true}),'卸载效果预览');
 const definition=resolveItem(item);
 if(item.shipment){
   const job=getActiveContract(state);
   return job?`<h3>运输单</h3><div class="commodity-reference"><span>目的港</span><b>${esc(job.destination.name)}</b></div>
     <div class="commodity-reference"><span>签收报酬</span><b>${fmt(job.credits)}</b></div>`:'';
 }
 if(definition.category==='commodity'&&!state.encounter&&!definition.untradeable)return renderMarkets(state,item);
 if(definition.cargoOnly)return `<h3>${itemStorageLabel(item)}</h3><p>${esc(definition.description)}</p>`;
 const position=suggestedPlacement(state,item.id,ui.rotation);
 return renderLoadoutPreview(position?previewLoadout(state,item.id,position):{ok:false,reason:'可用空间不足'},'装配效果预览');
}

function renderMarkets(state,item) {
 const job=getActiveContract(state);
 const tracking=job?.kind==='purchase'&&job.type===item.type;
 const markets=getCommodityMarkets(state,item).filter(m=>m.hops>0).slice(0,3);
 const rows=markets.map(({node,hops,price})=>`
   <button class="cargo-quote" data-action="locate-market" data-node-id="${esc(node.id)}">
     <span>${esc(node.name)}<small>${hops} 跳</small></span>
     <b>${fmt(price)}</b>${icon('chevron',13)}
   </button>`).join('');
 return `<h3>本区其他港口 · 回收单价</h3>
   ${tracking?renderContractTracker(job,state):''}
   ${rows||'<p>暂无其他港口报价</p>'}`;
}

function renderShipment(state) {
 const job=getActiveContract(state);
 if(!job)return '';
 return `<div class="cargo-only-note">港口封存 · 委托货物</div>
   ${state.encounter?'':renderContractTracker(job,state)}`;
}

export function renderItemDetail({state,ui,item,stats=computeStats(state)}){const d=resolveItem(item),weapon=d.weapon?(installed(item)?stats.weapons.find(w=>w.id===item.id):null)||d.weapon:null,count=weapon?.projectileCount||1,pattern=weapon&&weaponPatternText(weapon,d.family);return `<section class="panel detail-panel">${panelHead(d.category==='material'?'材料详情':d.cargoOnly?'货物详情':'模块详情','',`<button class="icon-button" data-action="deselect" aria-label="关闭详情">${icon('close',17)}</button>`)}<div class="detail-art rarity-surface" style="${rarityStyle(item.type)}">${moduleArt(item.type)}</div>${rarityBadge(item.type)} <span class="tag">${categoryNames[d.category]}</span><h2>${esc(itemName(item))}</h2><button class="context-help" data-action="item-info" data-module-id="${esc(item.id)}">${icon('help',15)}<span>${d.category==='material'?'材料说明':d.cargoOnly?'货物说明':'装备说明'}</span></button>
 ${d.cargoOnly?'':renderModuleModeControls(item)}${renderWeaponBindings(state,item)}
 <div class="detail-stats">${Object.entries(d.stats||{}).filter(([k,v])=>v&&statNames[k]).map(([k,v])=>statLine(k,k==='aiLevel'?AI_NAMES[v]:weapon?.attackType===k?(weapon.damage??v):v,'',count>1&&weapon?.attackType===k?'每枚伤害':statNames[k])).join('')}${count>1?statLine('volley',weapon.damage*count,'','整轮伤害'):''}</div>${weapon?`<div class="detail-weapon-timing"><span>冷却<b>${precise(weapon.interval)} 秒</b></span><span>${count>1?'每轮耗能':'单发耗能'}<b>${precise(weapon.energyCost)}</b></span></div>${pattern?`<div class="detail-synergy">${icon('target',15)}<span>${pattern}</span></div>`:''}`:''}${item.shipment?renderShipment(state):d.cargoOnly?`<div class="cargo-only-note">${d.category==='material'?'改造材料 · 单格存储':'贸易货物 · 不可装配'}</div><div class="commodity-reference"><span>标准货值</span><b>${fmt(d.price)}</b></div>${currentNode(state).type==='station'?`<div class="commodity-reference"><span>本港回收价</span><b>${fmt(getTradePrice(state,item,'sell'))}</b></div>`:''}`:renderSynergyDetails(createSynergyView(state,stats,item.id),item.id)}<small class="detail-serial">序列号 ${esc(item.id)}${d.cargoOnly?'':' · 改造 '+(d.enhancementLevel||0)}</small><div class="detail-meta"><span>${d.cargoOnly?'货仓专用':getShape(item.type).length+' 格占用'}</span><span>${installed(item)?'已安装':'备用货仓'}${d.cargoOnly?'':' · '+ui.rotation*90+'°'}</span></div>${d.untradeable?'<span class="special-item-tag">特殊物品 · 不可出售</span>':''}</section>`;}

export function renderModuleModeControls(item){
 const d=resolveItem(item),modes=isWeaponDefinition(d)?['off','auto','manual']:['off','on'];
 return `<div class="hangar-module-controls"><div class="module-control-title"><h3>运行模式</h3>${contextHelp('modes')}</div><div class="bay-mode-controls" role="group" aria-label="${esc(d.name)}运行模式">${modes.map(mode=>`<button data-action="module-mode" data-module-id="${esc(item.id)}" data-mode="${mode}" aria-pressed="${mode===d.mode}">${MODE_NAMES[mode]}</button>`).join('')}</div></div>`;
}
