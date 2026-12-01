import * as G from './game.js';
import { icon, moduleArt, shipArt, npcPortrait } from './art.js';
import { getCommercialNpcs, getNpc } from './npcs.js';
import { renderNpcDialogue } from './npc-dialogue.js';
import { renderDocking } from './docking-ui.js';
import { startCombat } from './combat.js';
import { renderStarMap, renderMapLegend, animateMapHop, centerStarMapNode } from './star-map.js';
import { findRoute, createRouteNavigator } from './navigation.js';
import { createGameAudio } from './audio.js';
import { renderAudioSettings } from './audio-ui.js';
import { createFlightSettings } from './flight-settings.js';
import { DEFAULT_SHIP_IDENTITY, SHIP_COLORS, normalizeShipIdentity, randomShipName } from './player-art.js';
import { configurationDimensions } from './ship-config.js';
import { renderSectorMap, renderSectorRegion } from './sector-map.js';
import { getCelestialBody, renderCelestialBody } from './celestial-art.js';
import { createMapPreferences, renderMapControls, updateMapControls, setupMapViewport, MAP_DISPLAY_PRESETS, MAP_ZOOM_LIMITS } from './map-view.js';
import { getSectorInfo, getGateAccess, getSectorCount, getCampaignConfig, getLocationInfo, normalizeCampaignConfig, MAP_SIZE_OPTIONS, DEFAULT_CAMPAIGN_CONFIG } from './campaign.js';
import { renderMainMenu, renderNewGame, renderDifficultyPreview, campaignSummary, FINAL_STORY } from './main-menu.js';
import { previewLoadout, suggestedPlacement } from './loadout-preview.js';
import { renderBattleBay } from './battle-bay.js';
import { renderWeaponBindings, renderWeaponHotbar, weaponKey } from './weapon-controls.js';
import { renderHelpContent } from './ui-help.js';
import { getEnemyRank } from './enemy-types.js';
import { renderEnemyGuide } from './enemy-guide.js';
import { renderCargoGrid, renderLootChoices } from './cargo-ui.js';
import { renderSlotGrid, renderSlotItem, renderSlotItemContents, renderSlotFootprint } from './slot-grid.js';
import { renderShipConfigurations } from './ship-config-ui.js';
import { gridPoint, pointerToCell, grabOffset, dragPlacement, occupiedCell, rotateGrab } from './grid-pointer.js';

const loadedGame=G.loadGame();
let hasSave=!!loadedGame;
let state = loadedGame || G.createGame();
const ui = { screen:'menu',newConfig:{...DEFAULT_CAMPAIGN_CONFIG},newShip:{...DEFAULT_SHIP_IDENTITY}, page: 'hangar', selected: null, grab: null, lootSelected: null, income: null, discardId: null, discardReturn: false, battleSelected: null, rotation: 0, node: state.map.currentId, mapView: 'local', sector: state.sector, npcId: null, buy: [], sell: [], modal: null, quality: readQuality(), autoPreferred: true, battleSpeed: 1, catalogTab: 'equipment', catalogCategory: 'all', catalogRarity: 'all', catalogQuery: '', enemyRank: 0 };
let combat = null, battleHud = null, toastTimer, saveNotice = true;
let combatStats=null,modalReturnFocus=null;
let pointerDrag=null,ignoreClickUntil=0,previewKey='',suppressedPointer=null,rotationPressPointer=null;
const gameAudio=createGameAudio();
const flightSettings=createFlightSettings();
const mapPreferences=createMapPreferences();
let mapCamera=null;
let travelState={active:false,routeIds:[],hopping:false};
const routeNavigator=createRouteNavigator({
 getState:()=>state,
 animateStep:({fromId,toId,map,signal})=>{gameAudio.play('travel');return animateMapHop($('#galaxy'),map,fromId,toId,{duration:700,signal});},
 moveStep:id=>{const result=G.moveTo(state,id);act(result,{quiet:true});ui.buy=[];ui.sell=[];return result;},
 onChange:snapshot=>{
  const sameHop=travelState.hopping&&snapshot.hopping&&travelState.fromId===snapshot.fromId&&travelState.toId===snapshot.toId;
  travelState=snapshot;
  if(sameHop){updateTravelStatus();return;}
  render();if(travelState.active)centerMapNode(travelState.toId||state.map.currentId);
 },
 onStop:({reason,result})=>{
  if(reason==='cancelled')notify('自动航行已取消。');
  else if(['error','interrupted','state-changed'].includes(reason))notify('航行已中断，请重新选择目的地。',true);
  else if(result?.ok&&!ui.modal)notify(result.message);
 },
});
const $ = s => document.querySelector(s);
function readQuality(){try{return localStorage.getItem('frontier-quality')||'high';}catch{return 'high';}}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
const pct = n => Math.round(n * 100);
const precise = n => Number((Number(n)||0).toFixed(2)).toLocaleString('zh-CN');
const itemName = item => `${G.resolveItem(item).name}${item.upgradeLevel>0?' +'+item.upgradeLevel:''}`;
const currentNode = () => state.map.nodes.find(n => n.id === state.map.currentId);
const installed = i => Number.isInteger(i.x) && Number.isInteger(i.y);
const inventoryItem = id => state.items.find(i=>i.id===id)||(state.pendingLoot||[]).find(i=>i.id===id);
const selectedItem = () => inventoryItem(ui.lootSelected||ui.selected);
const isLootItem = item => (state.pendingLoot||[]).some(i=>i.id===item?.id);
const inventoryOpen = () => ui.modal==='loot-modal'||(ui.screen==='game'&&!ui.modal&&ui.page==='hangar');
function incomeSnapshot(){return {credits:state.credits,scrap:state.scrap,fuel:state.fuel,ids:new Set([...state.items,...(state.pendingLoot||[])].map(i=>i.id))};}
let incomeBaseline=incomeSnapshot();
const categoryNames = {weapon:'武装系统',energy:'能源系统',defense:'防御系统',engine:'动力系统',utility:'辅助系统',ai:'驾驶智能',commodity:'贸易货物'};
const typeNames = { station:'贸易空间站', combat:'敌对巡逻区', salvage:'残骸打捞场', anomaly:'异常信号', gate:'星际跃迁门' };
const statNames = {beam:'光束火力',kinetic:'实弹火力',missile:'导弹 / 无人机',energy:'电池容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'防空处理量',shieldReduction:'护盾固定减伤',armorReduction:'装甲固定减伤',antiAirReduction:'防空固定减伤',maxHull:'船体上限',weaponCount:'独立武器数',fireEnergyPerSecond:'自动火力耗能 / 秒',escapeChance:'逃离概率',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶规划等级',aiDamageBonus:'火控伤害加成'};
const statIcons = {beam:'beam',kinetic:'target',missile:'missile',energy:'bolt',regen:'bolt',shield:'shield',armor:'armor',antiAir:'target',speed:'engine',scanner:'scan',repair:'upgrade',aiLevel:'cpu',shieldReduction:'shield',armorReduction:'armor',antiAirReduction:'target',maxHull:'ship',weaponCount:'target',fireEnergyPerSecond:'bolt'};
const MODE_NAMES={off:'关闭',on:'启动',auto:'自动发射',manual:'手动发射'};
const AI_NAMES=['基础驾驶','基础驾驶','战术规避','预测规划'];
function notify(text, bad = false) { if(bad)gameAudio.play('error');const el=$('#toast-root'); el.innerHTML=`${icon(bad?'close':'check',18)}<span>${esc(text)}</span>`; el.className=`visible ${bad?'bad':''}`; clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.className='',3600); }
function persist() { hasSave=true;incomeBaseline=incomeSnapshot();try { const r=G.saveGame(state); if(r===false || r?.ok===false) throw new Error(); } catch { if(saveNotice) notify('浏览器存储不可用，请在设置中导出存档。',true); saveNotice=false; } }
function act(result, {quiet=false}={}) {
 if(result.ok){
  const gains=Object.fromEntries(['credits','scrap','fuel'].map(key=>[key,Math.max(0,result.income?.[key]??(state[key]-incomeBaseline[key]))])),items=[...state.items,...(state.pendingLoot||[])].filter(i=>!incomeBaseline.ids.has(i.id));
  if(Object.values(gains).some(Boolean)||items.length)ui.income={message:result.message,gains,items:items.map(i=>({...i}))};
  persist();
 }
 if(!result.ok||(!quiet&&!ui.income))notify(result.message||(result.ok?'操作完成':'操作失败'),!result.ok);
 return result.ok;
}
function navigate(page) { if(combat) return notify('战斗进行中，请先完成战斗或从暂停菜单撤离。',true);stopNavigation('navigation'); ui.page=page; if(page!=='trade')ui.npcId=null; ui.selected=null; ui.buy=[];ui.sell=[];render();if(page==='map')centerMapNode();window.scrollTo(0,0); }
function resource(name,value,label){return `<div class="resource">${icon(name,18)}<div><span>${label}</span><strong>${value}</strong></div></div>`;}
function render() {
  if(ui.screen!=='game'){
    mapCamera?.destroy();mapCamera=null;
    $('#app').hidden=true;$('#app').inert=true;$('#title-root').hidden=false;
    $('#title-root').innerHTML=ui.screen==='new'?renderNewGame(ui.newConfig,ui.newShip):renderMainMenu(hasSave?state:null,{battlePaused:!!combat});
    gameAudio.setScene('ambient');gameAudio.setPaused(false);return;
  }
  $('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=!!ui.modal;
  const scrollPositions=['.equipment-panel','.exchange-grid-wrap','.slot-grid-scroll','.starmap-viewport','.sector-map-viewport'].map(selector=>({selector,positions:[...document.querySelectorAll(selector)].map(n=>({top:n.scrollTop,left:n.scrollLeft}))}));
  mapCamera?.destroy();mapCamera=null;
  // Rebuilding the panel invalidates any pending pointer target.
  if(pointerDrag){const d=pointerDrag;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();}
  previewKey='';
  document.getElementById('item-tooltip')?.remove();
  if(ui.page==='trade'&&!getNpc(state,ui.npcId)){ui.page='commercial';ui.npcId=null;ui.buy=[];ui.sell=[];}
  const node=currentNode(),st=G.computeStats(state),inBattle=ui.page==='battle';
  gameAudio.setScene(inBattle?'battle':'ambient');if(!inBattle)gameAudio.setPaused(false);
  $('#app').innerHTML=`<div class="app-shell game-shell page-${ui.page}"><div class="main-shell">
    <header class="topbar"><div class="brand">${icon('ship',24)}<div><strong>边境漫游者</strong><small>FRONTIER DRIFTER</small></div></div><div class="top-location"><span class="signal-dot"></span><b>${esc(node.name)}</b><span class="muted">${typeNames[node.type]}</span></div><div class="resources">${resource('credits',fmt(state.credits),'信用点')}${resource('scrap',fmt(state.scrap),'合金')}${resource('fuel',`${state.fuel}<em> / ${state.maxFuel||12}</em>`,'燃料')}</div><div class="captain"><span>航行日 <b>${state.day}</b></span></div><div class="header-actions"><button class="icon-button" data-action="main-menu" aria-label="返回主菜单" title="返回主菜单">${icon('home',19)}</button><button class="icon-button" data-action="help" aria-label="游戏说明" title="游戏说明">${icon('help',19)}</button><button class="icon-button" data-action="settings" aria-label="设置" title="设置">${icon('settings',19)}</button></div></header>
    <nav class="game-nav" aria-label="游戏菜单">${[['hangar','cargo','舱室'],['map','map','星图'],['commercial','home','停泊'],['upgrade','ship','舰船'],['catalog','catalog','图鉴']].map(([page,i,label],index)=>`<button class="game-nav-item ${(ui.page===page||(page==='commercial'&&ui.page==='trade'))?'active':''}" data-action="nav" data-page="${page}" ${inBattle?'disabled':''} ${ui.page===page?'aria-current="page"':''}><small class="nav-shortcut">0${index+1}</small>${icon(i,18)}<span>${label}</span></button>`).join('')}<span class="game-nav-status"><i class="signal-dot"></i>${inBattle?'交战中':node.type==='station'?'已停靠':'航行中'}</span></nav>
    <main class="content ${inBattle?'combat-content':''}">${ui.page==='hangar'?hangar(st):ui.page==='map'?mapPage(st):ui.page==='commercial'?commercialPage():ui.page==='trade'?tradePage():ui.page==='upgrade'?upgradePage(st):ui.page==='catalog'?catalogPage():battlePage(st)}</main>
    <footer class="statusbar"><span><i class="signal-dot"></i>${esc(state.ship.name)}号 · ${inBattle?'战斗遥测':'舰载系统'}</span><span>星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span><span>${icon('save',12)} 本地存档 <b>v0.6</b></span></footer>
  </div></div>`;
  if(ui.page==='map')bindMap();
  for(const {selector,positions}of scrollPositions)document.querySelectorAll(selector).forEach((n,i)=>{n.scrollTop=positions[i]?.top||0;n.scrollLeft=positions[i]?.left||0;});
  mapCamera?.refreshAnnotations();
  if(ui.page==='hangar')bindGrid();if(ui.page==='catalog')bindCatalog();
  if(!combat&&!ui.modal){if(ui.income)openIncome();else if(state.encounter&&ui.page!=='battle')openEncounter();else if(state.pendingLoot?.length)openLootDialog();}
}

function contextHelp(topic,label='说明'){return `<button class="context-help" data-action="context-help" data-topic="${topic}" aria-label="${label}">${icon('help',15)}<span>${label}</span></button>`;}
function pageHead(eyebrow,title,_subtitle,action=''){const topic=ui.page==='catalog'&&ui.catalogTab==='enemies'?'enemy-rules':ui.page==='map'&&ui.mapView==='sectors'?'sectors':{commercial:'trade'}[ui.page]||ui.page;return `<div class="page-heading"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div><div class="page-actions">${action}${contextHelp(topic)}</div></div>`;}

function panelHead(title,sub='',right=''){return `<div class="panel-heading"><div><h2>${title}</h2>${sub?`<span>${sub}</span>`:''}</div>${right}</div>`;}
function button(action,label,ico='',cls='',extra=''){return `<button class="btn ${cls}" data-action="${action}" ${extra}>${ico?icon(ico,17):''}${label}</button>`;}
function hangar(st){
 const cargo=state.items.filter(i=>!installed(i)),selected=state.items.find(i=>i.id===ui.selected);
 const used=state.items.filter(installed).reduce((a,i)=>a+G.getShape(i.type,i.rotation).length,0);
 let total=0;for(let y=0;y<state.ship.gridHeight;y++)for(let x=0;x<state.ship.gridWidth;x++)if(G.isCellAvailable(state,x,y))total++;
 return `${pageHead('SHIP / COMPARTMENTS','舱室','',button('nav','出航','map','primary','data-page="map"'))}
 <div class="hangar-layout"><section class="panel ship-panel"><div class="ship-identity"><span class="tag">${esc(G.SHIP_CONFIGURATIONS[state.ship.configuration||'balanced'].name)}构型</span><span class="mono muted">PF-07</span></div><h2>${esc(state.ship.name)}<span>号</span></h2><div class="ship-visual"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="ship-axis"></div>${shipArt(state.ship)}<span class="scan-label">PF-07 / ${state.items.filter(installed).length} MODULES</span></div><div class="hull-label"><span>船体</span><b>${fmt(state.hull)} <span>/ ${precise(st.maxHull)}</span></b></div><div class="progress-track"><i style="width:${Math.min(100,state.hull/st.maxHull*100)}%"></i></div><div class="ship-info"><span>状态</span><strong>${state.hull/st.maxHull>.6?'适航':'船体受损'}</strong></div><div class="ship-info"><span>驾驶核心</span><strong>${st.aiLevel?AI_NAMES[st.aiLevel]:'未接入'}</strong></div><div class="ship-info"><span>启用武器</span><strong>${st.weaponCount} / ${st.installedWeaponCount}</strong></div>${button('nav','维修 / 改装','upgrade','subtle wide','data-page="upgrade"')}</section>
 <section class="panel equipment-panel">${panelHead('主格仓','',`<span class="capacity mono">${used}<span> / ${total} 格</span></span>`)}<div class="equipment-toolbar"><div class="legend"><span><i class="legend-square teal"></i>已安装</span><span><i class="legend-square"></i>空槽</span></div><span class="grid-size">${state.ship.gridWidth} × ${state.ship.gridHeight}</span></div><div class="grid-surround"><span class="grid-coordinates">BAY 01</span>${inventoryGrid()}<div class="grid-hint">${selected?`${icon(G.resolveItem(selected).cargoOnly?'cargo':'target',14)} ${esc(itemName(selected))} · ${G.resolveItem(selected).cargoOnly?'贸易货物':ui.rotation*90+'°'}`:'未选择模块'}</div></div><div class="synergy-strip">${icon('bolt',18)}<div><strong>邻接协同 <b>${st.synergies.length}</b></strong><span>${st.synergies.length?esc(st.synergies.map(a=>a.name).join(' · ')):'无'}</span></div>${contextHelp('hangar','协同说明')}</div><div class="cargo-heading"><h3>${icon('cargo',17)}货仓 <span>${cargo.length} 件 · ${cargo.reduce((n,i)=>n+G.getShape(i.type).length,0)} / ${G.getCargoSize(state).width*G.getCargoSize(state).height} 格</span></h3><div>${button('cargo-arrange','整理','','text-button')}${contextHelp('cargo','货仓说明')}</div></div><div class="cargo-grid-wrap" id="cargo-drop">${renderCargoGrid({items:cargo,...G.getCargoSize(state),selectedId:ui.selected})}</div></section>
 <aside class="right-stack">${selected?itemDetail(selected):statsPanel(st)}<section id="loadout-preview" class="panel loadout-preview" ${selected?'':'hidden'}>${selected?initialPreviewMarkup(selected):''}</section></aside></div>`;
}

function inventoryGrid(){
 const columns=state.ship.gridWidth,rows=state.ship.gridHeight;
 const items=state.items.filter(installed).map(item=>{
  const def=G.resolveItem(item);
  return renderSlotItem({item,x:item.x,y:item.y,className:`grid-item ${def.mode==='off'?'module-off':''}`,selected:ui.selected===item.id,
   attributes:{'data-item':item.id,'data-inventory':'ship'},label:`${itemName(item)}，${rarityOf(item.type).label}，已安装，${MODE_NAMES[def.mode]}`,
   after:`<span class="item-indicator mode-${def.mode}"></span>${def.mode==='off'||def.mode==='manual'?`<span class="hangar-mode-badge">${def.mode==='off'?'关':'手动'}</span>`:''}`});
 }).join('');
 const selected=state.items.find(i=>i.id===ui.selected&&installed(i));
 const corner=selected?[...G.getShape(selected.type,selected.rotation)].sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0]:null;
 const overlays=selected?`<button class="component-rotate grid-rotate" data-action="rotate" data-module-id="${selected.id}" style="grid-column:${selected.x+corner[0]+1};grid-row:${selected.y+corner[1]+1}" aria-label="旋转${esc(itemName(selected))}" title="旋转 90°">${icon('rotate',17)}</button>`:'';
 return renderSlotGrid({id:'ship-grid',columns,rows,label:'主格仓',className:'ship-grid',kind:'ship',cellClass:'grid-cell',cellTag:'button',cellLabel:'装配格',unavailable:(x,y)=>!G.isCellAvailable(state,x,y),items,overlays});
}
function statsPanel(st){return `<section class="panel stats-panel">${panelHead('舰船属性','',contextHelp('defense','属性说明'))}<div class="power-summary"><span>单轮合计火力</span><strong>${fmt(st.beam+st.kinetic+st.missile)}<small>FP</small></strong></div><div class="weapon-summary"><span>${st.weaponCount} / ${st.installedWeaponCount} 门启用</span><b>自动耗能 ${precise(st.fireEnergyPerSecond)} / 秒</b></div><div class="stat-group"><h3>火力输出</h3>${statLine('beam',st.beam,'cyan')}${statLine('kinetic',st.kinetic,'amber')}${statLine('missile',st.missile,'coral')}</div><div class="defense-summary">${[['shield','shieldReduction','护盾尚存时抵御光束'],['armor','armorReduction','耐久增加船体上限 · 抵御实弹'],['antiAir','antiAirReduction','处理量决定拦截频率 · 抵御制导']].map(([scale,reduction,note])=>`<div class="defense-readout"><div><span>${statNames[scale]}</span><b>${precise(st[scale])}</b></div><div><span>每次固定减伤</span><b>${precise(st[reduction])}</b></div></div>`).join('')}</div><div class="stat-group">${statLine('speed',st.speed)}</div><div class="energy-row">${icon('bolt',18)}<span>能量续航</span><strong>${precise(st.energy)}<small> +${precise(st.regen)}/s</small></strong></div><div class="ai-overview">${icon('cpu',18)}<span>驾驶智能</span><b>${AI_NAMES[st.aiLevel]||AI_NAMES[1]} · 火控 +${pct(st.aiDamageBonus)}%</b></div><div class="escape-row"><span>基础逃离概率</span><b>${pct(st.escapeChance)}%</b></div>${st.weapons?.length?`<details class="weapon-list"><summary>查看各门武器</summary><ul>${st.weapons.map(w=>`<li><b>${esc(itemName(state.items.find(i=>i.id===w.id)||{type:w.type}))}</b><span>${MODE_NAMES[w.mode]} · ${precise(w.damage)} / 次 · ${w.interval}s</span></li>`).join('')}</ul></details>`:''}</section>`;}
function statLine(key,value,color=''){return `<div class="stat-line ${color}">${icon(statIcons[key]||'bolt',16)}<span>${statNames[key]||key}</span><strong>${typeof value==='number'?(key==='aiDamageBonus'?pct(value)+'%':precise(value)):value}</strong></div>`;}
function loadoutPreviewMarkup(result,label){
 if(!result?.ok)return `<h3>装配预览</h3><p class="preview-warning">${esc(result?.reason||'没有足够的连续空格，试试旋转装备或先卸下其他模块。')}</p>`;
 const fields=['maxHull','weaponCount','beam','kinetic','missile','shield','shieldReduction','armor','armorReduction','antiAir','antiAirReduction','energy','regen','fireEnergyPerSecond','speed','aiLevel','aiDamageBonus','scanner','repair','escapeChance'];
 const changed=fields.filter(k=>Math.abs((result.after[k]||0)-(result.before[k]||0))>.001);
 const relevant=new Set(changed);
 for(const [c,r] of [['shield','shieldReduction'],['armor','armorReduction'],['antiAir','antiAirReduction']])if(relevant.has(c)||relevant.has(r)){relevant.add(c);relevant.add(r);}
 const down=['shieldReduction','armorReduction','antiAirReduction'].some(k=>result.after[k]<result.before[k]);
 return `<h3>${label}</h3>${result.remove?'':`<p>位置 ${result.x+1}, ${result.y+1}</p>`}<div class="preview-columns"><span>舰船属性</span><span>当前 / ${result.remove?'卸载后':'装配后'}</span></div><div class="preview-metrics">${fields.filter(k=>relevant.has(k)).map(k=>{const delta=result.after[k]-result.before[k],positive=k==='fireEnergyPerSecond'?delta<0:delta>0;return `<div class="preview-metric"><span>${statNames[k]||k}</span><i>${['escapeChance','aiDamageBonus'].includes(k)?precise(result.before[k]*100)+'%':precise(result.before[k])}</i><b class="${Math.abs(delta)<.001?'':positive?'increase':'decrease'}">${['escapeChance','aiDamageBonus'].includes(k)?precise(result.after[k]*100)+'%':precise(result.after[k])}</b></div>`;}).join('')||'<p>属性无变化</p>'}</div>${down?'<p class="preview-note">固定减伤下降</p>':''}${result.after.maxHull>result.before.maxHull?'<p class="preview-caption">船体上限增加 · 当前耐久不变</p>':''}`;
}
function initialPreviewMarkup(item){
 if(installed(item))return loadoutPreviewMarkup(previewLoadout(state,item.id,{remove:true}),'卸载效果预览');
 const position=suggestedPlacement(state,item.id,ui.rotation);
 return loadoutPreviewMarkup(position?previewLoadout(state,item.id,position):{ok:false,reason:G.resolveItem(item).cargoOnly?'贸易货物不可装配':'可用空间不足'},'装配效果预览');
}
function updateLoadoutPreview(id,x,y,rotation=0,remove=false){
 const key=[id,x,y,rotation,remove].join(':');if(previewKey===key)return;previewKey=key;
 const target=$('#loadout-preview');if(!target)return;
 target.hidden=false;target.innerHTML=loadoutPreviewMarkup(previewLoadout(state,id,{x,y,rotation,remove}),remove?'卸载效果预览':'装配效果预览');
}
function itemDetail(item){const d=G.resolveItem(item);return `<section class="panel detail-panel">${panelHead(d.cargoOnly?'货物详情':'模块详情','',`<button class="icon-button" data-action="deselect" aria-label="关闭详情">${icon('close',17)}</button>`)}<div class="detail-art rarity-surface" style="${rarityStyle(item.type)}">${moduleArt(item.type)}</div>${rarityBadge(item.type)} <span class="tag">${categoryNames[d.category]}</span><h2>${esc(itemName(item))}</h2><button class="context-help" data-action="item-info" data-module-id="${esc(item.id)}">${icon('help',15)}<span>装备说明</span></button><div class="detail-stats">${Object.entries(d.stats||{}).filter(([k,v])=>v&&statNames[k]).map(([k,v])=>statLine(k,k==='aiLevel'?AI_NAMES[v]:v)).join('')}</div>${d.cargoOnly?`<div class="cargo-only-note">贸易货物 · 不可装配</div><div class="commodity-reference"><span>标准货值</span><b>${fmt(d.price)}</b></div>${currentNode().type==='station'?`<div class="commodity-reference"><span>本港回收价</span><b>${fmt(G.getTradePrice(state,item,'sell'))}</b></div>`:''}`:`<div class="detail-synergy">${icon('bolt',15)}<span>${esc(d.synergy)}</span></div>`}<small class="detail-serial">序列号 ${esc(item.id)} · 强化 +${item.upgradeLevel||0}</small><div class="detail-meta"><span>${d.cargoOnly?'货仓专用':G.getShape(item.type).length+' 格占用'}</span><span>${installed(item)?'已安装':'备用货仓'}${d.cargoOnly?'':' · '+ui.rotation*90+'°'}</span></div>${d.untradeable?'<span class="special-item-tag">特殊物品 · 不可出售</span>':''}${d.cargoOnly?'':moduleModeControls(item)}${renderWeaponBindings(state,item)}<div class="detail-buttons">${button('rotate','旋转','rotate','subtle')}${installed(item)?button('store','收入货仓','cargo','subtle'):''}${d.protected?'':button('discard','丢弃','close','danger',`data-module-id="${item.id}"`)}</div></section>`;}
function moduleModeControls(item){
 const d=G.resolveItem(item),modes=d.category==='weapon'?['off','auto','manual']:['off','on'];
 return `<div class="hangar-module-controls"><div class="module-control-title"><h3>运行模式</h3>${contextHelp('modes')}</div><div class="bay-mode-controls" role="group" aria-label="${esc(d.name)}运行模式">${modes.map(mode=>`<button data-action="module-mode" data-module-id="${esc(item.id)}" data-mode="${mode}" aria-pressed="${mode===d.mode}">${MODE_NAMES[mode]}</button>`).join('')}</div></div>`;
}

function mapTabs(){
 const locate=button('map-center','定位舰船','target','subtle');
 if(getCampaignConfig(state).mode==='single')return `${locate}<span class="tag">单星区远征</span>`;
 return `${locate}<div class="map-view-tabs" role="group" aria-label="星图层级">${[['local','本区星图'],['sectors','星区总览']].map(([view,label])=>`<button data-action="map-view" data-view="${view}" aria-pressed="${ui.mapView===view}">${label}</button>`).join('')}</div>`;
}
function mapPage(st){
 if(ui.mapView==='sectors')return sectorPage();
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(),specialties=selected.specialties||[],sector=getLocationInfo(state,selected);
 const route=findRoute(state.map,selected.id),hops=Math.max(0,(route?.length||1)-1);
 const gate=selected.type==='gate'?getGateAccess(state,selected):null;
 const destination=gate?getSectorInfo(gate.targetSector,state):null;
 const gateAction=gate?button('sector',gate.open?`跃迁至 ${String(destination.id).padStart(2,'0')} 星区`:'星门未解锁','map','primary wide',gate.open?'':'disabled'):'';
 return `${pageHead(`SECTOR ${String(state.sector).padStart(2,'0')} / ${getSectorCount(state)}`,esc(sector.name),'',mapTabs())}
 <div class="map-layout"><section class="panel galaxy-panel"><div class="map-topline"><span>${esc(sector.region)} <b>难度 ${sector.difficulty} / 10 · 强度 ×${precise(sector.enemyScale)}</b></span><span>${state.map.nodes.filter(n=>n.visited).length} / ${state.map.nodes.length} 已探索</span></div>${renderMapControls('local',mapPreferences.get('local'))}${travelState.active?`<div class="map-route-status" role="status"><span data-travel-status>${travelStatusText()}</span>${button('cancel-travel','取消航行','','subtle')}</div>`:''}${renderStarMap(state,selected.id,{...mapPreferences.get('local'),routeIds:travelState.active?travelState.routeIds:route||[],travel:travelState.hopping?{fromId:travelState.fromId,toId:travelState.toId}:null})}${renderMapLegend()}</section>
 <aside class="map-detail right-stack"><section class="panel destination-panel"><div class="destination-art celestial-preview">${renderCelestialBody(state,selected,{detail:true,instance:'destination'})}<span>${esc(getCelestialBody(state,selected).name)}</span></div><div class="destination-body"><div class="eyebrow">${esc(selected.region||sector.region)} · ${selected.visited?'已探索':'坐标已知'}</div><h2>${esc(selected.name)}</h2><div class="node-services">${({station:['补给','贸易','维修'],combat:['巡逻舰群'],salvage:['残骸打捞'],anomaly:['未知信号'],gate:[gate?.direction==='backward'?'返回外缘':'深入内圈',gate?.open?'星门开放':'星门锁定']}[selected.type]||[]).map(service=>`<span class="tag">${service}</span>`).join('')}</div>
 ${gate?`<div class="gate-destination"><span>连接星区 ${String(destination.id).padStart(2,'0')}</span><strong>${esc(destination.name)}</strong><small>敌舰强度 ×${precise(destination.enemyScale)}</small></div>${gate.open?'':`<p class="gate-lock-reason">${esc(gate.reason)}</p>`}`:''}
 ${specialties.length?`<div class="destination-specialties"><strong>本港特产 · 50% 产地价</strong>${specialties.map(type=>`<p>${esc(G.CATALOG[type]?.name||type)}<br><small>购入 ${fmt(G.CATALOG[type]?.price*.5)} · 本港回收 ${fmt(G.CATALOG[type]?.price*.3)} · 外地回收 ${fmt(G.CATALOG[type]?.price*.6)}</small></p>`).join('')}</div>`:''}
 ${selected.finalBoss?`<div class="final-objective">${icon('target',19)}<strong>${state.campaign.finalBossDefeated?'归零者已击败':'最终 Boss · 归零者'}</strong>${contextHelp('campaign','目标说明')}</div>`:''}<div class="destination-stat"><span>区域难度</span><b>${sector.difficulty} / 10</b></div><div class="destination-stat"><span>当地威胁</span><span class="danger-pips">${Array.from({length:3},(_,i)=>`<i class="${i<selected.danger?'on':''}"></i>`).join('')} ${['安全','低','中','高'][Math.min(3,selected.danger||0)]}</span></div><div class="destination-stat"><span>规划航程</span><b>${selected.id===state.map.currentId?'已抵达':route?`${hops} 跳 · 每跳 1 燃料`:'无可用航路'}</b></div>
</div><div class="destination-actions">${route&&hops>1?button('route-detail','查看航线详情','map','text-button'):''}${selected.id===state.map.currentId&&selected.type!=='station'&&!travelState.active?button('nav',`停泊 · ${getCommercialNpcs(state).length} 位联系人`,'trade','subtle wide','data-page="commercial"'):''}
 ${travelState.active?button('cancel-travel',travelState.cancelRequested?'本段到站后停止':'取消自动航行','close','subtle wide',travelState.cancelRequested?'disabled':''):selected.id===state.map.currentId?(selected.type==='station'?button('nav','前往停泊区','trade','primary wide','data-page="commercial"'):gate?gateAction:button('nav','整备舱室','ship','primary wide','data-page="hangar"')):button('travel',hops>1?`自动航行 · ${hops} 跳`:'启程前往','engine','primary wide',route?'':'disabled')}</div></section>
 <section class="panel log-panel">${panelHead('航行日志')}${state.log.slice(0,4).map(l=>`<div class="log-entry"><i></i><span>${esc(l.message||l.text||l)}</span></div>`).join('')||'<p class="muted">暂无记录</p>'}</section></aside></div>`;
}
function sectorPage(){
 const selected=getSectorInfo(ui.sector,state),current=selected.id===state.sector,map=current?state.map:state.sectorMaps?.[selected.id];
 const visited=map?.nodes.filter(n=>n.visited).length||0;
 const target=state.sector+Math.sign(selected.id-state.sector);
 const gate=state.map.nodes.find(n=>n.type==='gate'&&n.targetSector===target);
 const access=gate?getGateAccess(state,gate):null;
 const links=[selected.id-1,selected.id+1].filter(id=>id>=1&&id<=getSectorCount(state));
 return `${pageHead('GALAXY / SPIRAL ARM','星区总览','',mapTabs())}<div class="map-layout sector-overview-layout"><section class="panel galaxy-panel"><div class="map-topline"><span>银河悬臂 <b>边境 → 核心</b></span><span>${Object.keys(state.sectorMaps||{[state.sector]:state.map}).length} / ${getSectorCount(state)} 星区已抵达</span></div>${renderMapControls('sectors',mapPreferences.get('sectors'))}${renderSectorMap(state,selected.id,mapPreferences.get('sectors'))}</section>
 <aside class="map-detail right-stack"><section class="panel destination-panel sector-dossier"><div class="destination-art sector-preview">${renderSectorRegion(state,selected.id,{detail:true,instance:'dossier'})}<span>星区 ${String(selected.id).padStart(2,'0')} · ${esc(selected.region)}</span></div><div class="destination-body"><div class="eyebrow">${current?'舰船所在星区':map?'已抵达星区':'未探索星区'}</div><h2>${esc(selected.name)}</h2><div class="sector-threat-track" aria-label="星区难度 ${selected.difficulty} / 10">${Array.from({length:10},(_,i)=>`<i class="${i<selected.difficulty?'on':''}"></i>`).join('')}</div><div class="destination-stat"><span>难度等级</span><b>${selected.difficulty} / 10</b></div><div class="destination-stat"><span>敌舰强度</span><b>×${precise(selected.enemyScale)}</b></div><div class="destination-stat"><span>信用点收益</span><b>×${precise(selected.rewardScale)}</b></div><div class="destination-stat"><span>合金收益</span><b>×${precise(Math.sqrt(selected.rewardScale))}</b></div><div class="destination-stat"><span>探索记录</span><b>${map?`${visited} / ${map.nodes.length}`:'未抵达'}</b></div>
 <div class="sector-connections"><h3>相邻星区</h3>${links.map(id=>`<button data-sector-select="${id}"><span>${id<selected.id?'↖ 外缘':'↘ 内圈'} · ${String(id).padStart(2,'0')}</span><b>${esc(getSectorInfo(id,state).name)}</b></button>`).join('')}</div>
</div><div class="destination-actions">${current?button('map-view','查看本区星图','map','primary wide','data-view="local"'):button('locate-gate',selected.id>state.sector?'定位内圈星门':'定位返程星门','scan','primary wide',gate?`data-node-id="${gate.id}"`:'disabled')}
 ${access&&!access.open?`<p class="gate-lock-reason">${esc(access.reason)}</p>`:''}</div></section><section class="panel sector-navigation-status"><span class="signal-dot"></span><div><small>当前舰船位置</small><strong>${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</strong><span>${esc(currentNode().name)}</span></div>${contextHelp('sectors','星区说明')}</section></aside></div>`;
}
function bindMap(){
 const kind=ui.mapView==='sectors'?'sectors':'local',view=$(`[data-map-viewport="${kind}"]`),prefs=mapPreferences.get(kind);
 applyMapDisplay(kind,prefs);
 mapCamera=setupMapViewport(view,{zoom:prefs.zoom,autoFit:prefs.autoFit,onSelectNode:(node,event)=>node.onclick?.(event),onZoom:(zoom,{autoFit}={})=>{
  const next=mapPreferences.update(kind,{zoom,autoFit:!!autoFit});updateMapControls(document,kind,next);
 }});
 updateMapControls(document,kind,{...prefs,zoom:mapCamera.getZoom()});
 document.querySelectorAll('[data-node]').forEach(n=>{n.disabled=travelState.active;n.onclick=()=>{if(travelState.active)return;ui.node=n.dataset.node;render();};});
 document.querySelectorAll('[data-sector-select]').forEach(n=>n.onclick=()=>{ui.sector=Number(n.dataset.sectorSelect);render();});
 document.querySelectorAll('[data-map-action]').forEach(button=>button.onclick=()=>{
  const action=button.dataset.mapAction;
  if(action==='zoom-in'||action==='zoom-out')mapCamera.setZoom(mapCamera.getZoom()+(action==='zoom-in'?1:-1)*MAP_ZOOM_LIMITS.step);
  else if(action==='zoom-reset')mapCamera.setZoom(1);
  else if(action==='fit')mapCamera.fit();
  else if(action==='preset'){
   const next=mapPreferences.update(kind,MAP_DISPLAY_PRESETS[button.dataset.mapPreset]||{});applyMapDisplay(kind,next);
   updateMapControls(document,kind,{...next,zoom:mapCamera.getZoom()});
  }
 });
 document.querySelectorAll('[data-map-option]').forEach(input=>input.onchange=()=>{
  const next=mapPreferences.update(kind,{[input.dataset.mapOption]:input.dataset.mapOption==='names'?input.value:input.checked});
  applyMapDisplay(kind,next);updateMapControls(document,kind,{...next,zoom:mapCamera.getZoom()});
 });
}
function applyMapDisplay(kind,prefs){
 const view=$(`[data-map-viewport="${kind}"]`),stage=view?.querySelector('[data-map-stage]');if(!stage)return;
 for(const key of ['names','markers','difficulty','routes','regions'])stage.setAttribute(`data-map-${key}`,String(prefs[key]));
 const legend=view.closest('.galaxy-panel')?.querySelector('.starmap-legend,.sector-map-legend');
 if(legend)legend.hidden=!prefs.markers&&!prefs.routes;
 mapCamera?.refreshAnnotations();
}
function showRouteDetails(){
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(),route=findRoute(state.map,selected.id)||[];
 showModal(`<div class="eyebrow">NAVIGATION / ROUTE</div><h2>航线详情</h2><p>${esc(selected.name)} · ${Math.max(0,route.length-1)} 跳</p><ol class="route-itinerary">${route.map(id=>{const node=state.map.nodes.find(n=>n.id===id);return `<li><span>${esc(node?.name||id)}</span><small>${esc(typeNames[node?.type]||'')}</small></li>`;}).join('')}</ol><div class="modal-actions">${button('close-modal','返回星图','','primary')}</div>`,'route-detail-modal');
}
function travelStatusText(){
 const name=state.map.nodes.find(n=>n.id===travelState.destinationId)?.name||'';
 return `${travelState.cancelRequested?'正在结束当前航段':`自动航行 · ${esc(name)}`}<small>${travelState.completed} / ${travelState.total} 跳 · ${travelState.cancelRequested?'到站后停止':'任意键取消'}</small>`;
}
function updateTravelStatus(){
 const status=$('[data-travel-status]');if(status)status.innerHTML=travelStatusText();
 document.querySelectorAll('[data-action="cancel-travel"]').forEach(n=>{n.disabled=!!travelState.cancelRequested;if(travelState.cancelRequested)n.textContent='本段到站后停止';});
}
function stopNavigation(reason='navigation'){if(routeNavigator.isActive())routeNavigator.cancel(reason,{abortCurrent:true});}
function centerMapNode(id=state.map.currentId){
 const view=$('.starmap-viewport'),node=view?.querySelector(`[data-node="${CSS.escape(id)}"]`);
 centerStarMapNode(view,node);
 mapCamera?.refreshAnnotations();
}
function beginTravel(){
 if(ui.modal||combat||document.hidden)return;
 const result=routeNavigator.start(ui.node);
 if(result.ok&&window.matchMedia('(max-width:650px)').matches)$('#galaxy')?.scrollIntoView({block:'center',behavior:'auto'});
 if(!result.ok)notify({busy:'舰船已在航行中。',encounter:'请先处理当前遭遇。',loot:'请先整理待收取物品。',unreachable:'没有连通目的地的航路。',current:'已经抵达这个星系。'}[result.reason]||'当前无法启程。',true);
}
function rarityOf(type){return G.RARITIES[G.CATALOG[type]?.rarity||'white'];}
function rarityStyle(type){const r=rarityOf(type);return `--item-color:${r.color};--rarity-color:${r.color};--rarity-bg:${r.bg}`;}
function rarityBadge(type){const r=rarityOf(type);return `<span class="rarity-badge" style="${rarityStyle(type)}">${r.label} · ${r.name}</span>`;}
function commercialPage(){
 const node=currentNode(),npcs=getCommercialNpcs(state);
 return `${pageHead('LOCAL / DOCKING','停泊','',button('nav','返回星图','map','subtle','data-page="map"'))}${renderDocking({node,npcs,specialtyHtml:node.type==='station'?specialtyPanel():'',encounter:!!state.encounter})}`;
}

function specialtyPanel(){
 const types=currentNode().specialties||[];if(!types.length)return '';
 return `<section class="panel specialty-panel"><div class="specialty-heading"><h3>本港特产</h3>${contextHelp('trade','贸易说明')}</div><div class="specialty-list">${types.map(type=>{const d=G.CATALOG[type];return `<div class="specialty-card" style="${rarityStyle(type)}">${moduleArt(type)}<div><strong>${esc(d.name)}</strong><span>购入 ${fmt(G.getTradePrice(state,type,'buy'))} · 本港回收 ${fmt(G.getTradePrice(state,type,'sell'))}</span><span>非产地回收 ${fmt(d.price*.6)} 信用点</span></div></div>`;}).join('')}</div></section>`;
}
function openNpcDialogue(id,topic='greeting'){
 const npc=getNpc(state,id);if(!npc)return notify('对方已离开，请返回停泊页。',true);
 showModal(renderNpcDialogue(npc,{player:state.ship,topic}),'npc-dialogue-modal');
}
function tradePage(){
 const npc=getNpc(state,ui.npcId);if(!npc)return commercialPage();
 const shop=G.getShop(state,npc.id),own=G.getCargoItems(state),stock=shop,quote=G.quoteTrade(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:npc.id});
 const staged=[...own.filter(i=>ui.sell.includes(i.id)).map(i=>({...i,side:'sell'})),...shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}))];
 return `${pageHead('PERSONAL EXCHANGE',`与${npc.name}交易`,'',button('nav','返回停泊区','home','subtle','data-page="commercial"'))}
 <div class="trade-partner panel" style="--npc-accent:${npc.accent}"><span class="trade-partner-portrait">${npcPortrait(npc)}</span><div><strong>${esc(npc.name)} <small>${esc(npc.role)} · 友好</small></strong><p>${esc(currentNode().name)} · ${shop.length} 件库存</p></div><div class="npc-trade-finances"><span>对方资金 <b>${fmt(npc.credits)}</b></span><small>距补货 ${npc.refreshInSteps} 步</small></div>${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}"`)}</div>
 <div class="trade-layout"><section class="panel trader-panel">${panelHead('我的货仓',`${own.length} 件物品 · ${G.getCargoSize(state).width} × ${G.getCargoSize(state).height}`,`<span class="trader-avatar">${icon('ship',24)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'own-trade-grid',items:own,...G.getCargoSize(state),interaction:'trade',side:'sell',selectedTradeIds:ui.sell,prices:Object.fromEntries(own.map(i=>[i.id,G.getTradePrice(state,i,'sell',ui.npcId)]))})}</div><div class="trade-panel-footer">${icon('cargo',17)} 出售待选</div></section>
 <section class="panel offer-panel">${panelHead('交换区')}<div class="offer-drop" id="offer-drop"><div class="offer-label"><span class="teal-text">购买 ${ui.buy.length}</span><span class="amber-text">出售 ${ui.sell.length}</span></div>${staged.length?staged.map(i=>`<button class="offer-item rarity-surface" style="${rarityStyle(i.type)}" data-trade-id="${i.id}" data-side="${i.side}"><span class="offer-art">${moduleArt(i.type)}</span><span><strong>${esc(itemName(i))}</strong><small>${rarityOf(i.type).label} · ${i.side==='buy'?'购入 · 存入货仓':'出售 · 货仓物品'}</small><em>${esc(equipmentEffect(G.resolveItem(i)))}</em></span>${icon('close',14)}</button>`).join(''):`<div class="offer-empty">${icon('trade',32)}<h3>未选择物品</h3>${contextHelp('trade','交易说明')}</div>`}</div><div class="trade-summary"><div><span>购入合计</span><b>${fmt(quote.buyTotal)}</b></div><div><span>出售抵扣</span><b class="teal-text">− ${fmt(quote.sellTotal)}</b></div><div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span><strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${fmt(Math.abs(quote.net))}</strong></div><p>交易后余额 <b>${fmt(state.credits-(quote.net||0))}</b></p>${!quote.ok?`<p class="trade-capacity-error" role="status">${esc(quote.message)}</p>`:quote.discardedByShop?.length?`<p class="trade-capacity-note">商店将回收处理 ${quote.discardedByShop.length} 件物品，不再陈列。</p>`:''}${button('confirm-trade','确认交易','check','primary wide',!staged.length||!quote.ok||quote.net>state.credits?'disabled':'')}${staged.length?button('clear-trade','清空交换区','','text-button wide'):''}</div></section>
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.stockRule==='standard'?'舰装最高蓝色 · 含贸易货物':'冒险者货舱 · 稀有藏品',`<span class="merchant-avatar">${npcPortrait(npc)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'shop-trade-grid',items:stock,...G.getShopCargoSize(state,ui.npcId),interaction:'trade',side:'buy',selectedTradeIds:ui.buy,prices:Object.fromEntries(stock.map(i=>[i.id,i.price]))})}</div><div class="trade-panel-footer">${icon('cargo',17)} ${G.getShopCargoSize(state,ui.npcId).width} × ${G.getShopCargoSize(state,ui.npcId).height} · ${npc.kind==='standard'?'满仓仍可回收':'满仓停止收购'}</div></section></div>`;
}
function upgradePage(st){
 const u=state.ship.upgrades,station=currentNode().type==='station';
 return `${pageHead('SHIP / REFIT','舰船','',`<span class="tag ${station?'teal':''}">${station?'维修服务就绪':'未停靠'}</span>`)}<div class="upgrade-hero panel"><div class="upgrade-ship">${shipArt(state.ship)}</div><div><div class="eyebrow">PF-07 / REFIT</div><h2>${esc(state.ship.name)}号</h2><div class="dock-ship-stats"><span>船体上限 <b>${precise(st.maxHull)}</b></span><span>构型 <b>${esc(G.SHIP_CONFIGURATIONS[state.ship.configuration||'balanced'].name)}</b></span><span>主格仓 <b>${state.ship.gridWidth} × ${state.ship.gridHeight}</b></span><span>货仓 <b>${G.getCargoSize(state).width} × ${G.getCargoSize(state).height}</b></span><span>导航等级 <b>${u.scanner||0}</b></span></div></div><div class="repair-block"><span>船体完整度</span><strong>${fmt(state.hull)}<small> / ${precise(st.maxHull)}</small></strong><div class="progress-track"><i style="width:${state.hull/st.maxHull*100}%"></i></div>${button('repair','维修船体','upgrade','primary',state.hull>=st.maxHull||!station?'disabled':'')}<small>费用 ${Math.ceil((st.maxHull-state.hull)*1.3)} 信用点</small></div></div>${renderShipConfigurations(state)}<div class="upgrade-cards">${[['hull','shield','结构加固','船体上限 +35'],['grid','expand','舱体扩建','主格仓 +1 行'],['scanner','scan','导航阵列','逃离概率 +4%']].map(([key,ico,title,effect])=>{const info=G.getUpgradeInfo(state,key);return `<section class="panel upgrade-card"><div class="upgrade-icon">${icon(ico,28)}</div><span class="tag">LV ${u[key]||0} / ${key==='grid'?3:5}</span><h2>${title}</h2><p class="upgrade-effect">${effect}</p><div class="upgrade-levels">${Array.from({length:key==='grid'?3:5},(_,i)=>`<i class="${i<(u[key]||0)?'filled':''}"></i>`).join('')}</div><div class="upgrade-cost" data-cost="${key}">${info?.maxed?'已达上限':`${icon('credits',16)} ${fmt(info.credits)} <span>${icon('scrap',16)} ${fmt(info.scrap)}</span>`}</div>${button('upgrade',info?.maxed?'已达上限':'升级','plus','subtle wide',`data-key="${key}" ${!station||info?.maxed?'disabled':''}`)}</section>`;}).join('')}</div>`;
}

function battlePage(st) {
  return `<div class="battle-layout">
    <aside class="panel battle-side">
      <div class="eyebrow">COMBAT</div><h1>接敌作战 ${contextHelp('enemies','敌舰识别')}${contextHelp('battle','操作说明')}</h1>
      <p class="muted">${esc(currentNode().name)} · <span id="battle-scene">纵向突围</span></p>
      <div id="battle-wave" class="battle-wave">正在接近敌方空域</div>
      <div class="battle-meters">
        ${[['hull','船体',state.hull,''],['shield','护盾',st.shield,'blue'],['energy','能量',st.energy,'amber']].map(([key,label,value,color])=>`<div><span>${label}</span><b id="hud-${key}">${fmt(value)}</b></div><div class="progress-track ${color}"><i id="bar-${key}"></i></div>`).join('')}
      </div>
      <div class="battle-defense"><span>护盾减伤<b id="hud-shield-reduction">${precise(st.shieldReduction)}</b></span><span>装甲减伤<b id="hud-armor-reduction">${precise(st.armorReduction)}</b></span><span>防空减伤<b id="hud-antiair-reduction">${precise(st.antiAirReduction)}</b></span></div><div class="battle-score"><span>击毁目标</span><strong id="hud-kills">0</strong><small id="hud-time">00:00</small></div>
      ${button('pause','暂停战斗','pause','subtle wide')}
      <div class="autopilot-panel">
        <div class="ai-panel-heading">${icon('cpu',18)}<h3>驾驶控制</h3><span class="ai-level-badge" id="hud-ai-level">${st.aiLevel?AI_NAMES[st.aiLevel]:'OFF'}</span></div>
        <button class="btn ai-toggle ${ui.autoPreferred?'primary':'subtle'} wide" id="auto-toggle" data-action="toggle-auto" aria-pressed="${!!ui.autoPreferred}" >${icon('cpu',17)}<span>${ui.autoPreferred?'自动驾驶中 · 手动接管':'开启自动驾驶'}</span></button>
        <div class="speed-controls" aria-label="战斗速度">${[1,2,4].map(n=>`<button data-action="battle-speed" data-speed="${n}" aria-pressed="${ui.battleSpeed===n}" ${ui.autoPreferred?'':'disabled'}>${n}×</button>`).join('')}</div>
        <p class="ai-status" id="ai-status">${st.aiLevel?AI_NAMES[st.aiLevel]:'手动控制'}</p>
        <div class="ai-decision" id="ai-decision">${ui.autoPreferred?'正在扫描战场':'等待手动操纵'}</div>
      </div>
      <div class="battle-tactical-status"><div id="boss-intel"></div><div class="encounter-progress"><span>航道清理进度</span><div class="progress-track"><i id="bar-progress"></i></div></div></div>

    </aside>
    <section class="combat-arena"><div class="arena-topline"><span id="arena-mode">FLIGHT CONTROL</span><span id="arena-speed">1× / LIVE</span></div><canvas id="combat-canvas" aria-label="纵版射击战场，方向键或拖动手动接管，Q E R T 快捷开火，P 暂停" tabindex="0"></canvas>${renderWeaponHotbar(state)}<div id="battle-pause" class="pause-cover" hidden><div><span class="eyebrow">FLIGHT SUSPENDED</span><h2>航行已暂停</h2>${button('resume','继续战斗','play','primary')}${button('retreat',state.encounter?.escapeAttempted?'航道已锁定':'尝试撤离','engine','subtle',state.encounter?.escapeAttempted?'disabled':'')}${button('rescue','呼叫救援','','text-button')}${button('main-menu','返回主菜单','home','text-button')}<p>撤离概率 <b id="escape-probability">${pct(st.escapeChance)}%</b></p><div class="pause-help">${contextHelp('enemies','敌舰识别')}</div></div></div></section>
    ${renderBattleBay(state,ui.battleSelected)}
  </div>`;
}

function cargoGrid(){return ui.modal==='loot-modal'?$('#loot-cargo-grid'):$('#cargo-grid');}
function activeGrids(){return ui.modal==='loot-modal'?[$('#loot-cargo-grid')].filter(Boolean):[$('#ship-grid'),$('#cargo-grid')].filter(Boolean);}
function readGridMetrics(grid=ui.modal==='loot-modal'?cargoGrid():$('#ship-grid')){
 if(!grid)return null;
 const first=grid.querySelector('[data-x="0"][data-y="0"]').getBoundingClientRect();
 const next=grid.querySelector('[data-x="1"][data-y="0"]').getBoundingClientRect(),below=grid.querySelector('[data-x="0"][data-y="1"]').getBoundingClientRect();
 return {left:first.left,top:first.top,cellWidth:first.width,cellHeight:first.height,columnGap:Math.max(0,next.left-first.right),rowGap:Math.max(0,below.top-first.bottom),columns:Number(grid.dataset.cols)||state.ship.gridWidth,rows:Number(grid.dataset.rows)||state.ship.gridHeight};
}
function defaultGrab(item,rotation=0,metrics=readGridMetrics()){
 const [x,y]=[...G.getShape(item.type,rotation)].sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0]||[0,0];
 return {x:x+(metrics?metrics.cellWidth/(metrics.cellWidth+metrics.columnGap):1)*.5,y:y+(metrics?metrics.cellHeight/(metrics.cellHeight+metrics.rowGap):1)*.5};
}
function itemGrab(item,target,clientX,clientY,rotation=item.rotation||0){
 const grid=target.closest('#ship-grid,.cargo-grid'),metrics=readGridMetrics(grid||cargoGrid()),shape=G.getShape(item.type,rotation);
 if(grid){
  const cell=pointerToCell(metrics,clientX,clientY),origin=grid.id==='ship-grid'?item:{x:item.cargoX,y:item.cargoY};
  return cell&&occupiedCell(shape,cell.x-origin.x,cell.y-origin.y)?grabOffset(metrics,clientX,clientY,origin):null;
 }
 const rect=target.getBoundingClientRect(),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
 const x=(clientX-rect.left)/rect.width*w,y=(clientY-rect.top)/rect.height*h;
 const nearest=[...shape].sort((a,b)=>Math.hypot(a[0]+.5-x,a[1]+.5-y)-Math.hypot(b[0]+.5-x,b[1]+.5-y))[0];
 const center=defaultGrab(item,rotation,metrics);
 return nearest?{x:nearest[0]+center.x%1,y:nearest[1]+center.y%1}:center;
}
function selectedPlacement(cell){
 const item=selectedItem();if(!item||!cell)return null;
 const grab=ui.grab||defaultGrab(item,ui.rotation);
 return {x:cell.x-Math.floor(grab.x),y:cell.y-Math.floor(grab.y)};
}
function clearPlacementPreview(){document.querySelectorAll('.preview-good,.preview-bad,.drag-over').forEach(n=>n.classList.remove('preview-good','preview-bad','drag-over'));}
function paintPlacement(item,x,y,rotation,grid=$('#ship-grid')){
 clearPlacementPreview();if(!grid)return false;
 const cargo=grid.dataset.grid==='cargo',good=cargo?G.canPlaceCargo(state,item,x,y,rotation,item.id):!isLootItem(item)&&G.canPlace(state,item,x,y,rotation,item.id);
 if(!ui.modal&&!isLootItem(item))updateLoadoutPreview(item.id,cargo?null:x,cargo?null:y,rotation,cargo);
 for(const [dx,dy]of G.getShape(item.type,rotation))grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`)?.classList.add(good?'preview-good':'preview-bad');
 return good;
}
function refreshInventory(){
 if(pointerDrag){const d=pointerDrag;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();}
 if(ui.modal==='loot-modal')openLootDialog();else render();
}
function selectModule(item,grab){
 const rotation=item.rotation||0;
 ui.lootSelected=null;ui.selected=item.id;ui.rotation=rotation;ui.grab=grab||defaultGrab(item,rotation,readGridMetrics(installed(item)?$('#ship-grid'):cargoGrid()));refreshInventory();
}
function placeSelection(item,grid,x,y,rotation){
 if(grid.dataset.grid==='cargo')return isLootItem(item)?G.collectLoot(state,item.id,{x,y,rotation}):G.placeCargoItem(state,item.id,x,y,rotation);
 return isLootItem(item)?{ok:false,message:'请先把战利品装入货仓。'}:G.placeItem(state,item.id,x,y,rotation);
}
function bindGrid(){
 for(const grid of activeGrids()){
  const preview=cell=>{const p=selectedPlacement(cell),item=selectedItem();if(p&&item)paintPlacement(item,p.x,p.y,ui.rotation,grid);else clearPlacementPreview();};
  grid.addEventListener('mousemove',e=>{if(pointerDrag||e.target.closest('[data-action]'))return;if(selectedItem()&&!e.target.closest('[data-item]'))preview(pointerToCell(readGridMetrics(grid),e.clientX,e.clientY));});
  grid.addEventListener('mouseleave',()=>{if(!pointerDrag)clearPlacementPreview();});
  grid.addEventListener('focusin',e=>{const cell=e.target.closest('[data-x]');if(cell&&selectedItem())preview({x:Number(cell.dataset.x),y:Number(cell.dataset.y)});});
  grid.addEventListener('click',e=>{
   if(e.target.closest('[data-item],[data-action]')||!selectedItem()||pointerDrag)return;
   const node=e.target.closest('[data-x]'),cell=e.detail===0&&node?{x:Number(node.dataset.x),y:Number(node.dataset.y)}:pointerToCell(readGridMetrics(grid),e.clientX,e.clientY),p=selectedPlacement(cell);
   if(p&&act(placeSelection(selectedItem(),grid,p.x,p.y,ui.rotation),{quiet:true})){ui.selected=null;ui.lootSelected=null;ui.grab=null;refreshInventory();}
  });
 }
}
function rotateSelection(){
 if(pointerDrag?.started){rotateActiveDrag();return;}
 const item=selectedItem();if(!item)return;
 if(state.encounter)return notify('遭遇期间无法旋转装备。',true);
 const grid=installed(item)?$('#ship-grid'):cargoGrid(),next=(ui.rotation+1)%4,grab=rotateGrab(G.getShape(item.type,ui.rotation),ui.grab||defaultGrab(item,ui.rotation),1,readGridMetrics(grid));
 if(!isLootItem(item)){
  const x=installed(item)?item.x:item.cargoX,y=installed(item)?item.y:item.cargoY;
  const fits=installed(item)?G.canPlace(state,item,x,y,next,item.id):G.canPlaceCargo(state,item,x,y,next,item.id);
  if(!fits)return notify('原位旋转空间不足，请先移动物品。',true);
  if(!act(placeSelection(item,grid,x,y,next),{quiet:true}))return;
 }
 ui.rotation=next;ui.grab=grab;refreshInventory();
}
function openIncome(){
 const receipt=ui.income;if(!receipt)return;ui.income=null;
 gameAudio.play('income');
 showModal(`<div class="eyebrow">RECEIPT / CARGO</div><h2>收入结算</h2><p>${esc(receipt.message||'物资已到账。')}</p><div class="income-list">${[['credits','信用点'],['scrap','合金'],['fuel','燃料']].filter(([key])=>receipt.gains[key]>0).map(([key,label])=>`<div><span>${label}</span><strong>+${fmt(receipt.gains[key])}</strong></div>`).join('')}</div>${receipt.items.length?`<div class="income-items">${receipt.items.map(i=>`<div style="${rarityStyle(i.type)}">${moduleArt(i.type)}<span>${esc(itemName(i))}</span>${rarityBadge(i.type)}</div>`).join('')}</div>`:''}<div class="modal-actions">${button('close-modal',state.pendingLoot?.length?'整理收入物品':'确认收取','check','primary')}</div>`,'income-modal');
}
function openLootDialog(){
 const scroll=ui.modal==='loot-modal'?$('#modal-root .modal')?.scrollTop||0:0,gridScroll=ui.modal==='loot-modal'?$('#loot-cargo-grid')?.parentElement.scrollLeft||0:0;
 const loot=state.pendingLoot||[];
 if(!G.getCargoItems(state).some(i=>i.id===ui.selected))ui.selected=null;
 if(!loot.some(i=>i.id===ui.lootSelected))ui.lootSelected=null;
 if(!ui.selected&&!ui.lootSelected&&loot.length){ui.lootSelected=loot[0].id;ui.rotation=loot[0].rotation||0;ui.grab=defaultGrab(loot[0],ui.rotation);}
 const selected=selectedItem(),pending=selected&&isLootItem(selected),items=G.getCargoItems(state),size=G.getCargoSize(state);
 showModal(`<div class="eyebrow">CARGO / RECOVERY</div><h2>整理收入物品</h2><div class="loot-layout"><section class="loot-cargo-pane"><div class="cargo-toolbar"><h3>我的货仓</h3><span class="cargo-capacity">${items.reduce((n,i)=>n+G.getShape(i.type).length,0)} / ${size.width*size.height} 格</span>${button('cargo-arrange','整理','','subtle')}</div>${renderCargoGrid({id:'loot-cargo-grid',items,...size,selectedId:ui.selected})}${selected&&!pending?`<div class="loot-selection">${esc(itemName(selected))}<div class="loot-actions">${button('rotate','旋转','rotate','subtle')}${button('discard','丢弃','close','danger',`data-module-id="${selected.id}"`)}</div></div>`:''}</section><section class="loot-pending-pane"><div class="cargo-toolbar"><h3>待装入 · ${loot.length} 件</h3>${contextHelp('cargo','入仓说明')}</div>${renderLootChoices(loot.map(i=>i.id===ui.lootSelected?{...i,rotation:ui.rotation}:i),ui.lootSelected)}${pending?`<div class="loot-selection">${esc(itemName(selected))} · ${ui.rotation*90}°<div class="loot-actions">${button('rotate','旋转','rotate','subtle')}${button('loot-collect','自动放入','cargo','primary',`data-module-id="${selected.id}"`)}</div></div>`:''}<div class="loot-actions">${button('loot-collect-all','收取能放下的','cargo','subtle',loot.length?'':'disabled')}</div></section></div><div class="loot-footer">${button('loot-finish',loot.length?'完成 / 丢弃剩余':'完成整理','check','primary')}</div>`,'loot-modal');
 bindGrid();$('#modal-root .modal').scrollTop=scroll;$('#loot-cargo-grid').parentElement.scrollLeft=gridScroll;
}
function finishLootCollection(){
 if(state.pendingLoot?.some(i=>G.resolveItem(i).protected)){notify('特殊赠品不能丢弃，请先腾出货仓空间并收取。',true);return;}
 if(state.pendingLoot?.length){showModal(`<div class="eyebrow">CARGO / JETTISON</div><h2>丢弃剩余 ${state.pendingLoot.length} 件物品？</h2><p>未装入货仓的物品将被丢弃。</p><div class="modal-actions">${button('loot-discard-rest','丢弃并完成','','danger')}${button('loot-open','继续整理','','subtle')}</div>`,'loot-discard-modal');return;}
 ui.lootSelected=null;ui.selected=null;closeModal();render();
}
function requestModalClose(){
 if(ui.modal==='loot-modal')return finishLootCollection();
 if(ui.modal==='loot-discard-modal')return openLootDialog();
 if(ui.modal==='discard-modal'&&ui.discardReturn){ui.discardId=null;return openLootDialog();}
 closeModal();render();
}
function confirmDiscard(id){
 if(G.resolveItem(state.items.find(i=>i.id===id))?.protected)return notify('特殊赠品不能丢弃，可以卸下保存在货仓。',true);
 const item=state.items.find(i=>i.id===id);if(!item)return;
 ui.discardId=id;ui.discardReturn=ui.modal==='loot-modal';
 showModal(`<div class="eyebrow">CARGO / JETTISON</div><h2>丢弃${esc(itemName(item))}？</h2><p>这件物品将从舰船移除。</p><div class="modal-actions">${button('discard-confirm','确认丢弃','','danger')}${button('close-modal','取消','','subtle')}</div>`,'discard-modal');
}
function closeModal(){ui.modal=null;$('#modal-root').innerHTML='';$('#app').inert=ui.screen!=='game';$('#title-root').inert=false;if(modalReturnFocus?.isConnected)modalReturnFocus.focus();modalReturnFocus=null;}
function showModal(body,cls=''){
 stopNavigation('dialog');
 if(!ui.modal)modalReturnFocus=document.activeElement;
 ui.modal=cls||'generic';$('#app').inert=true;$('#title-root').inert=true;
 $('#modal-root').innerHTML=`<div class="modal-backdrop"><section class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button class="modal-close icon-button" data-action="close-modal" aria-label="关闭">${icon('close',22)}</button>${body}</section></div>`;
 const heading=$('#modal-root h2');if(heading)heading.id='dialog-title';
 $('#modal-root').querySelector('button')?.focus();
}
function openEncounter(){const en=state.encounter;const st=G.computeStats(state);showModal(`<div class="encounter-symbol">${icon('target',42)}</div><div class="eyebrow coral">HOSTILE SIGNAL DETECTED</div><h2>${en.finalBoss?FINAL_STORY.introTitle:'前方发现敌对舰群'}</h2><p>${en.finalBoss?FINAL_STORY.intro:`雷达探测到巡逻机与 ${en.bossCount||1} 艘指挥舰。<br>可以迎战获取资源，也可以尝试脱离。`}</p><div class="encounter-facts"><div><span>区域难度 / 当地威胁</span><strong>${en.difficulty||getLocationInfo(state).difficulty} / ${en.danger||1}</strong></div><div><span>敌舰强度</span><strong>×${precise(en.enemyScale||getLocationInfo(state).enemyScale)}</strong></div><div><span>基础逃离概率</span><strong>${pct(st.escapeChance)}%</strong></div></div>${flightOptions(st)}${st.weaponCount===0||(!st.energy&&!st.weapons.some(w=>w.mode!=='off'&&w.energyCost===0))?'<p class="loadout-warning">当前舰船缺少可用武装或电池，无法有效攻击；可以尝试逃离，或进入战斗后暂停呼叫救援。</p>':''}<div class="modal-actions">${button('fight',ui.autoPreferred?'自动迎战':'手动迎战',ui.autoPreferred?'cpu':'target','primary')}${button('escape','尝试逃离','engine','subtle')}</div><small class="muted">逃离失败将立即进入战斗。船体损毁后会被救援回空间站。</small>`,'encounter-modal');}
function launchBattle(){
  clearTimeout(toastTimer);$('#toast-root').className='';closeModal();
  combatStats=G.computeStats(state);
  ui.battleSelected=(state.items.find(i=>installed(i)&&G.resolveItem(i).mode==='manual')||state.items.find(i=>installed(i)&&G.CATALOG[i.type].category==='weapon')||state.items.find(installed))?.id||null;
  ui.page='battle';render();
  combat=startCombat($('#combat-canvas'),{stats:combatStats,hull:state.hull,encounter:state.encounter,autopilot:ui.autoPreferred,shipAppearance:state.ship,testAutopilot:flightSettings.getSettings().testAutopilot,simulationSpeed:ui.battleSpeed,onUpdate:updateHud,onComplete:finishBattle,onSound:event=>gameAudio.combatEvent(event)});
  combat.setQuality(ui.quality);$('#combat-canvas').focus();
}
function updateHud(data){
  gameAudio.setPaused(ui.screen==='game'&&!!data.paused);
  battleHud=data;if(!$('#hud-hull'))return;
  const st=data.liveStats||combatStats||G.computeStats(state);
  for(const key of ['hull','shield','energy']){$(`#hud-${key}`).textContent=fmt(data[key]);$(`#bar-${key}`).style.width=`${Math.max(0,data[key]/(key==='hull'?st.maxHull:st[key]||1)*100)}%`;}
  $('#hud-kills').textContent=data.kills;
  $('#battle-scene').textContent=data.scene?.name||'纵向突围';
  $('#escape-probability').textContent=pct(st.escapeChance)+'%';
  $('#hud-shield-reduction').textContent=data.shield>0?precise(st.shieldReduction):'失效';
  $('#hud-armor-reduction').textContent=precise(st.armorReduction);$('#hud-antiair-reduction').textContent=precise(st.antiAirReduction);
  $('#hud-ai-level').textContent=st.aiLevel?AI_NAMES[st.aiLevel]:'OFF';
  $('#hud-time').textContent=`${String(Math.floor(data.elapsed/60)).padStart(2,'0')}:${String(Math.floor(data.elapsed%60)).padStart(2,'0')}`;
  $('#battle-wave').textContent=typeof data.wave==='string'?data.wave:`第 ${data.wave||1} 波`;
  $('#bar-progress').style.width=`${Math.min(100,data.progress>1?data.progress:data.progress*100)}%`;
  $('#battle-pause').hidden=!data.paused;
  $('#boss-intel').innerHTML=data.boss?`<div class="boss-card"><span>首领信号</span><strong>${esc(data.boss.name)}</strong>${data.boss.attackPhase?`<small class="boss-phase">${esc(({approach:'主炮准备',charging:'主炮蓄力',locked:'射线锁定',firing:'主炮照射',cooling:'散热破绽 · 伤害提高'})[data.boss.attackPhase]||data.boss.attackPhase)}</small>`:''}${data.boss.maxShield?`<small>护盾 ${fmt(data.boss.shield)} / ${fmt(data.boss.maxShield)}</small><div class="progress-track blue"><i style="width:${data.boss.shield/data.boss.maxShield*100}%"></i></div>`:''}<small>船体 ${fmt(data.boss.hull)} / ${fmt(data.boss.maxHull)}</small><div class="progress-track red"><i style="width:${data.boss.hull/data.boss.maxHull*100}%"></i></div></div>`:'';
  ui.autoPreferred=!!data.autopilot;ui.battleSpeed=data.speedMultiplier||1;
  const toggle=$('#auto-toggle');toggle.disabled=false;toggle.classList.toggle('primary',!!data.autopilot);toggle.classList.toggle('subtle',!data.autopilot);toggle.setAttribute('aria-pressed',String(!!data.autopilot));toggle.querySelector('span').textContent=data.autopilot?'自动驾驶中 · 手动接管':'开启自动驾驶';
  document.querySelectorAll('[data-action="battle-speed"]').forEach(button=>{button.disabled=!data.autopilot;button.setAttribute('aria-pressed',String(Number(button.dataset.speed)===(data.speedMultiplier||1)));});
  $('#ai-status').textContent=data.autopilot?`${data.testAutopilot?'测试驾驶 · ':''}${AI_NAMES[st.aiLevel]}`:'手动驾驶';
  $('#ai-decision').textContent=data.autopilot?(data.aiDecision||'扫描并规划航迹'):'等待手动操纵';
  $('#arena-mode').textContent=data.autopilot?`${data.testAutopilot?'测试驾驶':'AUTOPILOT'} / ${['','ASSIST','TACTICAL','PREDICTIVE'][st.aiLevel]}`:'MANUAL / PILOT CONTROL';
  $('#arena-mode').classList.toggle('test-pilot-active',!!data.autopilot&&!!data.testAutopilot);
  $('#arena-speed').textContent=`${data.speedMultiplier||1}× / ${data.paused?'PAUSED':'LIVE'}`;
  updateBattleBayStatus(data);
}

function updateBattleBayStatus(data){
 updateWeaponHotbar(data);
 const status=new Map((data.weaponStatus||[]).map(w=>[w.id,w]));
 for(const el of document.querySelectorAll('[data-weapon-status]')){
  const w=status.get(el.dataset.weaponStatus);if(!w)continue;
  el.textContent=w.mode==='off'?'已关闭':data.paused?'战斗暂停中':w.activeRemaining>0?`照射中 ${w.activeRemaining.toFixed(1)}s`:w.cooldownRemaining>0?`冷却 ${w.cooldownRemaining.toFixed(1)}s`:w.mode==='manual'?(w.canFire?`就绪 · 已发 ${w.shots} 次`:w.blockedReason):`自动发射 · 已发 ${w.shots} 次`;
 }
 for(const el of document.querySelectorAll('[data-weapon-cooldown]')){
  const w=status.get(el.dataset.weaponCooldown),spec=combatStats?.weapons.find(v=>v.id===w?.id);if(!w||!spec)continue;
  const ready=w.mode==='off'?0:Math.max(0,Math.min(100,(1-w.cooldownRemaining/spec.interval)*100));el.style.width=ready+'%';
  el.closest('[role="progressbar"]')?.setAttribute('aria-valuenow',String(Math.round(ready)));
 }
 for(const button of document.querySelectorAll('[data-action="fire-weapon"]')){
  const w=status.get(button.dataset.moduleId);button.disabled=!w?.canFire;button.title=w?.canFire?`发射一次 · 消耗 ${precise(w.energyCost)} 电能`:w?.blockedReason||'等待战斗遥测';
  const inline=button.classList.contains('bay-inline-fire');
  button.querySelector('span').textContent=w?.mode==='manual'&&!w.canFire?(inline?(data.paused?'暂停':w.cooldownRemaining>0?'冷却':w.blockedReason.includes('能量')||w.blockedReason.includes('电池')?'缺能':'等待'):(w.cooldownRemaining>0?`冷却 ${w.cooldownRemaining.toFixed(1)}s`:w.blockedReason)):button.dataset.fireLabel;
 }
}
function updateWeaponHotbar(data){
 const statuses=new Map((data.weaponStatus||[]).map(w=>[w.id,w]));
 for(const button of document.querySelectorAll('[data-action="hotkey-fire"]')){
  const w=statuses.get(button.dataset.moduleId),spec=combatStats?.weapons.find(v=>v.id===w?.id);button.disabled=!w?.canFire;button.classList.toggle('ready',!!w?.canFire);
  if(!w)continue;
  const label=w.mode==='off'?'已关闭':data.paused?'暂停':w.activeRemaining>0?`照射 ${w.activeRemaining.toFixed(1)}s`:w.mode!=='manual'?'自动模式':w.cooldownRemaining>0?`${w.cooldownRemaining.toFixed(1)}s`:w.canFire?'就绪':w.blockedReason;
  button.querySelector('.hotkey-state').textContent=label;
  button.title=w.canFire?`${button.dataset.slot.toUpperCase()} 发射`:w.blockedReason||label;
  button.querySelector('.hotkey-charge').style.width=(w.mode==='off'?0:Math.max(0,Math.min(100,(1-w.cooldownRemaining/(spec?.interval||1))*100)))+'%';
 }
}
function fireBoundWeapon(key){
 if(!combat||ui.modal)return;
 const id=state.weaponBindings?.[key];if(!id)return;
 const result=combat.manualFire(id);if(!result.ok)notify(result.message,true);updateBattleBayStatus(combat.snapshot());
}
function changeWeaponBinding(key,id){
 const result=G.bindWeapon(state,key,state.weaponBindings?.[key]===id?null:id);if(!result.ok)return notify(result.message,true);
 if(combat){combatStats=G.computeStats(state);combat.updateLoadout(combatStats);refreshBattleBay();persist();}
 else{persist();render();}
}
function refreshBattleBay(){
 const scroll=$('#battle-bay .slot-grid-scroll')?.scrollLeft||0,scrollTop=$('#battle-bay')?.scrollTop||0;
 const focus=document.activeElement,action=focus?.dataset.action,id=focus?.dataset.moduleId,mode=focus?.dataset.mode;
 $('#battle-bay').outerHTML=renderBattleBay(state,ui.battleSelected);
 $('#battle-bay').scrollTop=scrollTop;
 const viewport=$('#battle-bay .slot-grid-scroll');if(viewport)viewport.scrollLeft=scroll;
 const hotbar=$('#weapon-hotbar');if(hotbar)hotbar.outerHTML=renderWeaponHotbar(state);
 if(battleHud)updateBattleBayStatus(battleHud);
 if(action&&id){const replacement=[...document.querySelectorAll('#battle-bay [data-action]')].find(el=>el.dataset.action===action&&el.dataset.moduleId===id&&el.dataset.mode===mode);replacement?.focus({preventScroll:true});}
}
function changeModuleMode(id,mode){
 if(combat)state.hull=combat.snapshot().hull;
 const result=G.setItemMode(state,id,mode);if(!result.ok)return notify(result.message,true);
 if(combat){
  combatStats=G.computeStats(state);combat.updateLoadout(combatStats);state.hull=combat.snapshot().hull;ui.battleSelected=id;refreshBattleBay();persist();
 }else{persist();render();}
}

function finishBattle(result){combat?.destroy();combat=null;gameAudio.play(result.victory?'victory':'defeat');const before={credits:state.credits,scrap:state.scrap,count:state.items.length};const r=G.completeBattle(state,result);persist();ui.page='hangar';ui.node=state.map.currentId;render();showModal(`<div class="result-symbol ${result.victory?'':'defeat'}">${icon(result.victory?'check':'shield',40)}</div><div class="eyebrow">${result.victory?'SECTOR SECURED':'RESCUE COMPLETE'}</div><h2>${r.campaignCompleted?FINAL_STORY.outroTitle:result.victory?'航道已清理':'已获救返回空间站'}</h2>${r.campaignCompleted?`<div class="campaign-end-copy">${FINAL_STORY.outro}<strong class="campaign-end-badge">最终目标已完成 · 可继续自由探索</strong></div>`:''}<p>${esc(r.message||'本次航行已记录。')}</p><div class="encounter-facts"><div><span>击毁敌机</span><strong>${result.kills}</strong></div><div><span>击毁首领</span><strong>${result.bosses}</strong></div><div><span>获得物品</span><strong>${r.loot?.length||0}</strong></div></div><div class="loot-summary"><span>${icon('credits',18)} ${state.credits-before.credits>=0?'+':''}${state.credits-before.credits} 信用点</span><span>${icon('scrap',18)} +${Math.max(0,state.scrap-before.scrap)} 合金</span>${r.income?.fuel?`<span>${icon('fuel',18)} +${r.income.fuel} 燃料</span>`:''}</div>${button('close-modal',state.pendingLoot?.length?'整理战利品':r.campaignCompleted?'继续探索':'整备舰船','ship','primary wide')}`,'result-modal');}
function help(topic='help',rank=null){
 combat?.pause();
 if(topic==='enemies')ui.enemyRank=rank===null?getEnemyRank(state.sector,state.encounter?.danger||1,state.encounter?.difficulty||getLocationInfo(state).difficulty).index:rank;
 showModal(renderHelpContent(topic,{enemyRank:ui.enemyRank}),topic==='enemies'?'enemy-guide-modal':'context-help-modal');
}
function itemHelp(id){const item=state.items.find(i=>i.id===id);if(!item)return;const d=G.resolveItem(item);showModal(`<div class="eyebrow">MODULE / INFO</div><h2>${esc(itemName(item))}</h2><div class="help-sections"><section><h3>装备效果</h3><p>${esc(d.description)}</p><p>${esc(equipmentEffect(d))}</p></section><section><h3>邻接协同</h3><p>${esc(d.synergy)}</p></section><section><h3>实例</h3><p>序列号 ${esc(item.id)} · 强化 +${item.upgradeLevel||0}</p></section></div><div class="help-topic-nav">${contextHelp(d.cargoOnly?'trade':'modes',d.cargoOnly?'贸易规则':'运行模式说明')}</div>`,'context-help-modal');}

function returnToMenu(){
 stopNavigation('menu');combat?.pause();if(hasSave)persist();closeModal();ui.screen='menu';render();window.scrollTo(0,0);
}
function continueGame(){
 if(!hasSave)return;
 closeModal();ui.screen='game';
 if(combat){$('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=false;gameAudio.setScene('battle');combat.setQuality(ui.quality);updateHud(combat.snapshot());return;}
 persist();render();
}
function refreshNewShipPreview(){
 const ship=normalizeShipIdentity(ui.newShip),dimensions=configurationDimensions(ship.configuration);
 const preview=$('#voyage-ship-preview');if(!preview)return;
 preview.innerHTML=shipArt(ship);$('#voyage-ship-name').textContent=ship.name+'号';
 $('#voyage-ship-capacity').textContent=`主仓 ${dimensions.main.usable} 格 · 货仓 ${dimensions.cargo.usable} 格`;
 $('#voyage-paint-name').textContent=SHIP_COLORS[ship.color].name;
 document.querySelectorAll('[data-action="new-ship-configuration"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.configuration===ship.configuration)));
 document.querySelectorAll('[data-action="new-ship-color"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.color===ship.color)));
}
function beginNewGame(){
 const count=$('#voyage-count');if(count&&!count.reportValidity())return;
 const config=normalizeCampaignConfig({...ui.newConfig,sectorCount:ui.newConfig.mode==='single'?1:Number(count?.value??ui.newConfig.sectorCount),sectorSize:Number($('#voyage-size')?.value??ui.newConfig.sectorSize)});
 if(!config)return notify('请选择有效的地图规模与星区数量。',true);
 ui.newConfig=config;ui.newShip=normalizeShipIdentity({...ui.newShip,name:$('#voyage-ship-name-input')?.value??ui.newShip.name});
 if(hasSave){showModal(`<div class="eyebrow">NEW VOYAGE</div><h2>开始新的航程？</h2><p>${esc(campaignSummary(config))}</p><p>${esc(ui.newShip.name)}号 · ${esc(G.SHIP_CONFIGURATIONS[ui.newShip.configuration].name)}构型 · ${SHIP_COLORS[ui.newShip.color].name}涂装</p><p>这会替换当前本地存档。如需保留旧航程，可先导出。</p><div class="modal-actions">${button('confirm-new-game','替换存档并开始','','primary')}${button('export','导出旧存档','download','subtle')}${button('close-modal','取消','','subtle')}</div>`,'new-game-confirm');return;}
 createNewGame();
}
function createNewGame(){
 const config=normalizeCampaignConfig(ui.newConfig);if(!config)return;
 stopNavigation('new-game');combat?.destroy();combat=null;battleHud=null;combatStats=null;
 state=G.createGame(undefined,config,ui.newShip);closeModal();
 Object.assign(ui,{screen:'game',page:'hangar',selected:null,lootSelected:null,income:null,node:state.map.currentId,sector:state.sector,mapView:'local',npcId:null,buy:[],sell:[],autoPreferred:true,battleSpeed:1});
 persist();render();window.scrollTo(0,0);
}
function settings(){
 combat?.pause();
 showModal(`<div class="eyebrow">SHIP COMPUTER</div><h2>系统设置</h2>${renderAudioSettings(gameAudio.getSettings())}<div class="settings-section"><div class="flight-settings-heading"><h3>自动驾驶</h3>${contextHelp('battle','自动驾驶说明')}</div><button class="flight-setting-toggle" data-action="test-autopilot" aria-label="强力自动驾驶（测试）" aria-pressed="${flightSettings.getSettings().testAutopilot}"><span>强力自动驾驶（测试）</span><span class="flight-setting-state">${flightSettings.getSettings().testAutopilot?'已开启':'已关闭'}</span><span class="flight-setting-track" aria-hidden="true"></span></button></div><div class="settings-section"><h3>战斗画质</h3><div class="quality-options">${[['high','标准'],['low','性能优先']].map(([q,l])=>button('quality',l,'',ui.quality===q?'primary':'subtle',`data-quality="${q}"`)).join('')}</div></div>${combat?'':`<div class="settings-section"><h3>本地存档</h3><div class="settings-buttons">${hasSave?button('export','导出存档','download','subtle'):''}${button('import','导入存档','upload','subtle')}</div><input id="save-import" type="file" accept="application/json,.json" hidden></div><div class="settings-section danger-zone"><div><h3>开启新航程</h3></div>${button('new-game','配置新游戏','plus','subtle')}${ui.screen==='game'?button('main-menu','返回主菜单','home','subtle'):''}</div>`}`,'settings-modal');
}

document.addEventListener('pointerdown',()=>{void gameAudio.unlock();},{capture:true});
document.addEventListener('keydown',e=>{
 void gameAudio.unlock();
 if(routeNavigator.isActive()){
  routeNavigator.cancel('cancelled');
  e.preventDefault();e.stopImmediatePropagation();
 }
},{capture:true});
document.addEventListener('click',e=>{
 const control=e.target.closest('button,[role="button"]');
 if(control&&!control.disabled&&control.getAttribute('aria-disabled')!=='true'&&control.dataset.action!=='fire-weapon')gameAudio.play('click');
});
document.addEventListener('input',e=>{
 if(e.target.id==='voyage-ship-name-input'){if(e.isComposing)return;const limited=Array.from(e.target.value).slice(0,16).join('');if(limited!==e.target.value)e.target.value=limited;ui.newShip.name=limited;refreshNewShipPreview();return;}
 if(['voyage-count','voyage-size'].includes(e.target.id)){
  const count=$('#voyage-count'),size=$('#voyage-size');
  const config=normalizeCampaignConfig({...ui.newConfig,sectorCount:ui.newConfig.mode==='single'?1:Number(count?.value),sectorSize:Number(size?.value)});
  if(config){ui.newConfig=config;$('#voyage-difficulty-preview').innerHTML=renderDifficultyPreview(config);$('#voyage-summary').textContent=campaignSummary(config);}return;
 }
 const key=e.target.dataset.audioSetting;if(!['music','effects'].includes(key))return;
 gameAudio.setSettings({[key]:Number(e.target.value)/100});
 const output=e.target.parentElement.querySelector('output');if(output)output.textContent=`${e.target.value}%`;
});
document.addEventListener('change',e=>{if(e.target.dataset.audioSetting==='effects')gameAudio.play('confirm');});
document.addEventListener('visibilitychange',()=>{gameAudio.setHidden(document.hidden);if(document.hidden)stopNavigation('hidden');});
window.addEventListener('pagehide',()=>{stopNavigation('pagehide');gameAudio.setHidden(true);});
window.addEventListener('pageshow',()=>gameAudio.setHidden(document.hidden));


document.addEventListener('dragstart',e=>{if(e.target.closest('[data-item],[data-loot-item],.exchange-item'))e.preventDefault();});
// Suppress only the click generated by the pointer that just completed a drag.
document.addEventListener('click',e=>{
 if(rotationPressPointer!==null&&e.pointerId===rotationPressPointer){rotationPressPointer=null;e.preventDefault();e.stopImmediatePropagation();return;}
 if(performance.now()>=ignoreClickUntil)return;
 if(e.detail!==0&&(e.pointerId===undefined||e.pointerId===suppressedPointer)){ignoreClickUntil=0;e.preventDefault();e.stopImmediatePropagation();}
},true);
document.addEventListener('keydown',e=>{if(ui.screen!=='game')e.stopPropagation();if(combat&&ui.screen==='game'&&!ui.modal){const key=weaponKey(e);if(key){e.preventDefault();e.stopPropagation();fireBoundWeapon(key);return;}}if(e.repeat&&(e.key==='Enter'||e.key===' ')&&e.target.closest('[data-action="fire-weapon"]')){e.preventDefault();return;}if(ui.modal&&e.key==='Tab'){const focusable=[...$('#modal-root').querySelectorAll('button:not(:disabled),input:not([hidden]),a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);const first=focusable[0],last=focusable.at(-1);if((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)){e.preventDefault();(e.shiftKey?last:first)?.focus();}return;}if(ui.modal&&combat){if(e.key==='Escape'){e.preventDefault();closeModal();}e.stopPropagation();return;}if(e.key.toLowerCase()==='r'&&inventoryOpen()&&(selectedItem()||pointerDrag?.started)){e.preventDefault();rotateSelection();}if(e.key==='Escape'&&ui.modal&&ui.modal!=='encounter-modal'){e.preventDefault();requestModalClose();}if((e.key==='Enter'||e.key===' ')&&e.target.matches('.grid-item')){e.preventDefault();e.target.click();}});
document.addEventListener('click',e=>{
 const action=e.target.closest('[data-action]');
 if(pointerDrag&&action?.dataset.action!=='rotate-drag'){e.preventDefault();return;}
 const mod=action?null:e.target.closest('[data-item]');if(mod&&!combat){const item=state.items.find(i=>i.id===mod.dataset.item);if(item){const rotation=ui.selected===item.id&&!installed(item)?ui.rotation:item.rotation||0;selectModule(item,e.detail===0?null:itemGrab(item,mod,e.clientX,e.clientY,rotation));}return;}
 const tr=e.target.closest('[data-trade-id]');if(tr){if(tr.getAttribute('aria-disabled')==='true')return notify('特殊物品不可出售。',true);const key=tr.dataset.side,id=tr.dataset.tradeId;ui[key]=ui[key].includes(id)?ui[key].filter(i=>i!==id):[...ui[key],id];render();return;}
 const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;
 if(a==='main-menu'){returnToMenu();}
 else if(a==='continue-game'){continueGame();}
 else if(a==='new-game'){stopNavigation('menu');combat?.pause();closeModal();ui.screen='new';render();window.scrollTo(0,0);}
 else if(a==='campaign-mode'){ui.newConfig=b.dataset.mode==='single'?{mode:'single',sectorCount:1,sectorSize:80}:{...DEFAULT_CAMPAIGN_CONFIG};render();}
 else if(a==='new-ship-configuration'){if(Object.hasOwn(G.SHIP_CONFIGURATIONS,b.dataset.configuration)){ui.newShip.configuration=b.dataset.configuration;refreshNewShipPreview();}}
 else if(a==='new-ship-color'){if(Object.hasOwn(SHIP_COLORS,b.dataset.color)){ui.newShip.color=b.dataset.color;refreshNewShipPreview();}}
 else if(a==='random-ship-name'){ui.newShip.name=randomShipName(Math.random,normalizeShipIdentity(ui.newShip).name);$('#voyage-ship-name-input').value=ui.newShip.name;refreshNewShipPreview();}
 else if(a==='start-new-game'){beginNewGame();}
 else if(a==='confirm-new-game'){createNewGame();}
 else if(a==='nav'){e.preventDefault();navigate(b.dataset.page);}
 else if(a==='battle-module'){if(combat){ui.battleSelected=b.dataset.moduleId;refreshBattleBay();}}
 else if(a==='module-mode'){changeModuleMode(b.dataset.moduleId,b.dataset.mode);}
 else if(a==='bind-weapon'){changeWeaponBinding(b.dataset.slot,b.dataset.moduleId);}
 else if(a==='hotkey-fire'){fireBoundWeapon(b.dataset.slot);}
 else if(a==='fire-weapon'){if(combat){const result=combat.manualFire(b.dataset.moduleId);if(!result.ok)notify(result.message,true);updateBattleBayStatus(combat.snapshot());}}
 else if(a==='deselect'){ui.selected=null;ui.lootSelected=null;refreshInventory();}
 else if(a==='rotate'){if(b.dataset.moduleId&&ui.selected!==b.dataset.moduleId)return;rotateSelection();}
 else if(a==='rotate-drag'){rotateActiveDrag();}
 else if(a==='store'){if(act(G.toCargo(state,ui.selected)))ui.selected=null;refreshInventory();}
 else if(a==='cargo-arrange'){act(G.autoArrangeCargo(state));ui.selected=null;refreshInventory();}
 else if(a==='discard'){confirmDiscard(b.dataset.moduleId||ui.selected);}
 else if(a==='discard-confirm'){if(act(G.discardItem(state,ui.discardId))){ui.selected=null;ui.discardId=null;const back=ui.discardReturn;closeModal();if(back)openLootDialog();else render();}}
 else if(a==='loot-open'){openLootDialog();}
 else if(a==='loot-select'){const item=inventoryItem(b.dataset.moduleId);if(item){ui.selected=null;ui.lootSelected=item.id;ui.rotation=item.rotation||0;ui.grab=defaultGrab(item,ui.rotation,readGridMetrics(cargoGrid()));openLootDialog();}}
 else if(a==='loot-collect'){if(act(G.collectLoot(state,b.dataset.moduleId),{quiet:true})){ui.lootSelected=null;openLootDialog();}}
 else if(a==='loot-collect-all'){let count=0;for(const item of [...state.pendingLoot])if(G.collectLoot(state,item.id).ok)count++;persist();ui.lootSelected=null;openLootDialog();notify(count?`已装入 ${count} 件物品。`:'货仓没有能放下剩余物品的空间。',!count);}
 else if(a==='loot-finish'){finishLootCollection();}
 else if(a==='loot-discard-rest'){if(act(G.discardPendingLoot(state),{quiet:true})){ui.lootSelected=null;ui.selected=null;closeModal();render();}}
 else if(a==='travel'){beginTravel();}
 else if(a==='route-detail'){showRouteDetails();}
 else if(a==='cancel-travel'){routeNavigator.cancel('cancelled');}
 else if(a==='sector'){if(act(G.newSector(state))){ui.node=state.map.currentId;ui.sector=state.sector;ui.mapView='local';ui.buy=[];ui.sell=[];ui.npcId=null;}render();centerMapNode();}
 else if(a==='map-center'){ui.mapView='local';ui.node=state.map.currentId;render();centerMapNode();}
 else if(a==='map-view'){stopNavigation('navigation');ui.mapView=b.dataset.view==='sectors'?'sectors':'local';if(ui.mapView==='sectors')ui.sector=state.sector;render();if(ui.mapView==='local')centerMapNode();}
 else if(a==='locate-gate'){ui.node=b.dataset.nodeId;ui.mapView='local';render();centerMapNode(ui.node);}
 else if(a==='npc-talk'){openNpcDialogue(b.dataset.npc);}
 else if(a==='npc-chat'){openNpcDialogue(b.dataset.npc,'chat');}
 else if(a==='npc-trade'){const npc=getNpc(state,b.dataset.npc);if(!npc)return notify('对方已离开，请返回停泊页。',true);ui.npcId=npc.id;ui.buy=[];ui.sell=[];G.getShop(state,npc.id);persist();closeModal();ui.page='trade';render();window.scrollTo(0,0);}
 else if(a==='clear-trade'){ui.buy=[];ui.sell=[];render();}
 else if(a==='confirm-trade'){if(act(G.transact(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId}))){ui.buy=[];ui.sell=[];}render();}
 else if(a==='repair'){act(G.repair(state));render();}
 else if(a==='ship-configuration'){if(act(G.switchConfiguration(state,b.dataset.configuration))){ui.selected=null;ui.grab=null;}render();}
 else if(a==='upgrade'){showUpgrade(b.dataset.key);}
 else if(a==='buy-upgrade'){const r=G.upgrade(state,b.dataset.key);act(r);closeModal();render();}
 else if(a==='help'){help();}
 else if(a==='context-help'){help(b.dataset.topic);}
 else if(a==='enemy-guide-rank'){
   const rank=Number(b.dataset.rank);if(!Number.isInteger(rank)||rank<0||rank>5)return;
   ui.enemyRank=rank;
   if(ui.modal){const scroll=$('#modal-root .modal')?.scrollTop||0;help('enemies',rank);$('#modal-root .modal').scrollTop=scroll;}
   else if(ui.page==='catalog'&&ui.catalogTab==='enemies'){const panel=$('#enemy-catalog'),scroll=panel.scrollTop;panel.innerHTML=renderEnemyGuide(rank,{embedded:true});panel.scrollTop=scroll;}
   document.querySelector(`${ui.modal?'#modal-root':'#enemy-catalog'} [data-action="enemy-guide-rank"][data-rank="${rank}"]`)?.focus({preventScroll:true});
 }
 else if(a==='item-info'){itemHelp(b.dataset.moduleId);}
 else if(a==='settings'){settings();}
 else if(a==='audio-mute'){const muted=!gameAudio.getSettings().muted;gameAudio.setSettings({muted});if(!muted)void gameAudio.unlock();b.setAttribute('aria-pressed',String(muted));b.classList.toggle('primary',!muted);b.classList.toggle('subtle',muted);b.textContent=muted?'已静音 · 开启声音':'声音已开启 · 静音';}
 else if(a==='close-modal'){if(combat)closeModal();else requestModalClose();}
 else if(a==='flight-mode'){ui.autoPreferred=b.dataset.mode==='auto';if(!ui.autoPreferred)ui.battleSpeed=1;openEncounter();}
 else if(a==='flight-speed'){ui.battleSpeed=Number(b.dataset.speed);openEncounter();}
 else if(a==='toggle-auto'){combat?.setAutopilot(!battleHud?.autopilot);}
 else if(a==='battle-speed'){combat?.setSpeed(Number(b.dataset.speed));}
 else if(a==='catalog-tab'){ui.catalogTab=b.dataset.tab==='enemies'?'enemies':'equipment';if(ui.catalogTab==='enemies')ui.enemyRank=getEnemyRank(state.sector,state.encounter?.danger||1,state.encounter?.difficulty||getLocationInfo(state).difficulty).index;render();}
 else if(a==='catalog-category'){ui.catalogCategory=b.dataset.category;render();}
 else if(a==='catalog-rarity'){ui.catalogRarity=b.dataset.rarity;render();}
 else if(a==='fight')launchBattle();
 else if(a==='escape'){const r=G.escapeEncounter(state);act(r);persist();closeModal();if(state.encounter)launchBattle();else render();}
 else if(a==='rescue'){showModal(`<div class="eyebrow">EMERGENCY RECOVERY</div><h2>放弃战斗并呼叫救援？</h2><p>所有模块保留，返回空间站，船体恢复至 55%。本次救援将收取 ${Math.min(state.credits,Math.floor(state.credits*.12)+40)} 信用点。</p><div class="modal-actions">${button('confirm-rescue','确认救援','','danger')}${button('close-modal','继续等待','','subtle')}</div>`);}
 else if(a==='confirm-rescue'){closeModal();finishBattle({victory:false,hull:0,kills:battleHud?.kills||0,bosses:battleHud?.bosses||0});}
 else if(a==='pause')combat?.pause();
 else if(a==='resume')combat?.resume();
 else if(a==='retreat'){const r=G.escapeEncounter(state);act(r);persist();if(!state.encounter){combat?.destroy();combat=null;if(battleHud)state.hull=Math.max(1,battleHud.hull);persist();ui.page='map';render();}else {const retreat=document.querySelector('[data-action="retreat"]');if(retreat){retreat.disabled=true;retreat.textContent='航道已锁定';}combat?.resume();}}
 else if(a==='test-autopilot'){const chosen=flightSettings.setTestAutopilot(!flightSettings.getSettings().testAutopilot);combat?.setTestAutopilot(chosen.testAutopilot);b.setAttribute('aria-pressed',String(chosen.testAutopilot));b.querySelector('.flight-setting-state').textContent=chosen.testAutopilot?'已开启':'已关闭';}
 else if(a==='quality'){ui.quality=b.dataset.quality;combat?.setQuality(ui.quality);try{localStorage.setItem('frontier-quality',ui.quality);}catch{}settings();}
 else if(a==='export'){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`边境漫游者-第${state.day}日.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('存档已导出');}
 else if(a==='import'){($('#modal-root #save-import')||$('#menu-save-import'))?.click();}

});
function showUpgrade(key){const level=state.ship.upgrades[key]||0;const info=G.getUpgradeInfo?.(state,key);const labels={hull:'结构加固',grid:'舱体扩建',scanner:'导航阵列'};showModal(`<div class="eyebrow">SHIPYARD UPGRADE</div><h2>${labels[key]} · 等级 ${level+1}</h2><p>${info?.description||{hull:'增加 35 点最大船体，提高战斗容错。',grid:'永久扩大舰载格仓，安装更多模块。',scanner:'增强导航扫描，提高逃离能力。'}[key]}</p><div class="upgrade-price">${info?`${icon('credits',20)} ${fmt(info.credits??info.cost?.credits)} 信用点 &nbsp; ${icon('scrap',20)} ${fmt(info.scrap??info.cost?.scrap)} 合金`:'点击升级会校验并扣除当前等级所需信用点与合金。'}</div><div class="modal-actions">${button('buy-upgrade','确认升级','plus','primary',`data-key="${key}" ${info?.maxed||state.credits<info?.credits||state.scrap<info?.scrap?'disabled':''}`)}${button('close-modal','取消','','subtle')}</div>`);}
document.addEventListener('change',async e=>{if(!['save-import','menu-save-import'].includes(e.target.id)||!e.target.files[0])return;try{const text=await e.target.files[0].text();if(text.length>8000000)throw new Error('文件过大');const imported=JSON.parse(text);if(G.validateState){if(!G.validateState(imported))throw new Error('无效存档');}else if(imported.version!==1||!Array.isArray(imported.items)||!imported.map?.nodes||!imported.ship?.upgrades||!Number.isFinite(imported.credits))throw new Error('无效存档');const previous=state;try{G.computeStats(imported);stopNavigation('import');combat?.destroy();combat=null;battleHud=null;state=imported;persist();closeModal();ui.screen='game';ui.income=null;ui.lootSelected=null;ui.page='hangar';ui.selected=null;ui.node=state.map.currentId;ui.sector=state.sector;ui.mapView='local';ui.npcId=null;ui.buy=[];ui.sell=[];render();notify('存档已恢复');}catch(err){state=previous;throw err;}}catch{notify('导入失败：请使用本游戏导出的有效 JSON 存档。',true);}});
render();

function inspectModule(target){
 const id=target.dataset.item||target.dataset.tradeId;
 const item=state.items.find(i=>i.id===id)||(ui.page==='trade'?G.getShop(state,ui.npcId).find(i=>i.id===id):null);
 if(!item||ui.modal||combat||pointerDrag?.started||ui.selected===id||performance.now()<ignoreClickUntil||window.innerWidth<721)return;
 const d=G.resolveItem(item);document.getElementById('item-tooltip')?.remove();
 const tip=document.createElement('div');tip.id='item-tooltip';tip.setAttribute('role','tooltip');
 tip.style.cssText=rarityStyle(item.type);
 tip.innerHTML=`<div class="tooltip-title">${moduleArt(item.type)}<div><strong>${esc(itemName(item))}</strong><small>${rarityOf(item.type).label} · ${categoryNames[d.category]} · ${d.cargoOnly?'货仓专用':G.getShape(item.type).length+' 格'}</small></div></div><p class="tooltip-effect">${equipmentEffect(d)}</p><div class="tooltip-synergy">${icon('bolt',14)} ${esc(d.synergy)}</div>`;
 document.body.append(tip);const r=target.getBoundingClientRect();tip.style.left=`${Math.max(12,Math.min(window.innerWidth-300,r.right+12))}px`;tip.style.top=`${Math.max(12,Math.min(window.innerHeight-tip.offsetHeight-16,r.top))}px`;
}
document.addEventListener('pointerover',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))inspectModule(item);});
document.addEventListener('pointerout',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))document.getElementById('item-tooltip')?.remove();});
document.addEventListener('focusin',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item)inspectModule(item);});
document.addEventListener('focusout',()=>document.getElementById('item-tooltip')?.remove());
document.addEventListener('scroll',()=>document.getElementById('item-tooltip')?.remove(),true);

function insideRect(x,y,r){return r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
function clearDragVisuals(){
 document.getElementById('drag-ghost')?.remove();clearPlacementPreview();
 document.querySelectorAll('.drag-source').forEach(n=>n.classList.remove('drag-source'));
 document.querySelectorAll('.component-rotate.grid-rotate,.component-rotate.cargo-rotate').forEach(n=>n.hidden=false);
}
function gridContains(metrics,x,y){
 const p=gridPoint(metrics,x,y);if(!p)return false;
 return p.x>=0&&p.y>=0&&p.x<metrics.columns-metrics.columnGap/(metrics.cellWidth+metrics.columnGap)&&p.y<metrics.rows-metrics.rowGap/(metrics.cellHeight+metrics.rowGap);
}
function gridAtPoint(x,y){
 const grid=document.elementsFromPoint(x,y).find(n=>!n.closest('#drag-ghost'))?.closest('#ship-grid,.cargo-grid[data-grid="cargo"]');
 return activeGrids().includes(grid)&&gridContains(readGridMetrics(grid),x,y)?grid:null;
}
function dragGrid(d){return gridAtPoint(d.clientX,d.clientY)||d.sourceGrid||cargoGrid()||$('#ship-grid');}
function drawDragGhost(d){
 let ghost=document.getElementById('drag-ghost');
 if(!ghost){ghost=document.createElement('div');ghost.id='drag-ghost';document.body.append(ghost);}
 ghost.className=`rarity-surface${d.inventory?' grid-drag-ghost':''}`;ghost.style.cssText=rarityStyle(d.item.type);
 if(d.inventory){
  const m=readGridMetrics(dragGrid(d)),shape=G.getShape(d.item.type,d.rotation),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
  ghost.style.setProperty('--iw',w);ghost.style.setProperty('--ih',h);ghost.style.setProperty('--slot-gap',`${m.columnGap}px`);
  ghost.style.width=`${w*m.cellWidth+(w-1)*m.columnGap}px`;ghost.style.height=`${h*m.cellHeight+(h-1)*m.rowGap}px`;
  ghost.innerHTML=`${renderSlotItemContents(d.item,{rotation:d.rotation})}<button class="component-rotate drag-rotate" data-action="rotate-drag" aria-label="旋转拖动中的组件" title="旋转 90°">${icon('rotate',17)}</button>`;
 }else ghost.innerHTML=`${moduleArt(d.item.type)}<span>${esc(itemName(d.item))}</span>`;
}
function updateDragVisual(d){
 const ghost=document.getElementById('drag-ghost');if(!ghost)return;
 clearPlacementPreview();
 if(d.inventory){
  const grid=dragGrid(d),m=readGridMetrics(grid),x=d.clientX-d.grab.x*(m.cellWidth+m.columnGap),y=d.clientY-d.grab.y*(m.cellHeight+m.rowGap),shape=G.getShape(d.item.type,d.rotation),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
  ghost.style.width=`${w*m.cellWidth+(w-1)*m.columnGap}px`;ghost.style.height=`${h*m.cellHeight+(h-1)*m.rowGap}px`;ghost.style.setProperty('--slot-gap',`${m.columnGap}px`);
  ghost.style.left=`${x}px`;ghost.style.top=`${y}px`;
  ghost.classList.remove('placement-valid','placement-invalid');
  const destination=gridAtPoint(d.clientX,d.clientY);
  if(destination){const p=dragPlacement(m,d.clientX,d.clientY,d.grab),good=paintPlacement(d.item,p.x,p.y,d.rotation,destination);ghost.classList.add(good?'placement-valid':'placement-invalid');}
  const rotate=ghost.querySelector('.drag-rotate');
  if(rotate){rotate.style.right='auto';rotate.style.top=`${Math.max(8-y,Math.min(ghost.offsetHeight+8,window.innerHeight-52-y))}px`;rotate.style.left=`${Math.max(8-x,Math.min(ghost.offsetWidth-44,window.innerWidth-52-x))}px`;}
 }else{
  ghost.style.left=`${d.clientX-d.cardGrab.x*ghost.offsetWidth}px`;ghost.style.top=`${d.clientY-d.cardGrab.y*ghost.offsetHeight}px`;
  const drop=$('#offer-drop');if(drop&&insideRect(d.clientX,d.clientY,drop.getBoundingClientRect()))drop.classList.add('drag-over');
 }
}
function rotateActiveDrag(){
 const d=pointerDrag;if(!d?.started||!d.inventory||state.encounter)return;
 d.grab=rotateGrab(G.getShape(d.item.type,d.rotation),d.grab,1,readGridMetrics(dragGrid(d)));d.rotation=(d.rotation+1)%4;
 ui.grab=d.grab;ui.rotation=d.rotation;drawDragGhost(d);updateDragVisual(d);
}
function releaseDragCapture(d){if(d.target.hasPointerCapture?.(d.pointerId))d.target.releasePointerCapture(d.pointerId);}
function restoreDragSelection(d){
 if(!d.inventory)return;
 ui.selected=d.pending?null:d.id;ui.lootSelected=d.pending?d.id:null;ui.rotation=d.initialRotation;ui.grab=d.initialGrab;
}
function cancelDrag(){
 const d=pointerDrag;if(!d)return;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();
 if(d.started){restoreDragSelection(d);refreshInventory();}
}
document.addEventListener('pointerdown',e=>{
 ignoreClickUntil=0;suppressedPointer=null;rotationPressPointer=null;
 const action=e.target.closest('[data-action]');
 if(action?.dataset.action==='rotate-drag'&&pointerDrag?.started&&e.pointerId!==pointerDrag.pointerId){e.preventDefault();rotationPressPointer=e.pointerId;rotateActiveDrag();return;}
 if(e.button!==0||combat||(ui.modal&&ui.modal!=='loot-modal')||pointerDrag)return;
 const rotate=action?.dataset.action==='rotate'&&action.dataset.moduleId,lootAction=action?.dataset.action==='loot-select';
 if(action&&!rotate&&!lootAction)return;
 const scope=ui.modal==='loot-modal'?$('#modal-root'):$('#app');
 const target=rotate?scope.querySelector(`[data-item="${CSS.escape(rotate)}"]`):e.target.closest('[data-item],[data-loot-item],.exchange-item');if(!target)return;
 const id=target.dataset.item||target.dataset.lootItem||target.dataset.tradeId,side=target.dataset.side,item=inventoryItem(id)||(side==='buy'?G.getShop(state,ui.npcId).find(i=>i.id===id):null);
 if(!item||target.getAttribute('aria-disabled')==='true')return;
 const pending=isLootItem(item),inventory=inventoryOpen(),rotation=pending&&ui.lootSelected===id?ui.rotation:item.rotation||0;
 const grab=inventory?itemGrab(item,target,e.clientX,e.clientY,rotation):null;if(inventory&&!grab)return;
 const rect=target.getBoundingClientRect();
 pointerDrag={target,id,side,item,inventory,pending,sourceGrid:target.closest('#ship-grid,.cargo-grid[data-grid="cargo"]'),startX:e.clientX,startY:e.clientY,clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,pointerType:e.pointerType,rotation,initialRotation:rotation,grab,initialGrab:grab,cardGrab:{x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height},started:false};
});
document.addEventListener('pointermove',e=>{
 const d=pointerDrag;if(!d||e.pointerId!==d.pointerId)return;
 d.clientX=e.clientX;d.clientY=e.clientY;
 if(!d.started&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<(d.pointerType==='touch'?9:6))return;
 e.preventDefault();
 if(!d.started){
  d.started=true;document.getElementById('item-tooltip')?.remove();d.target.setPointerCapture?.(d.pointerId);d.target.classList.add('drag-source');
  if(d.inventory){
   ui.selected=d.pending?null:d.id;ui.lootSelected=d.pending?d.id:null;ui.rotation=d.rotation;ui.grab=d.grab;
   document.querySelectorAll('[data-item]').forEach(n=>n.classList.toggle('selected',n.dataset.item===d.id));
   document.querySelectorAll('.component-rotate.grid-rotate,.component-rotate.cargo-rotate').forEach(n=>n.hidden=true);
  }
  drawDragGhost(d);
 }
 updateDragVisual(d);
},{passive:false});
document.addEventListener('pointerup',e=>{
 const d=pointerDrag;if(!d||e.pointerId!==d.pointerId)return;
 pointerDrag=null;releaseDragCapture(d);
 if(!d.started)return;
 e.preventDefault();ignoreClickUntil=performance.now()+300;suppressedPointer=e.pointerId;clearDragVisuals();
 if(d.inventory){
  restoreDragSelection(d);const grid=gridAtPoint(e.clientX,e.clientY);
  if(grid){const p=dragPlacement(readGridMetrics(grid),e.clientX,e.clientY,d.grab);if(act(placeSelection(d.item,grid,p.x,p.y,d.rotation),{quiet:true})){ui.rotation=d.rotation;ui.grab=d.grab;if(d.pending){ui.lootSelected=null;ui.selected=d.id;}}}
  refreshInventory();
 }else{
  const drop=$('#offer-drop');if(drop&&insideRect(e.clientX,e.clientY,drop.getBoundingClientRect())&&d.side&&!ui[d.side].includes(d.id))ui[d.side].push(d.id);
  render();
 }
});
document.addEventListener('pointercancel',e=>{if(e.pointerId===pointerDrag?.pointerId)cancelDrag();});
document.addEventListener('lostpointercapture',e=>{const d=pointerDrag;if(d&&e.pointerId===d.pointerId&&e.target===d.target&&!d.target.hasPointerCapture(d.pointerId))cancelDrag();});
window.addEventListener('blur',cancelDrag);
window.addEventListener('resize',cancelDrag);
function flightOptions(st){
 const auto=ui.autoPreferred;
 return `<div class="flight-options"><div class="flight-options-heading">${icon('cpu',18)}<span>驾驶模式</span><b>${AI_NAMES[st.aiLevel]||AI_NAMES[1]}</b>${auto&&flightSettings.getSettings().testAutopilot?'<span class="test-pilot-badge">测试驾驶</span>':''}</div><div class="mode-controls"><button data-action="flight-mode" data-mode="auto" aria-pressed="${!!auto}" >${icon('cpu',16)}自动驾驶</button><button data-action="flight-mode" data-mode="manual" aria-pressed="${!auto}">${icon('ship',16)}手动驾驶</button></div><div class="flight-speed-row"><span>观战速度</span><div class="speed-controls">${[1,2,4].map(n=>`<button data-action="flight-speed" data-speed="${n}" aria-pressed="${(auto?ui.battleSpeed:1)===n}" ${auto?'':'disabled'}>${n}×</button>`).join('')}</div></div><div class="flight-help">${contextHelp('enemies','敌舰识别')}${contextHelp('battle','驾驶说明')}</div></div>`;
}
function catalogShape(shape){return renderSlotFootprint(shape,{label:`${shape.length} 格占用形状`,className:'catalog-shape'});}
function equipmentEffect(d){
 if(d.cargoOnly)return '贸易货物 · 货仓专用';
 const effects=Object.entries(d.stats).map(([key,value])=>key==='aiLevel'?AI_NAMES[value]:key==='aiDamageBonus'?`火控伤害 +${pct(value)}%`:key.endsWith('Reduction')?`${statNames[key]} ${precise(value)}`:key==='regen'?`能量恢复 +${precise(value)}/秒`:key==='repair'?`胜利后恢复 ${value} 船体`:key==='scanner'?`扫描 +${value}（逃离 +${value*4} 个百分点）`:`${statNames[key]||key} +${precise(value)}`);
 if(d.weapon?.behavior==='emp')return `清除敌弹与非首领单位 · 首领伤害 ${precise(d.stats.beam)} · ${d.weapon.interval}s 充能 · 独立供能`;
 if(d.weapon?.behavior==='sustained')return `照射 ${d.weapon.duration}s · 每 ${d.weapon.tickInterval}s 伤害 ${precise(d.stats.beam)} · ${d.weapon.interval}s 充能 · 独立供能`;
 if(d.category==='weapon'){const attack=d.stats.beam?'beam':d.stats.kinetic?'kinetic':'missile',interval={beam:.25,kinetic:.32,missile:1.15}[attack],energy={beam:1.05,kinetic:.8,missile:4}[attack];effects.push(`${interval} 秒 / 发`,`${energy} 电能 / 发`);}
 return effects.length?effects.join(' · '):'通过邻接增强光束武器';
}
function catalogEntries(){
 const query=ui.catalogQuery.trim().toLowerCase();
 return Object.entries(G.CATALOG).filter(([,d])=>(ui.catalogCategory==='all'||d.category===ui.catalogCategory)&&(ui.catalogRarity==='all'||d.rarity===ui.catalogRarity)&&(!query||`${d.name} ${d.description} ${d.synergy} ${categoryNames[d.category]} ${G.RARITIES[d.rarity].label} ${G.RARITIES[d.rarity].name}`.toLowerCase().includes(query)));
}
function catalogRows(){
 const items=catalogEntries();
 return items.length?items.map(([key,d])=>`<tr style="${rarityStyle(key)}"><td><div class="catalog-name"><span class="catalog-art rarity-surface" style="${rarityStyle(key)}">${moduleArt(key)}</span><div><strong>${esc(d.name)}</strong><small>${categoryNames[d.category]}</small>${rarityBadge(key)}</div></div></td><td><div class="catalog-footprint">${catalogShape(d.shape)}<span>${d.cargoOnly?'货仓专用':d.shape.length+' 格'}</span></div></td><td class="catalog-price">${fmt(d.price)}${d.untradeable?'<small class="special-item-tag">赠送 · 不可出售</small>':d.rarity==='red'?`<small class="reserved-label">${key==='beam_red'?'最终目标奖励':'暂未开放获取'}</small>`:''}</td><td><strong>${equipmentEffect(d)}</strong></td><td>${esc(d.synergy)}</td></tr>`).join(''):'<tr><td colspan="5" class="catalog-empty">没有符合条件的装备，换个名称、稀有度或分类试试。</td></tr>';
}
function catalogTabs(){return `<div class="map-view-tabs catalog-view-tabs" role="group" aria-label="图鉴类别">${[['equipment','装备'],['enemies','敌舰']].map(([tab,label])=>`<button data-action="catalog-tab" data-tab="${tab}" aria-pressed="${ui.catalogTab===tab}">${label}</button>`).join('')}</div>`;}
function catalogPage(){
 if(ui.catalogTab==='enemies')return `${pageHead('ENEMY DATABASE','敌舰图鉴','',catalogTabs())}<section class="panel enemy-catalog-panel" id="enemy-catalog">${renderEnemyGuide(ui.enemyRank,{embedded:true})}</section>`;
 return `${pageHead('MODULE DATABASE / REV.05','装备图鉴','',`${catalogTabs()}<span class="catalog-count">${Object.keys(G.CATALOG).length}<small>种物品已收录</small></span>`)}<section class="panel catalog-panel"><div class="catalog-toolbar"><div class="catalog-categories">${[['all','全部'],...Object.entries(categoryNames)].map(([key,label])=>`<button data-action="catalog-category" data-category="${key}" aria-pressed="${ui.catalogCategory===key}">${label}</button>`).join('')}</div><label class="catalog-search">${icon('scan',17)}<input id="catalog-search" type="search" placeholder="搜索名称、效果或协同" aria-label="搜索装备" value="${esc(ui.catalogQuery)}"></label></div><div class="rarity-filters" aria-label="按稀有度筛选"><button data-action="catalog-rarity" data-rarity="all" aria-pressed="${ui.catalogRarity==='all'}">全部稀有度</button>${Object.entries(G.RARITIES).map(([key,r])=>`<button data-action="catalog-rarity" data-rarity="${key}" aria-pressed="${ui.catalogRarity===key}" style="--rarity-color:${r.color};--rarity-bg:${r.bg}"><i></i>${r.label} · ${r.name}</button>`).join('')}<span id="catalog-result-count">${catalogEntries().length} 件</span></div><div class="catalog-table-wrap"><table class="catalog-table"><thead><tr><th scope="col">装备 / 稀有度</th><th scope="col">占格形状</th><th scope="col">基础价格</th><th scope="col">装配效果</th><th scope="col">相邻协同</th></tr></thead><tbody id="catalog-rows">${catalogRows()}</tbody></table></div></section>`;
}
function bindCatalog(){
 $('#catalog-search')?.addEventListener('input',e=>{ui.catalogQuery=e.target.value;$('#catalog-rows').innerHTML=catalogRows();$('#catalog-result-count').textContent=catalogEntries().length+' 件';});
}
