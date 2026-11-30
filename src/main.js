import * as G from './game.js';
import { icon, moduleArt, shipArt, portraitArt, npcPortrait } from './art.js';
import { getCommercialNpcs, getNpc, getNpcDialogue } from './npcs.js';
import { startCombat } from './combat.js';
import { renderStarMap, renderMapLegend } from './star-map.js';
import { previewLoadout, suggestedPlacement } from './loadout-preview.js';
import { renderBattleBay } from './battle-bay.js';

let state = G.loadGame() || G.createGame();
const ui = { page: 'hangar', selected: null, battleSelected: null, rotation: 0, node: state.map.currentId, npcId: null, buy: [], sell: [], modal: null, quality: readQuality(), autoPreferred: true, battleSpeed: 1, catalogCategory: 'all', catalogRarity: 'all', catalogQuery: '' };
let combat = null, dragging = null, battleHud = null, toastTimer, saveNotice = true;
let combatStats=null,modalReturnFocus=null;
let pointerDrag=null,ignoreClickUntil=0,previewKey='';
const $ = s => document.querySelector(s);
function readQuality(){try{return localStorage.getItem('frontier-quality')||'high';}catch{return 'high';}}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
const pct = n => Math.round(n * 100);
const precise = n => Number((Number(n)||0).toFixed(2)).toLocaleString('zh-CN');
const itemName = item => `${G.resolveItem(item).name}${item.upgradeLevel>0?' +'+item.upgradeLevel:''}`;
const currentNode = () => state.map.nodes.find(n => n.id === state.map.currentId);
const installed = i => Number.isInteger(i.x) && Number.isInteger(i.y);
const categoryNames = {weapon:'武装系统',energy:'能源系统',defense:'防御系统',engine:'动力系统',utility:'辅助系统',ai:'驾驶智能',commodity:'贸易货物'};
const typeNames = { station:'贸易空间站', combat:'敌对巡逻区', salvage:'残骸打捞场', anomaly:'异常信号', gate:'星际跃迁门' };
const statNames = {beam:'光束火力',kinetic:'实弹火力',missile:'导弹 / 无人机',energy:'电池容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'防空处理量',shieldReduction:'护盾固定减伤',armorReduction:'装甲固定减伤',antiAirReduction:'防空固定减伤',maxHull:'船体上限',weaponCount:'独立武器数',fireEnergyPerSecond:'自动火力耗能 / 秒',escapeChance:'逃离概率',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶智能等级'};
const statIcons = {beam:'beam',kinetic:'target',missile:'missile',energy:'bolt',regen:'bolt',shield:'shield',armor:'armor',antiAir:'target',speed:'engine',scanner:'scan',repair:'upgrade',aiLevel:'cpu',shieldReduction:'shield',armorReduction:'armor',antiAirReduction:'target',maxHull:'ship',weaponCount:'target',fireEnergyPerSecond:'bolt'};
const MODE_NAMES={off:'关闭',on:'启动',auto:'自动发射',manual:'手动发射'};
const AI_NAMES=['未接入','辅助驾驶','战术规避','预测规划'];
function notify(text, bad = false) { const el=$('#toast-root'); el.innerHTML=`${icon(bad?'close':'check',18)}<span>${esc(text)}</span>`; el.className=`visible ${bad?'bad':''}`; clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.className='',3600); }
function persist() { try { const r=G.saveGame(state); if(r===false || r?.ok===false) throw new Error(); } catch { if(saveNotice) notify('浏览器存储不可用，请在设置中导出存档。',true); saveNotice=false; } }
function act(result, {quiet=false}={}) { if(!quiet || !result.ok) notify(result.message || (result.ok?'操作完成':'操作失败'),!result.ok); if(result.ok) persist(); return result.ok; }
function navigate(page) { if(combat) return notify('战斗进行中，请先完成战斗或从暂停菜单撤离。',true); ui.page=page; if(page!=='trade')ui.npcId=null; ui.selected=null; ui.buy=[];ui.sell=[];render();window.scrollTo(0,0); }
function resource(name,value,label){return `<div class="resource">${icon(name,18)}<div><span>${label}</span><strong>${value}</strong></div></div>`;}
function render() {
  previewKey='';
  document.getElementById('item-tooltip')?.remove();
  if(ui.page==='trade'&&!getNpc(state,ui.npcId)){ui.page='commercial';ui.npcId=null;ui.buy=[];ui.sell=[];}
  const node=currentNode(), st=G.computeStats(state);
  $('#app').innerHTML=`<div class="app-shell">
  <aside class="sidebar"><a class="brandmark" href="#" data-action="nav" data-page="hangar" aria-label="舰船整备">${icon('ship',30)}</a><div class="nav-group">${[['hangar','ship','舰船'],['map','map','星图'],['commercial','trade','商业区'],['upgrade','upgrade','船坞'],['catalog','catalog','图鉴']].map(([p,i,l])=>`<button class="nav-item ${(ui.page===p||(p==='commercial'&&ui.page==='trade'))?'active':''}" data-action="nav" data-page="${p}" title="${l}">${icon(i,23)}<span>${l}</span></button>`).join('')}</div><div class="sidebar-bottom"><button class="nav-item" data-action="help">${icon('help',21)}<span>指南</span></button><button class="nav-item" data-action="settings" aria-label="设置">${icon('settings',21)}</button></div></aside>
  <div class="main-shell"><header class="topbar"><div class="brand"><strong>边境漫游者<span class="alpha">ALPHA</span></strong><small>FRONTIER DRIFTER</small></div><div class="top-location"><span class="signal-dot"></span>${esc(node.name)}<span class="muted">/</span><span class="muted">${typeNames[node.type]}</span></div><div class="resources">${resource('credits',fmt(state.credits),'信用点')}${resource('scrap',fmt(state.scrap),'合金')}${resource('fuel',`${state.fuel}<em> / ${state.maxFuel||12}</em>`,'跃迁燃料')}</div><button class="mobile-settings icon-button" data-action="settings" aria-label="设置">${icon('settings',18)}</button><div class="captain">${portraitArt('captain')}<span>船长<small>航行日 ${state.day}</small></span></div></header>
  <main class="content ${ui.page==='battle'?'combat-content':''}">${ui.page==='hangar'?hangar(st):ui.page==='map'?mapPage(st):ui.page==='commercial'?commercialPage():ui.page==='trade'?tradePage():ui.page==='upgrade'?upgradePage(st):ui.page==='catalog'?catalogPage():battlePage(st)}</main>
  <footer class="statusbar"><span><i class="signal-dot"></i>${ui.page==='battle'?'战斗遥测已连接':'舰载系统在线'}</span><span>${ui.page==='hangar'?'拖动模块安装 · R 旋转 · 点击模块查看详情':ui.page==='map'?'选择相邻星系规划航线 · 空间站免费补充燃料':ui.page==='commercial'?'与停靠人员交谈 · 空间站内禁止武力行为':ui.page==='trade'?'点击或拖动双方模块放入交换区，确认后结算差价':ui.page==='battle'?'方向键 / 拖动立即手动接管 · P 暂停':ui.page==='catalog'?'基础属性来自模块 · 加成取决于实际邻接关系':'全局升级永久生效 · 模块布局决定作战能力'}</span><span>${icon('save',12)} 本地自动存档 <b>v0.5</b></span></footer></div></div>`;
  if(ui.page==='map') bindMap();
  if(ui.page==='hangar') bindGrid();
  if(ui.page==='trade') bindTrading();
  if(ui.page==='catalog') bindCatalog();
  if(state.encounter && !combat && !ui.modal && ui.page!=='battle') openEncounter();
}
function pageHead(eyebrow,title,subtitle,action=''){return `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;}
function panelHead(title,sub='',right=''){return `<div class="panel-heading"><div><h2>${title}</h2>${sub?`<span>${sub}</span>`:''}</div>${right}</div>`;}
function button(action,label,ico='',cls='',extra=''){return `<button class="btn ${cls}" data-action="${action}" ${extra}>${ico?icon(ico,17):''}${label}</button>`;}
function hangar(st) {
 const cargo=state.items.filter(i=>!installed(i));
 const selected=state.items.find(i=>i.id===ui.selected);
 const used=state.items.filter(installed).reduce((a,i)=>a+G.getShape(i.type,i.rotation).length,0);
 let total=0;for(let y=0;y<state.ship.gridHeight;y++)for(let x=0;x<state.ship.gridWidth;x++)if(G.isCellAvailable(state,x,y))total++;
 return `${pageHead('SHIP MANAGEMENT','舰船整备','一艘船，一片星海。你的旅程由每一块模块开始。',button('nav','探索星图','map','primary','data-page="map"'))}
 ${hangarAiBrief(st)}<div class="hangar-layout"><section class="panel ship-panel"><div class="ship-identity"><span class="tag teal">轻型探索舰</span><span class="mono muted">PF-07</span></div><h2>${esc(state.ship.name)}<span>号</span></h2><p class="muted">PEREGRINE · PATHFINDER CLASS</p><div class="ship-visual"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="ship-axis"></div>${shipArt()}<span class="ship-callout callout-top">舰载模块阵列 <i></i></span><span class="ship-callout callout-bottom">化学推进器 <i></i></span><span class="scan-label">SYSTEM SCAN COMPLETE</span></div><div class="hull-label"><span>船体完整度</span><b>${fmt(state.hull)} <span>/ ${st.maxHull}</span></b></div><div class="progress-track"><i style="width:${Math.min(100,state.hull/st.maxHull*100)}%"></i></div><div class="ship-info"><span>当前状态</span><strong>${state.hull/st.maxHull>.6?'适航 · 系统正常':'需检修 · 船体受损'}</strong></div>${button('nav','前往船坞','upgrade','subtle wide','data-page="upgrade"')}</section>
 <section class="panel equipment-panel">${panelHead('舰载模块','启用模块提供属性',`<span class="capacity mono">${used}<span> / ${total} 格</span></span>`)}<div class="equipment-toolbar"><div class="legend"><span><i class="legend-square teal"></i>已安装</span><span><i class="legend-square"></i>可用槽位</span></div><button class="text-button" data-action="help">${icon('help',15)} 如何装配</button></div><div class="grid-surround"><span class="grid-coordinates">BAY 01 / MODULE MATRIX</span>${inventoryGrid()}<div class="grid-hint">${selected?`${icon(G.resolveItem(selected).cargoOnly?'cargo':'rotate',14)} 已选择 ${esc(itemName(selected))} · ${G.resolveItem(selected).cargoOnly?'货仓专用，前往商业区交易':'点击空格放置，按 R 旋转'}`:`${icon('cargo',15)} 拖动下方货仓模块，定制你的舰船`}</div></div><div class="synergy-strip">${icon('bolt',20)}<div><strong>${st.synergies.length} 组邻接协同已激活</strong><span>${st.synergies.length?esc(st.synergies.map(s=>s.name).join(' · ')):'相邻的兼容模块可以提供额外加成'}</span></div><span class="synergy-link">LINK</span></div><div class="cargo-heading"><h3>${icon('cargo',17)}备用货仓 <span>${cargo.length}</span></h3><span>仅存储 · 不提供属性</span></div><div class="cargo-list" id="cargo-drop" aria-label="备用货仓">${cargo.length?cargo.map(i=>moduleCard(i)).join(''):`<div class="empty-cargo">拖入已安装模块可卸载到货仓</div>`}<div class="cargo-placeholder">${icon('plus',22)}</div></div></section>
 <aside class="right-stack"><section id="loadout-preview" class="panel loadout-preview" ${selected?'':'hidden'}>${selected?initialPreviewMarkup(selected):''}</section>${selected?itemDetail(selected):statsPanel(st)}<section class="panel tip-panel"><div class="eyebrow">舰长备忘</div><h3>${selected?'布局即战术':'让装备相互照应'}</h3><p>${selected?'模块可旋转，形状不可重叠。把暂时用不到的装备移入货仓，为新的组合留出空间。':'把电池放在光束炮旁，提升能量武器输出；反应堆连接电池可加快恢复。'}</p><div class="tip-illustration"><span>${moduleArt('beam')}</span><i>+</i><span>${moduleArt('battery')}</span>${icon('bolt',18)}</div></section></aside></div>`;
}
function inventoryGrid(){
 const w=state.ship.gridWidth,h=state.ship.gridHeight;
 const cells=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++)cells.push(`<button class="grid-cell ${G.isCellAvailable(state,x,y)?'':'unavailable'}" style="grid-column:${x+1};grid-row:${y+1}" data-x="${x}" data-y="${y}" aria-label="装配格 ${x+1}, ${y+1}" ${G.isCellAvailable(state,x,y)?'':'disabled'}></button>`);
 const items=state.items.filter(installed).map(i=>{const def=G.resolveItem(i),shape=G.getShape(i.type,i.rotation),bw=Math.max(...shape.map(c=>c[0]))+1,bh=Math.max(...shape.map(c=>c[1]))+1;return `<div class="grid-item rarity-surface ${def.mode==='off'?'module-off':''} ${ui.selected===i.id?'selected':''}" draggable="false" role="button" tabindex="0" aria-label="${esc(itemName(i))}，${rarityOf(i.type).label}，已安装，${MODE_NAMES[def.mode]}" data-item="${i.id}" style="${rarityStyle(i.type)};grid-column:${i.x+1}/span ${bw};grid-row:${i.y+1}/span ${bh};--iw:${bw};--ih:${bh}">${shape.map(([x,y])=>`<span class="item-tile" style="left:${x/bw*100}%;top:${y/bh*100}%;width:${100/bw}%;height:${100/bh}%"></span>`).join('')}<span class="item-art" style="left:50%;top:50%;width:calc(100% * ${(i.rotation%2?bh:bw)/bw} - 12px);height:calc(100% * ${(i.rotation%2?bw:bh)/bh} - 12px);transform:translate(-50%,-50%) rotate(${i.rotation*90}deg)">${moduleArt(i.type)}</span><span class="item-indicator mode-${def.mode}"></span>${def.mode==='off'||def.mode==='manual'?`<span class="hangar-mode-badge">${def.mode==='off'?'关':'手动'}</span>`:''}</div>`;});
 return `<div id="ship-grid" class="ship-grid" style="--cols:${w};--rows:${h}">${cells.join('')}${items.join('')}</div>`;
}
function moduleCard(i,extra='') { const d=G.resolveItem(i);return `<button class="module-card rarity-surface ${ui.selected===i.id?'selected':''}" draggable="false" data-item="${i.id}" style="${rarityStyle(i.type)}" ${extra}><span class="module-art">${moduleArt(i.type)}</span><strong>${esc(itemName(i))}</strong><span>${rarityOf(i.type).label} · ${d.cargoOnly?'货仓专用':G.getShape(i.type).length+' 格'} · ${categoryNames[d.category]}</span></button>`;}
function statsPanel(st){return `<section class="panel stats-panel">${panelHead('作战概览','每门武器独立开火与结算')}<div class="power-summary"><span>单轮合计火力</span><strong>${fmt(st.beam+st.kinetic+st.missile)}<small>FP</small></strong></div><div class="weapon-summary"><span>${st.weaponCount} / ${st.installedWeaponCount} 门启用</span><b>自动耗能 ${precise(st.fireEnergyPerSecond)} / 秒</b></div><div class="stat-group"><h3>火力输出</h3>${statLine('beam',st.beam,'cyan')}${statLine('kinetic',st.kinetic,'amber')}${statLine('missile',st.missile,'coral')}</div><div class="defense-summary">${[['shield','shieldReduction','护盾尚存时抵御光束'],['armor','armorReduction','耐久增加船体上限 · 抵御实弹'],['antiAir','antiAirReduction','处理量决定拦截频率 · 抵御制导']].map(([scale,reduction,note])=>`<div class="defense-readout"><div><span>${statNames[scale]}</span><b>${precise(st[scale])}</b></div><div><span>每次固定减伤</span><b>${precise(st[reduction])}</b></div><small>${note}</small></div>`).join('')}</div><div class="stat-group">${statLine('speed',st.speed)}</div><div class="energy-row">${icon('bolt',18)}<span>能量续航</span><strong>${precise(st.energy)}<small> +${precise(st.regen)}/s</small></strong></div><div class="ai-overview">${icon('cpu',18)}<span>驾驶智能</span><b>${st.aiLevel?AI_NAMES[st.aiLevel]:'未接入'}</b></div><div class="escape-row"><span>基础逃离概率</span><b>${pct(st.escapeChance)}%</b></div>${st.weapons?.length?`<details class="weapon-list"><summary>查看各门武器</summary><ul>${st.weapons.map(w=>`<li><b>${esc(itemName(state.items.find(i=>i.id===w.id)||{type:w.type}))}</b><span>${MODE_NAMES[w.mode]} · ${precise(w.damage)} / 次 · ${w.interval}s</span></li>`).join('')}</ul></details>`:''}</section>`;}
function statLine(key,value,color=''){return `<div class="stat-line ${color}">${icon(statIcons[key]||'bolt',16)}<span>${statNames[key]||key}</span><strong>${typeof value==='number'?precise(value):value}</strong></div>`;}
function loadoutPreviewMarkup(result,label){
 if(!result?.ok)return `<h3>装配预览</h3><p class="preview-warning">${esc(result?.reason||'没有足够的连续空格，试试旋转装备或先卸下其他模块。')}</p>`;
 const fields=['maxHull','weaponCount','beam','kinetic','missile','shield','shieldReduction','armor','armorReduction','antiAir','antiAirReduction','energy','regen','fireEnergyPerSecond','speed','aiLevel','scanner','repair','escapeChance'];
 const changed=fields.filter(k=>Math.abs((result.after[k]||0)-(result.before[k]||0))>.001);
 const relevant=new Set(changed);
 for(const [c,r] of [['shield','shieldReduction'],['armor','armorReduction'],['antiAir','antiAirReduction']])if(relevant.has(c)||relevant.has(r)){relevant.add(c);relevant.add(r);}
 const down=['shieldReduction','armorReduction','antiAirReduction'].some(k=>result.after[k]<result.before[k]);
 return `<h3>${label}</h3><p>${result.remove?'移入货仓后不再提供属性。':`参考位置 ${result.x+1}, ${result.y+1} · 包含实际邻接协同。移到格仓上可预览其他位置。`}</p><div class="preview-columns"><span>舰船属性</span><span>当前 / ${result.remove?'卸载后':'装配后'}</span></div><div class="preview-metrics">${fields.filter(k=>relevant.has(k)).map(k=>{const delta=result.after[k]-result.before[k],positive=k==='fireEnergyPerSecond'?delta<0:delta>0;return `<div class="preview-metric"><span>${statNames[k]||k}</span><i>${k==='escapeChance'?precise(result.before[k]*100)+'%':precise(result.before[k])}</i><b class="${Math.abs(delta)<.001?'':positive?'increase':'decrease'}">${k==='escapeChance'?precise(result.after[k]*100)+'%':precise(result.after[k])}</b></div>`;}).join('')||'<p>此位置不会改变当前属性。</p>'}</div>${down?'<p class="preview-note">混装后部分固定减伤下降；防护规模与防护质量分别计算。</p>':''}${result.after.maxHull>result.before.maxHull?'<p class="preview-caption">增加的是船体上限；缺损耐久需在船坞维修。</p>':''}`;
}
function initialPreviewMarkup(item){
 if(installed(item))return loadoutPreviewMarkup(previewLoadout(state,item.id,{remove:true}),'卸载效果预览');
 const position=suggestedPlacement(state,item.id,ui.rotation);
 return loadoutPreviewMarkup(position?previewLoadout(state,item.id,position):{ok:false,reason:G.resolveItem(item).cargoOnly?'贸易货物留在备用货仓，可带到其他城镇出售。':'没有足够空间，请旋转装备或调整布局。'},'装配效果预览');
}
function updateLoadoutPreview(id,x,y,rotation=0,remove=false){
 const key=[id,x,y,rotation,remove].join(':');if(previewKey===key)return;previewKey=key;
 const target=$('#loadout-preview');if(!target)return;
 target.hidden=false;target.innerHTML=loadoutPreviewMarkup(previewLoadout(state,id,{x,y,rotation,remove}),remove?'卸载效果预览':'装配效果预览');
}
function itemDetail(item){const d=G.resolveItem(item);return `<section class="panel detail-panel">${panelHead(d.cargoOnly?'货物详情':'模块详情','',`<button class="icon-button" data-action="deselect" aria-label="关闭详情">${icon('close',17)}</button>`)}<div class="detail-art rarity-surface" style="${rarityStyle(item.type)}">${moduleArt(item.type)}</div>${rarityBadge(item.type)} <span class="tag">${categoryNames[d.category]}</span><h2>${esc(itemName(item))}</h2><p>${esc(d.description)}</p><div class="detail-stats">${Object.entries(d.stats||{}).filter(([k,v])=>v&&statNames[k]).map(([k,v])=>statLine(k,k==='aiLevel'?AI_NAMES[v]:v)).join('')}</div>${d.cargoOnly?`<div class="cargo-only-note">贸易货物 · 仅存储于货仓<br>产地买卖均半价，运往非产地可按当地回收价出售。未来可作为改装材料。</div><div class="commodity-reference"><span>标准货值</span><b>${fmt(d.price)}</b></div>${currentNode().type==='station'?`<div class="commodity-reference"><span>本港回收价</span><b>${fmt(G.getTradePrice(state,item,'sell'))}</b></div>`:''}`:`<div class="detail-synergy">${icon('bolt',15)}<span>${esc(d.synergy)}</span></div>`}<small class="detail-serial">序列号 ${esc(item.id)} · 强化 +${item.upgradeLevel||0}</small><div class="detail-meta"><span>${d.cargoOnly?'货仓专用':G.getShape(item.type).length+' 格占用'}</span><span>${installed(item)?'已安装':'备用货仓'}${d.cargoOnly?'':' · '+ui.rotation*90+'°'}</span></div>${d.cargoOnly?'':moduleModeControls(item)}${d.cargoOnly?'':`<div class="detail-buttons">${button('rotate','旋转','rotate','subtle')}${button('store','收入货仓','cargo','subtle',installed(item)?'':'disabled')}</div>`}</section>`;}
function moduleModeControls(item){
 const d=G.resolveItem(item),modes=d.category==='weapon'?['off','auto','manual']:['off','on'];
 return `<div class="hangar-module-controls"><h3>运行模式</h3><div class="bay-mode-controls" role="group" aria-label="${esc(d.name)}运行模式">${modes.map(mode=>`<button data-action="module-mode" data-module-id="${esc(item.id)}" data-mode="${mode}" aria-pressed="${mode===d.mode}">${MODE_NAMES[mode]}</button>`).join('')}</div><p>${installed(item)?'关闭后停止提供属性与邻接加成。':'当前处于备用货仓；设置会在安装后生效。'}${d.category==='weapon'?'手动武器在战斗格仓内逐次点击发射。':''}</p></div>`;
}
function connected(id){return state.map.edges.some(([a,b])=>(a===state.map.currentId&&b===id)||(b===state.map.currentId&&a===id));}
function mapPage(st){
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(),specialties=selected.specialties||[];
 return `${pageHead(`FREE NAVIGATION / SECTOR ${String(state.sector).padStart(2,'0')}`,'边境星图','往返贸易港，探索星团与航道。目的地由你决定。',`<span class="map-status"><span class="signal-dot"></span>双向航路网络</span>`)}<div class="map-layout"><section class="panel galaxy-panel"><div class="map-topline"><span>赫利俄斯边境 <b>SECTOR ${state.sector}</b></span><span>${state.map.nodes.filter(n=>n.visited).length} / ${state.map.nodes.length} 已探索</span></div>${renderStarMap(state,selected.id)}${renderMapLegend()}</section><aside class="map-detail right-stack"><section class="panel destination-panel"><div class="destination-art ${selected.type}"><div class="big-planet"></div><div class="planet-orbit"></div><span>${typeNames[selected.type]}</span></div><div class="destination-body"><div class="eyebrow">${esc(selected.region||'自由航行星区')} · ${selected.visited?'已探索':'坐标已知'}</div><h2>${esc(selected.name)}</h2><p>${{station:'补给、交易与船坞服务。燃料免费补满；收购本港特产，运往其他港口寻找利润。',combat:'巡逻舰群在这片空域活动。清理后会暂时安全，数日后可能出现新的巡逻队。',salvage:'回收漂流残骸中的物资。经过一段时间后，附近航道还会有新的残骸汇入。',anomaly:'能量扰动可能带来物资，也可能是伏击。探索过的信号会在数日后再次活跃。',gate:'通向另一片星区的可选航道。无需清完整张地图，也可以一直留在本区往返贸易和探索。'}[selected.type]}</p>${specialties.length?`<div class="destination-specialties"><strong>本港特产 · 买卖均半价</strong>${specialties.map(type=>`<p>${esc(G.CATALOG[type]?.name||type)}<br><small>购入 ${fmt(G.CATALOG[type]?.price*.5)} · 本港回收 ${fmt(G.CATALOG[type]?.price*.3)} · 外地回收 ${fmt(G.CATALOG[type]?.price*.6)}</small></p>`).join('')}</div>`:''}<div class="destination-stat"><span>威胁等级</span><span class="danger-pips">${Array.from({length:3},(_,i)=>`<i class="${i<selected.danger?'on':''}"></i>`).join('')} ${['安全','低','中','高'][Math.min(3,selected.danger||0)]}</span></div><div class="destination-stat"><span>航行消耗</span><b>${selected.id===state.map.currentId?'已抵达':'1 燃料 / 1 航行日'}</b></div>${selected.id===state.map.currentId?(selected.type==='station'?button('nav','前往商业区','trade','primary wide','data-page="commercial"'):selected.type==='gate'?button('sector','前往另一星区','map','primary wide'):button('nav','整备舰船','ship','primary wide','data-page="hangar"')):button('travel',connected(selected.id)?'启程前往':'请沿相邻航路前往','engine','primary wide',connected(selected.id)?'':'disabled')}</div></section><section class="panel log-panel">${panelHead('航行日志')}${state.log.slice(0,4).map(l=>`<div class="log-entry"><i></i><span>${esc(l.message||l.text||l)}</span></div>`).join('')||'<p class="muted">新的航程，即将开始。</p>'}</section></aside></div>`;
}
function bindMap(){document.querySelectorAll('[data-node]').forEach(n=>n.onclick=()=>{ui.node=n.dataset.node;render();});}
function packItems(items,cols=6){const occupied=new Set();let maxY=6;const packed=[],scanRows=Math.max(70,items.reduce((sum,item)=>sum+G.getShape(item.type).length,0));for(const i of items){const shape=G.getShape(i.type,i.rotation||0);let found=false;for(let y=0;y<scanRows&&!found;y++)for(let x=0;x<cols&&!found;x++){if(shape.every(([dx,dy])=>x+dx<cols&&!occupied.has(`${x+dx},${y+dy}`))){shape.forEach(([dx,dy])=>occupied.add(`${x+dx},${y+dy}`));packed.push({...i,px:x,py:y,shape});maxY=Math.max(maxY,...shape.map(([,dy])=>y+dy+1));found=true;}}}return {packed,rows:maxY};}
function exchangeGrid(items,side){const {packed,rows}=packItems(items);return `<div class="exchange-grid" data-side="${side}" style="--trade-rows:${rows}">${Array.from({length:rows*6},(_,i)=>`<span class="exchange-cell" style="grid-column:${i%6+1};grid-row:${Math.floor(i/6)+1}"></span>`).join('')}${packed.map(i=>{const d=G.resolveItem(i),bw=Math.max(...i.shape.map(c=>c[0]))+1,bh=Math.max(...i.shape.map(c=>c[1]))+1;return `<button class="exchange-item rarity-surface" draggable="false" data-trade-id="${i.id}" data-side="${side}" aria-label="${esc(itemName(i))}，${rarityOf(i.type).label}，${side==='buy'?'购入':'出售'}" title="${esc(itemName(i))} · ${rarityOf(i.type).label} · ${side==='buy'?i.price:G.getTradePrice(state,i,'sell',ui.npcId)} 信用点" style="${rarityStyle(i.type)};grid-column:${i.px+1}/span ${bw};grid-row:${i.py+1}/span ${bh}">${i.shape.map(([x,y])=>`<span class="item-tile" style="left:${x/bw*100}%;top:${y/bh*100}%;width:${100/bw}%;height:${100/bh}%"></span>`).join('')}<span class="item-art" style="left:50%;top:50%;width:calc(100% * ${(i.rotation%2?bh:bw)/bw} - 12px);height:calc(100% * ${(i.rotation%2?bw:bh)/bh} - 12px);transform:translate(-50%,-50%) rotate(${(i.rotation||0)*90}deg)">${moduleArt(i.type)}</span><span class="exchange-item-name">${esc(itemName(i))}</span><span class="exchange-price">${side==='buy'?i.price:G.getTradePrice(state,i,'sell',ui.npcId)}</span></button>`;}).join('')}</div>`;}
function rarityOf(type){return G.RARITIES[G.CATALOG[type]?.rarity||'white'];}
function rarityStyle(type){const r=rarityOf(type);return `--item-color:${r.color};--rarity-color:${r.color};--rarity-bg:${r.bg}`;}
function rarityBadge(type){const r=rarityOf(type);return `<span class="rarity-badge" style="${rarityStyle(type)}">${r.label} · ${r.name}</span>`;}
function rarityLegend(){return `<div class="rarity-legend" aria-label="六档装备稀有度">${Object.entries(G.RARITIES).map(([id,r])=>`<span class="rarity-badge" style="--rarity-color:${r.color};--rarity-bg:${r.bg}">${r.label}<small>${id==='red'?'未来事件':r.name}</small></span>`).join('')}</div>`;}
function commercialPage(){
 const npcs=getCommercialNpcs(state);
 if(!npcs.length)return `${pageHead('STATION CONCOURSE','商业区','商人和远航者在这里交换物资与消息。')}<section class="panel commercial-unavailable">${icon('home',42)}<h2>先找一个港口停靠</h2><p>空间站商业区目前开放交易与交谈。沿星图航道前往任意空间站即可进入。</p>${button('nav','查看星图','map','primary','data-page="map"')}</section>`;
 return `${pageHead('STATION CONCOURSE','商业区',`${currentNode().name} · 从一次交谈开始下一笔交易。`,`<span class="tag teal">航行日 ${state.day} · ${npcs.length} 位停靠人员</span>`)}
 <section class="panel commercial-hero"><div class="commercial-copy"><div class="eyebrow">THE NEXT VOYAGE STARTS HERE</div><h2>每个人的货舱，都有不同的故事。</h2><p>与供应商和冒险者交谈，看看他们带回了什么。</p>${rarityLegend()}</div><div class="commercial-meta"><span>${icon('shield',24)}</span><strong>空间站安全区</strong><p>港口巡防值守<br>可以交谈与交易，禁止武力行为</p></div></section>
 ${specialtyPanel()}<div class="npc-roster">${npcs.map(n=>`<button class="panel npc-card" data-action="npc-talk" data-npc="${n.id}" style="--npc-accent:${n.accent}" aria-label="与${esc(n.name)}交谈"><div class="npc-portrait">${npcPortrait(n)}<span class="npc-role">${esc(n.role)}</span></div><div class="npc-info"><h3>${esc(n.name)}</h3><p class="npc-description">${esc(n.bio)}</p><div class="npc-stock-rule">${n.stockRule==='standard'?'舰装白 / 绿 / 蓝 · 特产另售':'远航战利品 · 偶见紫色，罕见橙色'}</div></div><div class="npc-card-footer"><span>${icon('trade',16)} ${n.stockRule==='standard'?'港口定价':'个人货舱'}</span><strong>交谈</strong></div></button>`).join('')}</div>
 <div class="npc-security">${icon('scan',18)}<p>供应商每天补货，四位冒险者随航行日更替。所谓黑市，就是船长之间的私人交易。</p></div>`;
}
function specialtyPanel(){
 const types=currentNode().specialties||[];if(!types.length)return '';
 return `<section class="panel specialty-panel"><div class="specialty-heading"><h3>本港特产</h3><p>本地采购 · 跨港贸易</p></div><div class="specialty-list">${types.map(type=>{const d=G.CATALOG[type];return `<div class="specialty-card" style="${rarityStyle(type)}">${moduleArt(type)}<div><strong>${esc(d.name)}</strong><span>购入 ${fmt(G.getTradePrice(state,type,'buy'))} · 本港回收 ${fmt(G.getTradePrice(state,type,'sell'))}</span><span>非产地回收 ${fmt(d.price*.6)} 信用点</span></div></div>`;}).join('')}</div><p class="specialty-note">全城供应商与冒险者统一按产地价交易。商品只存放货仓，未来可用于改装；供应商保证提供本港特产。</p></section>`;
}
function openNpcDialogue(id,topic='greeting'){
 const npc=getNpc(state,id);if(!npc)return notify('对方已离开，请重新进入商业区。',true);
 const dialogue=getNpcDialogue(npc,{scene:'station',topic});
 showModal(`<div class="npc-dialogue" style="--npc-accent:${npc.accent}"><div class="dialogue-portrait">${npcPortrait(npc)}</div><div class="dialogue-copy"><span class="npc-role">${esc(npc.role)}</span><h2>${esc(npc.name)}</h2><p class="dialogue-line">「${esc(dialogue.text)}」</p><div class="dialogue-actions">${dialogue.actions.map(a=>button(a.id==='trade'?'npc-trade':a.id==='chat'?'npc-chat':'close-modal',esc(a.label),a.id==='trade'?'trade':a.id==='chat'?'scan':'',a.id==='trade'?'primary':'subtle',`data-npc="${npc.id}"`)).join('')}</div><small class="muted">${esc(dialogue.context||'港口安全区 · 禁止武力行为')}</small></div></div>`,'npc-dialogue-modal');
}
function tradePage(){
 const npc=getNpc(state,ui.npcId);if(!npc)return commercialPage();
 const shop=G.getShop(state,npc.id),own=state.items.filter(i=>!ui.sell.includes(i.id)),stock=shop.filter(i=>!ui.buy.includes(i.id)),quote=G.quoteTrade(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:npc.id});
 const staged=[...state.items.filter(i=>ui.sell.includes(i.id)).map(i=>({...i,side:'sell'})),...shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}))];
 return `${pageHead('PERSONAL EXCHANGE',`与${npc.name}交易`,'将双方物品放入交换区，确认后按差价结算。',button('nav','返回商业区','home','subtle','data-page="commercial"'))}
 <div class="trade-partner panel" style="--npc-accent:${npc.accent}"><span class="trade-partner-portrait">${npcPortrait(npc)}</span><div><strong>${esc(npc.name)} <small>${esc(npc.role)}</small></strong><p>${npc.stockRule==='standard'?'舰装供应最高蓝色；紫色、橙色贸易货物另售。':'远航者的个人收藏，可遇见紫色，极少出现橙色装备。'}</p></div>${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}"`)}</div>
 <div class="trade-rule-note">本港特产：${(currentNode().specialties||[]).map(t=>esc(G.CATALOG[t].name)).join('、')}。所有 NPC 的商品买卖价一致，特产买价与回收价均减半；装备仍按各自报价交易。</div><div class="trade-layout"><section class="panel trader-panel">${panelHead('我的舰船',`${state.items.length} 件物品 · 包含已安装装备`,`<span class="trader-avatar">${icon('ship',24)}</span>`)}<div class="exchange-grid-wrap">${exchangeGrid(own,'sell')}</div><div class="trade-panel-footer">${icon('cargo',17)} 点击模块放入出售区</div></section>
 <section class="panel offer-panel">${panelHead('交换区','确认前物品不会转移')}<div class="offer-drop" id="offer-drop"><div class="offer-label"><span class="teal-text">购买 ${ui.buy.length}</span><span class="amber-text">出售 ${ui.sell.length}</span></div>${staged.length?staged.map(i=>`<button class="offer-item rarity-surface" style="${rarityStyle(i.type)}" data-trade-id="${i.id}" data-side="${i.side}"><span class="offer-art">${moduleArt(i.type)}</span><span><strong>${esc(itemName(i))}</strong><small>${rarityOf(i.type).label} · ${i.side==='buy'?'购入 · 存入货仓':installed(i)?'出售 · 将卸下已安装装备':'出售 · 货仓物品'}</small><em>${esc(equipmentEffect(G.resolveItem(i)))}</em></span>${icon('close',14)}</button>`).join(''):`<div class="offer-empty">${icon('trade',32)}<h3>以物易物，自由交换</h3><p>点击或拖动两侧的模块到这里<br>差价以信用点结算</p></div>`}</div><div class="trade-summary"><div><span>购入合计</span><b>${fmt(quote.buyTotal)}</b></div><div><span>出售抵扣</span><b class="teal-text">− ${fmt(quote.sellTotal)}</b></div><div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span><strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${fmt(Math.abs(quote.net))}</strong></div><p>交易后余额 <b>${fmt(state.credits-(quote.net||0))}</b></p>${button('confirm-trade','确认交易','check','primary wide',!quote.ok||!staged.length||quote.net>state.credits?'disabled':'')}${staged.length?button('clear-trade','清空交换区','','text-button wide'):''}</div></section>
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.stockRule==='standard'?'舰装最高蓝色 · 含贸易货物':'冒险者货舱 · 稀有藏品',`<span class="merchant-avatar">${npcPortrait(npc)}</span>`)}<div class="exchange-grid-wrap">${exchangeGrid(stock,'buy')}</div><div class="trade-panel-footer">${icon('cargo',17)} ${stock.length?'货品保留至下一个航行日':'货舱已售罄，下一航行日再来看看'}</div></section></div>`;
}
function upgradePage(st){const u=state.ship.upgrades;return `${pageHead('ORBITAL SHIPYARD','轨道船坞','给下一次远行，多一点底气。',`<span class="tag teal">${currentNode().type==='station'?'已停靠 · 服务可用':'请先停靠空间站'}</span>`)}<div class="upgrade-hero panel"><div class="upgrade-ship">${shipArt()}</div><div><div class="eyebrow">PEREGRINE REFIT PROGRAM</div><h2>一艘值得长久陪伴的船。</h2><p>船坞升级改善船体、空间和导航。<br>武装、能源与防御，由你安装的模块决定。</p></div><div class="repair-block"><span>船体完整度</span><strong>${fmt(state.hull)}<small> / ${st.maxHull}</small></strong><div class="progress-track"><i style="width:${state.hull/st.maxHull*100}%"></i></div>${button('repair','维修船体','upgrade','primary',state.hull>=st.maxHull||currentNode().type!=='station'?'disabled':'')}<small>本次维修 ${Math.ceil((st.maxHull-state.hull)*1.3)} 信用点</small></div></div><div class="upgrade-cards">${[['hull','shield','结构加固','强化船体框架，提高船体上限。每次升级增加 35 点船体。'],['grid','expand','舱体扩建','解锁更多装配空间，为复杂的模块组合留出位置。'],['scanner','scan','导航阵列','每级提高 4% 逃离概率，让远行更有把握。']].map(([key,ico,title,desc])=>`<section class="panel upgrade-card"><div class="upgrade-icon">${icon(ico,28)}</div><span class="tag">LEVEL ${u[key]||0}</span><h2>${title}</h2><p>${desc}</p><div class="upgrade-levels">${Array.from({length:key==='grid'?3:5},(_,i)=>`<i class="${i<(u[key]||0)?'filled':''}"></i>`).join('')}</div><div class="upgrade-cost" data-cost="${key}"></div>${button('upgrade','查看升级方案','plus','subtle wide',`data-key="${key}" ${currentNode().type!=='station'?'disabled':''}`)}</section>`).join('')}</div><div class="panel dock-note">${icon('bolt',22)}<div><strong>停靠补给已包含在航行服务中</strong><p>每次抵达空间站都会免费补满燃料。船体维修和永久升级需要消耗信用点或合金。</p></div></div>`;}
function battlePage(st) {
  return `<div class="battle-layout">
    <aside class="panel battle-side">
      <div class="eyebrow">COMBAT TELEMETRY</div><h1>接敌作战</h1>
      <p class="muted">${esc(currentNode().name)} · 纵向突围</p>
      <div id="battle-wave" class="battle-wave">正在接近敌方空域</div>
      <div class="battle-meters">
        ${[['hull','船体',state.hull,''],['shield','护盾',st.shield,'blue'],['energy','能量',st.energy,'amber']].map(([key,label,value,color])=>`<div><span>${label}</span><b id="hud-${key}">${fmt(value)}</b></div><div class="progress-track ${color}"><i id="bar-${key}"></i></div>`).join('')}
      </div>
      <div class="battle-defense"><span>护盾减伤<b id="hud-shield-reduction">${precise(st.shieldReduction)}</b></span><span>装甲减伤<b id="hud-armor-reduction">${precise(st.armorReduction)}</b></span><span>防空减伤<b id="hud-antiair-reduction">${precise(st.antiAirReduction)}</b></span></div><div class="battle-score"><span>击毁目标</span><strong id="hud-kills">0</strong><small id="hud-time">00:00</small></div>
      ${button('pause','暂停战斗','pause','subtle wide')}
      <div class="autopilot-panel">
        <div class="ai-panel-heading">${icon('cpu',18)}<h3>驾驶控制</h3><span class="ai-level-badge" id="hud-ai-level">${st.aiLevel?AI_NAMES[st.aiLevel]:'OFF'}</span></div>
        <button class="btn ai-toggle ${ui.autoPreferred&&st.aiLevel?'primary':'subtle'} wide" id="auto-toggle" data-action="toggle-auto" aria-pressed="${!!(ui.autoPreferred&&st.aiLevel)}" ${st.aiLevel?'':'disabled'}>${icon('cpu',17)}<span>${st.aiLevel?(ui.autoPreferred?'自动驾驶中 · 手动接管':'开启自动驾驶'):'请先安装 AI 核心'}</span></button>
        <div class="speed-controls" aria-label="战斗速度">${[1,2,4].map(n=>`<button data-action="battle-speed" data-speed="${n}" aria-pressed="${ui.battleSpeed===n}" ${ui.autoPreferred&&st.aiLevel?'':'disabled'}>${n}×</button>`).join('')}</div>
        <p class="ai-status" id="ai-status">${st.aiLevel?AI_NAMES[st.aiLevel]:'手动控制'}</p>
        <div class="ai-decision" id="ai-decision">${ui.autoPreferred&&st.aiLevel?'正在扫描战场':'方向键 / 拖动控制舰船'}</div>
      </div>
      <div class="battle-tactical-status"><div id="boss-intel"></div><div class="encounter-progress"><span>航道清理进度</span><div class="progress-track"><i id="bar-progress"></i></div></div></div>
      <div class="battle-controls"><h3>随时接管</h3><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 或方向键</p><p>按住战场拖动也可接管</p><p>手动接管自动恢复 1×</p></div>
    </aside>
    <section class="combat-arena"><div class="arena-topline"><span id="arena-mode">FLIGHT CONTROL</span><span id="arena-speed">1× / LIVE</span></div><canvas id="combat-canvas" aria-label="纵版射击战场，方向键或拖动手动接管，P 暂停" tabindex="0"></canvas><div id="battle-pause" class="pause-cover" hidden><div><span class="eyebrow">FLIGHT SUSPENDED</span><h2>航行已暂停</h2>${button('resume','继续战斗','play','primary')}${button('retreat',state.encounter?.escapeAttempted?'航道已锁定':'尝试撤离','engine','subtle',state.encounter?.escapeAttempted?'disabled':'')}${button('rescue','呼叫救援','','text-button')}<p>撤离成功率受当前动力与威胁影响</p></div></div></section>
    ${renderBattleBay(state,ui.battleSelected)}
  </div>`;
}

function bindGrid(){const grid=$('#ship-grid');if(!grid)return;
 const locate=e=>{const r=grid.getBoundingClientRect();return {x:Math.floor((e.clientX-r.left)/r.width*state.ship.gridWidth),y:Math.floor((e.clientY-r.top)/r.height*state.ship.gridHeight)};};
 const clear=()=>grid.querySelectorAll('.preview-good,.preview-bad').forEach(c=>c.classList.remove('preview-good','preview-bad'));
 const preview=(x,y,id,rotation)=>{clear();const item=state.items.find(i=>i.id===id);if(!item)return;const good=G.canPlace(state,item,x,y,rotation,id);updateLoadoutPreview(id,x,y,rotation);for(const [dx,dy]of G.getShape(item.type,rotation)){grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`)?.classList.add(good?'preview-good':'preview-bad');}};
 grid.addEventListener('mousemove',e=>{if(ui.selected&&!e.target.closest('[data-item]')){const p=locate(e);preview(p.x,p.y,ui.selected,ui.rotation);}});
 grid.addEventListener('mouseleave',clear);
 grid.addEventListener('focusin',e=>{const cell=e.target.closest('[data-x]');if(cell&&ui.selected)preview(Number(cell.dataset.x),Number(cell.dataset.y),ui.selected,ui.rotation);});
 grid.addEventListener('click',e=>{if(e.target.closest('[data-item]'))return;if(ui.selected){const cell=e.target.closest('[data-x]');const p=cell?{x:Number(cell.dataset.x),y:Number(cell.dataset.y)}:locate(e);if(act(G.placeItem(state,ui.selected,p.x,p.y,ui.rotation))){ui.selected=null;render();}}});
 grid.addEventListener('dragover',e=>{e.preventDefault();if(dragging){const p=locate(e);preview(p.x,p.y,dragging.id,dragging.rotation);}});
 grid.addEventListener('drop',e=>{e.preventDefault();if(dragging){const p=locate(e);act(G.placeItem(state,dragging.id,p.x,p.y,dragging.rotation));dragging=null;ui.selected=null;render();}});
 const cargo=$('#cargo-drop');cargo.addEventListener('dragover',e=>{e.preventDefault();cargo.classList.add('drag-over');});cargo.addEventListener('dragleave',()=>cargo.classList.remove('drag-over'));cargo.addEventListener('drop',e=>{e.preventDefault();if(dragging){act(G.toCargo(state,dragging.id));dragging=null;render();}});
}
function bindTrading(){const drop=$('#offer-drop');if(!drop)return;drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('drag-over');});drop.addEventListener('dragleave',()=>drop.classList.remove('drag-over'));drop.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('trade-id'),side=e.dataTransfer.getData('trade-side');if(id&&['buy','sell'].includes(side)&&!ui[side].includes(id))ui[side].push(id);render();});}
function rotateSelection(){const item=state.items.find(i=>i.id===ui.selected);if(!item||G.resolveItem(item).cargoOnly)return;ui.rotation=(ui.rotation+1)%4;if(installed(item)&&G.canPlace(state,item,item.x,item.y,ui.rotation,item.id)){act(G.placeItem(state,item.id,item.x,item.y,ui.rotation),{quiet:true});render();}else {render();notify('朝向 '+ui.rotation*90+'°，点击目标格完成放置');}}
function closeModal(){ui.modal=null;$('#modal-root').innerHTML='';$('#app').inert=false;if(modalReturnFocus?.isConnected)modalReturnFocus.focus();modalReturnFocus=null;}
function showModal(body,cls=''){
 if(!ui.modal)modalReturnFocus=document.activeElement;
 ui.modal=cls||'generic';$('#app').inert=true;
 $('#modal-root').innerHTML=`<div class="modal-backdrop"><section class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button class="modal-close icon-button" data-action="close-modal" aria-label="关闭">${icon('close',22)}</button>${body}</section></div>`;
 const heading=$('#modal-root h2');if(heading)heading.id='dialog-title';
 $('#modal-root').querySelector('button')?.focus();
}
function openEncounter(){const en=state.encounter;const st=G.computeStats(state);showModal(`<div class="encounter-symbol">${icon('target',42)}</div><div class="eyebrow coral">HOSTILE SIGNAL DETECTED</div><h2>前方发现敌对舰群</h2><p>雷达探测到巡逻机与 ${en.bossCount||1} 艘指挥舰。<br>可以迎战获取资源，也可以尝试脱离。</p><div class="encounter-facts"><div><span>威胁等级</span><strong>${en.danger||1} / 5</strong></div><div><span>预计战斗</span><strong>${en.bossCount>1?'约 70 秒':'约 50 秒'}</strong></div><div><span>基础逃离概率</span><strong>${pct(st.escapeChance)}%</strong></div></div>${flightOptions(st)}${st.weaponCount===0||st.energy===0?'<p class="loadout-warning">当前舰船缺少可用武装或电池，无法有效攻击；可以尝试逃离，或进入战斗后暂停呼叫救援。</p>':''}<div class="modal-actions">${button('fight',ui.autoPreferred&&st.aiLevel?'自动迎战':'手动迎战',ui.autoPreferred&&st.aiLevel?'cpu':'target','primary')}${button('escape','尝试逃离','engine','subtle')}</div><small class="muted">逃离失败将立即进入战斗。船体损毁后会被救援回空间站。</small>`,'encounter-modal');}
function launchBattle(){
  clearTimeout(toastTimer);$('#toast-root').className='';closeModal();
  combatStats=G.computeStats(state);
  if(!combatStats.aiLevel){ui.autoPreferred=false;ui.battleSpeed=1;}
  ui.battleSelected=(state.items.find(i=>installed(i)&&G.resolveItem(i).mode==='manual')||state.items.find(i=>installed(i)&&G.CATALOG[i.type].category==='weapon')||state.items.find(installed))?.id||null;
  ui.page='battle';render();
  combat=startCombat($('#combat-canvas'),{stats:combatStats,hull:state.hull,encounter:state.encounter,autopilot:ui.autoPreferred,simulationSpeed:ui.battleSpeed,onUpdate:updateHud,onComplete:finishBattle});
  combat.setQuality(ui.quality);$('#combat-canvas').focus();
}
function updateHud(data){
  battleHud=data;if(!$('#hud-hull'))return;
  const st=data.liveStats||combatStats||G.computeStats(state);
  for(const key of ['hull','shield','energy']){$(`#hud-${key}`).textContent=fmt(data[key]);$(`#bar-${key}`).style.width=`${Math.max(0,data[key]/(key==='hull'?st.maxHull:st[key]||1)*100)}%`;}
  $('#hud-kills').textContent=data.kills;
  $('#hud-shield-reduction').textContent=data.shield>0?precise(st.shieldReduction):'失效';
  $('#hud-armor-reduction').textContent=precise(st.armorReduction);$('#hud-antiair-reduction').textContent=precise(st.antiAirReduction);
  $('#hud-ai-level').textContent=st.aiLevel?AI_NAMES[st.aiLevel]:'OFF';
  $('#hud-time').textContent=`${String(Math.floor(data.elapsed/60)).padStart(2,'0')}:${String(Math.floor(data.elapsed%60)).padStart(2,'0')}`;
  $('#battle-wave').textContent=typeof data.wave==='string'?data.wave:`第 ${data.wave||1} 波`;
  $('#bar-progress').style.width=`${Math.min(100,data.progress>1?data.progress:data.progress*100)}%`;
  $('#battle-pause').hidden=!data.paused;
  $('#boss-intel').innerHTML=data.boss?`<div class="boss-card"><span>首领信号</span><strong>${esc(data.boss.name)}</strong>${data.boss.maxShield?`<small>护盾 ${fmt(data.boss.shield)} / ${fmt(data.boss.maxShield)}</small><div class="progress-track blue"><i style="width:${data.boss.shield/data.boss.maxShield*100}%"></i></div>`:''}<small>船体 ${fmt(data.boss.hull)} / ${fmt(data.boss.maxHull)}</small><div class="progress-track red"><i style="width:${data.boss.hull/data.boss.maxHull*100}%"></i></div></div>`:'';
  ui.autoPreferred=!!data.autopilot;ui.battleSpeed=data.speedMultiplier||1;
  const toggle=$('#auto-toggle');toggle.disabled=!st.aiLevel;toggle.classList.toggle('primary',!!data.autopilot);toggle.classList.toggle('subtle',!data.autopilot);toggle.setAttribute('aria-pressed',String(!!data.autopilot));toggle.querySelector('span').textContent=st.aiLevel?(data.autopilot?'自动驾驶中 · 手动接管':'开启自动驾驶'):'请启用 AI 核心';
  document.querySelectorAll('[data-action="battle-speed"]').forEach(button=>{button.disabled=!data.autopilot;button.setAttribute('aria-pressed',String(Number(button.dataset.speed)===(data.speedMultiplier||1)));});
  $('#ai-status').textContent=data.autopilot?AI_NAMES[st.aiLevel]:'手动驾驶 · 武器按各自模式开火';
  $('#ai-decision').textContent=data.autopilot?(data.aiDecision||'扫描并规划航迹'):'方向键 / 拖动控制舰船';
  $('#arena-mode').textContent=data.autopilot?`AUTOPILOT / ${['','ASSIST','TACTICAL','PREDICTIVE'][st.aiLevel]}`:'MANUAL / PILOT CONTROL';
  $('#arena-speed').textContent=`${data.speedMultiplier||1}× / ${data.paused?'PAUSED':'LIVE'}`;
  updateBattleBayStatus(data);
}

function updateBattleBayStatus(data){
 const status=new Map((data.weaponStatus||[]).map(w=>[w.id,w]));
 for(const el of document.querySelectorAll('[data-weapon-status]')){
  const w=status.get(el.dataset.weaponStatus);if(!w)continue;
  el.textContent=w.mode==='off'?'已关闭':data.paused?'战斗暂停中':w.cooldownRemaining>0?`冷却 ${w.cooldownRemaining.toFixed(1)}s`:w.mode==='manual'?(w.canFire?`就绪 · 已发 ${w.shots} 次`:w.blockedReason):`自动发射 · 已发 ${w.shots} 次`;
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
function refreshBattleBay(){
 const focus=document.activeElement,action=focus?.dataset.action,id=focus?.dataset.moduleId,mode=focus?.dataset.mode;
 $('#battle-bay').outerHTML=renderBattleBay(state,ui.battleSelected);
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

function finishBattle(result){combat?.destroy();combat=null;const before={credits:state.credits,scrap:state.scrap,count:state.items.length};const r=G.completeBattle(state,result);persist();ui.page='hangar';ui.node=state.map.currentId;render();showModal(`<div class="result-symbol ${result.victory?'':'defeat'}">${icon(result.victory?'check':'shield',40)}</div><div class="eyebrow">${result.victory?'SECTOR SECURED':'RESCUE COMPLETE'}</div><h2>${result.victory?'航道已清理':'已获救返回空间站'}</h2><p>${esc(r.message||'本次航行已记录。')}</p><div class="encounter-facts"><div><span>击毁敌机</span><strong>${result.kills}</strong></div><div><span>击毁首领</span><strong>${result.bosses}</strong></div><div><span>获得模块</span><strong>${Math.max(0,state.items.length-before.count)}</strong></div></div><div class="loot-summary"><span>${icon('credits',18)} ${state.credits-before.credits>=0?'+':''}${state.credits-before.credits} 信用点</span><span>${icon('scrap',18)} +${Math.max(0,state.scrap-before.scrap)} 合金</span></div>${button('close-modal','整备舰船','ship','primary wide')}`,'result-modal');}
function help(){showModal(`<div class="eyebrow">CAPTAIN’S HANDBOOK</div><h2>你的第一趟边境航行</h2><div class="help-steps"><div><b>01</b><section><h3>在格仓里造一艘属于你的船</h3><p>拖动或点击选择模块，再点击空格安装。按 R 旋转。武装、电池、反应堆、护盾、装甲和引擎都由格仓模块提供；备用货仓不产生属性。启用且相邻的兼容模块会自动协同。选择装备、指向放置格子可预览装配前后属性；每件装备都有独立序列号与强化数据。</p></section></div><div><b>02</b><section><h3>从一次交谈开始交易</h3><p>进入商业区，与供应商或冒险者交谈并选择交易。双方物品放入中间交换区后统一结算。特产商品在产地买卖均半价，运往非产地可获利；同城所有 NPC 的商品价格一致。供应商最高出售蓝色装备；与冒险者进行的私人交易就是黑市，可能带有紫色，极少出现橙色。每天更新库存，买来的模块进入备用货仓。</p></section></div><div><b>03</b><section><h3>沿航道探索星区</h3><p>双向航路可以反复往返，每次前往相邻节点消耗 1 燃料。空间站会免费补满燃料；残骸可打捞物资。燃料耗尽时可使用应急帆航，多消耗一天。野外活动每隔数日重新出现，跃迁门是前往其他星区的可选路径。</p></section></div><div><b>04</b><section><h3>迎战，或者脱离</h3><p>使用 WASD、方向键或按住战场拖动移动，每门武器独立射击、耗能并按命中次数结算。战斗格仓可开关装备，武器有关闭、自动、手动三挡；手动武器悬停或选中后点击发射。战斗中不能移动或旋转装备。P / Esc 暂停。护盾、装甲、防空分别固定削减光束、实弹、制导伤害；同类防御的固定减伤按防护规模加权，混装低阶会稀释减伤。战利品用于下一轮装配和升级。</p></section></div><div><b>05</b><section><h3>让驾驶智能接手战斗</h3><p>安装 AI 核心可解锁对应等级的自动驾驶，多核心取最高等级。遭遇时选择自动迎战，战斗中可切换 1×、2×、4×。按方向键或拖动随时接管，并恢复 1×。基础、战术、预测三个等级逐步增强避弹与路径规划；AI 不会增加舰船属性。</p></section></div></div>${button('close-modal','准备启程','check','primary wide')}`,'help-modal');}
function settings(){showModal(`<div class="eyebrow">SHIP COMPUTER</div><h2>系统设置</h2><div class="settings-section"><h3>战斗画质</h3><p>低画质减少粒子和背景细节，玩法保持一致。</p><div class="quality-options">${[['high','标准'],['low','性能优先']].map(([q,l])=>button('quality',l,'',ui.quality===q?'primary':'subtle',`data-quality="${q}"`)).join('')}</div></div><div class="settings-section"><h3>本地存档</h3><p>进度自动保存在当前浏览器中。导出可备份或迁移到另一台设备。</p><div class="settings-buttons">${button('export','导出存档','download','subtle')}${button('import','导入存档','upload','subtle')}</div><input id="save-import" type="file" accept="application/json,.json" hidden></div><div class="settings-section danger-zone"><div><h3>开启新航程</h3><p>重置当前舰船、物资和星图。</p></div>${button('reset-confirm','重置进度','reset','danger')}</div>`,'settings-modal');}

document.addEventListener('dragstart',e=>{const mod=e.target.closest('[data-item]');if(mod){const item=state.items.find(i=>i.id===mod.dataset.item);dragging={id:item.id,rotation:ui.selected===item.id?ui.rotation:item.rotation||0};e.dataTransfer.setData('text/plain',item.id);e.dataTransfer.effectAllowed='move';}const tr=e.target.closest('[data-trade-id]');if(tr){e.dataTransfer.setData('trade-id',tr.dataset.tradeId);e.dataTransfer.setData('trade-side',tr.dataset.side);}});
document.addEventListener('dragend',()=>{dragging=null;document.querySelectorAll('.preview-good,.preview-bad,.drag-over').forEach(c=>c.classList.remove('preview-good','preview-bad','drag-over'));});
document.addEventListener('keydown',e=>{if(e.repeat&&(e.key==='Enter'||e.key===' ')&&e.target.closest('[data-action="fire-weapon"]')){e.preventDefault();return;}if(ui.modal&&e.key==='Tab'){const focusable=[...$('#modal-root').querySelectorAll('button:not(:disabled),input:not([hidden]),a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);const first=focusable[0],last=focusable.at(-1);if((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)){e.preventDefault();(e.shiftKey?last:first)?.focus();}return;}if(ui.modal&&combat){if(e.key==='Escape'){e.preventDefault();closeModal();}e.stopPropagation();return;}if(e.key.toLowerCase()==='r'&&ui.page==='hangar'&&ui.selected&&!ui.modal){e.preventDefault();rotateSelection();}if(e.key==='Escape'&&ui.modal&&ui.modal!=='encounter-modal')closeModal();if((e.key==='Enter'||e.key===' ')&&e.target.matches('.grid-item')){e.preventDefault();e.target.click();}});
document.addEventListener('click',e=>{
 if(performance.now()<ignoreClickUntil){e.preventDefault();return;}
 const mod=e.target.closest('[data-item]');if(mod&&!combat){ui.selected=mod.dataset.item;ui.rotation=state.items.find(i=>i.id===ui.selected)?.rotation||0;render();return;}
 const tr=e.target.closest('[data-trade-id]');if(tr){const key=tr.dataset.side,id=tr.dataset.tradeId;ui[key]=ui[key].includes(id)?ui[key].filter(i=>i!==id):[...ui[key],id];render();return;}
 const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;
 if(a==='nav'){e.preventDefault();navigate(b.dataset.page);}
 else if(a==='battle-module'){if(combat){ui.battleSelected=b.dataset.moduleId;refreshBattleBay();}}
 else if(a==='module-mode'){changeModuleMode(b.dataset.moduleId,b.dataset.mode);}
 else if(a==='fire-weapon'){if(combat){const result=combat.manualFire(b.dataset.moduleId);if(!result.ok)notify(result.message,true);updateBattleBayStatus(combat.snapshot());}}
 else if(a==='deselect'){ui.selected=null;render();}
 else if(a==='rotate'){rotateSelection();}
 else if(a==='store'){act(G.toCargo(state,ui.selected));ui.selected=null;render();}
 else if(a==='travel'){const r=G.moveTo(state,ui.node);act(r);ui.buy=[];ui.sell=[];render();}
 else if(a==='sector'){act(G.newSector(state));ui.node=state.map.currentId;render();}
 else if(a==='npc-talk'){openNpcDialogue(b.dataset.npc);}
 else if(a==='npc-chat'){openNpcDialogue(b.dataset.npc,'chat');}
 else if(a==='npc-trade'){const npc=getNpc(state,b.dataset.npc);if(!npc)return notify('对方已离开，请重新进入商业区。',true);ui.npcId=npc.id;ui.buy=[];ui.sell=[];closeModal();ui.page='trade';render();window.scrollTo(0,0);}
 else if(a==='clear-trade'){ui.buy=[];ui.sell=[];render();}
 else if(a==='confirm-trade'){if(act(G.transact(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId}))){ui.buy=[];ui.sell=[];}render();}
 else if(a==='repair'){act(G.repair(state));render();}
 else if(a==='upgrade'){showUpgrade(b.dataset.key);}
 else if(a==='buy-upgrade'){const r=G.upgrade(state,b.dataset.key);act(r);closeModal();render();}
 else if(a==='help'){combat?.pause();help();}
 else if(a==='settings'){if(combat)return notify('请在战斗结束后调整系统设置。');settings();}
 else if(a==='close-modal'){if(state.encounter&&!combat){closeModal();openEncounter();}else closeModal();}
 else if(a==='flight-mode'){ui.autoPreferred=b.dataset.mode==='auto';if(!ui.autoPreferred)ui.battleSpeed=1;openEncounter();}
 else if(a==='flight-speed'){ui.battleSpeed=Number(b.dataset.speed);openEncounter();}
 else if(a==='toggle-auto'){combat?.setAutopilot(!battleHud?.autopilot);}
 else if(a==='battle-speed'){combat?.setSpeed(Number(b.dataset.speed));}
 else if(a==='catalog-category'){ui.catalogCategory=b.dataset.category;render();}
 else if(a==='catalog-rarity'){ui.catalogRarity=b.dataset.rarity;render();}
 else if(a==='fight')launchBattle();
 else if(a==='escape'){const r=G.escapeEncounter(state);act(r);persist();closeModal();if(state.encounter)launchBattle();else render();}
 else if(a==='rescue'){showModal(`<div class="eyebrow">EMERGENCY RECOVERY</div><h2>放弃战斗并呼叫救援？</h2><p>所有模块保留，返回空间站，船体恢复至 55%。本次救援将收取 ${Math.min(state.credits,Math.floor(state.credits*.12)+40)} 信用点。</p><div class="modal-actions">${button('confirm-rescue','确认救援','','danger')}${button('close-modal','继续等待','','subtle')}</div>`);}
 else if(a==='confirm-rescue'){closeModal();finishBattle({victory:false,hull:0,kills:battleHud?.kills||0,bosses:battleHud?.bosses||0});}
 else if(a==='pause')combat?.pause();
 else if(a==='resume')combat?.resume();
 else if(a==='retreat'){const r=G.escapeEncounter(state);act(r);persist();if(!state.encounter){combat?.destroy();combat=null;if(battleHud)state.hull=Math.max(1,battleHud.hull);persist();ui.page='map';render();}else {const retreat=document.querySelector('[data-action="retreat"]');if(retreat){retreat.disabled=true;retreat.textContent='航道已锁定';}combat?.resume();}}
 else if(a==='quality'){ui.quality=b.dataset.quality;try{localStorage.setItem('frontier-quality',ui.quality);}catch{}settings();}
 else if(a==='export'){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`边境漫游者-第${state.day}日.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('存档已导出');}
 else if(a==='import'){$('#save-import').click();}
 else if(a==='reset-confirm')showModal(`<div class="eyebrow">NEW VOYAGE</div><h2>开启新的航程？</h2><p>当前舰船、资源与星图将被新存档替换。<br>建议先在设置中导出当前进度。</p><div class="modal-actions">${button('reset','确认重置','','danger')}${button('settings','保留进度','','subtle')}</div>`);
 else if(a==='reset'){state=G.createGame();persist();closeModal();ui.page='hangar';ui.selected=null;ui.node=state.map.currentId;ui.npcId=null;ui.buy=[];ui.sell=[];render();notify('新航程已创建');}
});
function showUpgrade(key){const level=state.ship.upgrades[key]||0;const info=G.getUpgradeInfo?.(state,key);const labels={hull:'结构加固',grid:'舱体扩建',scanner:'导航阵列'};showModal(`<div class="eyebrow">SHIPYARD UPGRADE</div><h2>${labels[key]} · 等级 ${level+1}</h2><p>${info?.description||{hull:'增加 35 点最大船体，提高战斗容错。',grid:'永久扩大舰载格仓，安装更多模块。',scanner:'增强导航扫描，提高逃离能力。'}[key]}</p><div class="upgrade-price">${info?`${icon('credits',20)} ${fmt(info.credits??info.cost?.credits)} 信用点 &nbsp; ${icon('scrap',20)} ${fmt(info.scrap??info.cost?.scrap)} 合金`:'点击升级会校验并扣除当前等级所需信用点与合金。'}</div><div class="modal-actions">${button('buy-upgrade','确认升级','plus','primary',`data-key="${key}" ${info?.maxed||state.credits<info?.credits||state.scrap<info?.scrap?'disabled':''}`)}${button('close-modal','取消','','subtle')}</div>`);}
document.addEventListener('change',async e=>{if(e.target.id!=='save-import'||!e.target.files[0])return;try{const text=await e.target.files[0].text();if(text.length>1000000)throw new Error('文件过大');const imported=JSON.parse(text);if(G.validateState){if(!G.validateState(imported))throw new Error('无效存档');}else if(imported.version!==1||!Array.isArray(imported.items)||!imported.map?.nodes||!imported.ship?.upgrades||!Number.isFinite(imported.credits))throw new Error('无效存档');const previous=state;try{G.computeStats(imported);state=imported;persist();closeModal();ui.page='hangar';ui.selected=null;ui.node=state.map.currentId;ui.npcId=null;ui.buy=[];ui.sell=[];render();notify('存档已恢复');}catch(err){state=previous;throw err;}}catch{notify('导入失败：请使用本游戏导出的有效 JSON 存档。',true);}});
persist();render();

function inspectModule(target){
 const id=target.dataset.item||target.dataset.tradeId;
 const item=state.items.find(i=>i.id===id)||(ui.page==='trade'?G.getShop(state,ui.npcId).find(i=>i.id===id):null);
 if(!item||ui.modal||combat||pointerDrag?.started||window.innerWidth<721)return;
 const d=G.resolveItem(item);document.getElementById('item-tooltip')?.remove();
 const tip=document.createElement('div');tip.id='item-tooltip';tip.setAttribute('role','tooltip');
 tip.style.cssText=rarityStyle(item.type);
 tip.innerHTML=`<div class="tooltip-title">${moduleArt(item.type)}<div><strong>${esc(itemName(item))}</strong><small>${rarityOf(item.type).label} · ${categoryNames[d.category]} · ${d.cargoOnly?'货仓专用':G.getShape(item.type).length+' 格'}</small></div></div><p>${esc(d.description)}</p><p class="tooltip-effect">${equipmentEffect(d)}</p><div class="tooltip-synergy">${icon('bolt',14)} ${esc(d.synergy)}</div>`;
 document.body.append(tip);const r=target.getBoundingClientRect();tip.style.left=`${Math.max(12,Math.min(window.innerWidth-300,r.right+12))}px`;tip.style.top=`${Math.max(12,Math.min(window.innerHeight-tip.offsetHeight-16,r.top))}px`;
}
document.addEventListener('pointerover',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))inspectModule(item);});
document.addEventListener('pointerout',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))document.getElementById('item-tooltip')?.remove();});
document.addEventListener('focusin',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item)inspectModule(item);});
document.addEventListener('focusout',()=>document.getElementById('item-tooltip')?.remove());
document.addEventListener('scroll',()=>document.getElementById('item-tooltip')?.remove(),true);

function insideRect(x,y,r){return r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
function clearDragVisuals(){document.getElementById('drag-ghost')?.remove();document.querySelectorAll('.preview-good,.preview-bad,.drag-over').forEach(n=>n.classList.remove('preview-good','preview-bad','drag-over'));}
document.addEventListener('pointerdown',e=>{
 if(e.button!==0||combat||ui.modal)return;
 const target=e.target.closest('[data-item],.exchange-item');if(!target)return;
 const id=target.dataset.item||target.dataset.tradeId,side=target.dataset.side;
 const item=state.items.find(i=>i.id===id)||(side==='buy'?G.getShop(state,ui.npcId).find(i=>i.id===id):null);
 if(!item)return;pointerDrag={target,id,side,item,startX:e.clientX,startY:e.clientY,pointerId:e.pointerId,rotation:ui.selected===id?ui.rotation:item.rotation||0,started:false};
 target.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove',e=>{
 if(!pointerDrag)return;const d=pointerDrag;
 if(!d.started&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<6)return;
 e.preventDefault();
 if(!d.started){d.started=true;document.getElementById('item-tooltip')?.remove();const ghost=document.createElement('div');ghost.id='drag-ghost';ghost.className='rarity-surface';ghost.style.cssText=rarityStyle(d.item.type);ghost.innerHTML=`${moduleArt(d.item.type)}<span>${esc(G.CATALOG[d.item.type].name)}</span>`;document.body.append(ghost);}
 const ghost=document.getElementById('drag-ghost');if(ghost){ghost.style.left=`${e.clientX+14}px`;ghost.style.top=`${e.clientY+14}px`;}
 document.querySelectorAll('.preview-good,.preview-bad,.drag-over').forEach(n=>n.classList.remove('preview-good','preview-bad','drag-over'));
 if(ui.page==='hangar'){
  const grid=$('#ship-grid'),r=grid?.getBoundingClientRect();
  if(insideRect(e.clientX,e.clientY,r)){const x=Math.floor((e.clientX-r.left)/r.width*state.ship.gridWidth),y=Math.floor((e.clientY-r.top)/r.height*state.ship.gridHeight),good=G.canPlace(state,d.item,x,y,d.rotation,d.id);updateLoadoutPreview(d.id,x,y,d.rotation);for(const [dx,dy]of G.getShape(d.item.type,d.rotation))grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`)?.classList.add(good?'preview-good':'preview-bad');}
  const cargo=$('#cargo-drop');if(cargo&&insideRect(e.clientX,e.clientY,cargo.getBoundingClientRect())){cargo.classList.add('drag-over');updateLoadoutPreview(d.id,null,null,d.rotation,true);}
 }else if(ui.page==='trade'){const drop=$('#offer-drop');if(drop&&insideRect(e.clientX,e.clientY,drop.getBoundingClientRect()))drop.classList.add('drag-over');}
},{passive:false});
document.addEventListener('pointerup',e=>{
 if(!pointerDrag)return;const d=pointerDrag;pointerDrag=null;
 if(d.target.hasPointerCapture?.(e.pointerId))d.target.releasePointerCapture(e.pointerId);
 if(!d.started)return;e.preventDefault();ignoreClickUntil=performance.now()+300;clearDragVisuals();
 if(ui.page==='hangar'){
  const grid=$('#ship-grid'),r=grid?.getBoundingClientRect(),cargo=$('#cargo-drop');
  if(insideRect(e.clientX,e.clientY,r)){const x=Math.floor((e.clientX-r.left)/r.width*state.ship.gridWidth),y=Math.floor((e.clientY-r.top)/r.height*state.ship.gridHeight);act(G.placeItem(state,d.id,x,y,d.rotation));ui.selected=null;render();}
  else if(cargo&&insideRect(e.clientX,e.clientY,cargo.getBoundingClientRect())){act(G.toCargo(state,d.id));ui.selected=null;render();}
 }else if(ui.page==='trade'){
  const drop=$('#offer-drop');if(drop&&insideRect(e.clientX,e.clientY,drop.getBoundingClientRect())){if(d.side&&!ui[d.side].includes(d.id))ui[d.side].push(d.id);render();}
 }
});
document.addEventListener('pointercancel',()=>{pointerDrag=null;clearDragVisuals();});

function hangarAiBrief(st){
 const spare=state.items.find(i=>G.CATALOG[i.type].category==='ai'&&!installed(i));
 return `<div class="command-ribbon"><div class="ribbon-heading">${icon('cpu',20)}<div><span>FLIGHT INTELLIGENCE</span><strong>${st.aiLevel?AI_NAMES[st.aiLevel]:'驾驶智能待接入'}</strong></div></div><p>${st.aiLevel?'自动走位，武器按各自模式开火，支持 1× / 2× / 4× 观战，随时手动接管。':spare?'货仓里已有 AI 核心，安装到舰载格仓即可解锁自动驾驶。':'从空间站购买 AI 核心，安装后解锁自动驾驶。'}</p>${button('nav','查看装备图鉴','catalog','text-button','data-page="catalog"')}</div>`;
}
function flightOptions(st){
 const auto=ui.autoPreferred&&st.aiLevel>0;
 return `<div class="flight-options"><div class="flight-options-heading">${icon('cpu',18)}<span>驾驶模式</span><b>${st.aiLevel?AI_NAMES[st.aiLevel]:'未安装 AI 核心'}</b></div><div class="mode-controls"><button data-action="flight-mode" data-mode="auto" aria-pressed="${!!auto}" ${st.aiLevel?'':'disabled'}>${icon('cpu',16)}自动驾驶</button><button data-action="flight-mode" data-mode="manual" aria-pressed="${!auto}">${icon('ship',16)}手动驾驶</button></div><div class="flight-speed-row"><span>观战速度</span><div class="speed-controls">${[1,2,4].map(n=>`<button data-action="flight-speed" data-speed="${n}" aria-pressed="${(auto?ui.battleSpeed:1)===n}" ${auto?'':'disabled'}>${n}×</button>`).join('')}</div></div><small>${auto?'相同种子与配置，倍速只改变观看速度。':'方向键或拖动控制，武器按各自模式开火。'}</small></div>`;
}
function catalogShape(shape){
 const w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
 return `<span class="catalog-shape" style="--shape-w:${w};--shape-h:${h}" aria-label="${shape.length} 格形状">${shape.map(([x,y])=>`<i style="grid-column:${x+1};grid-row:${y+1}"></i>`).join('')}</span>`;
}
function equipmentEffect(d){
 if(d.cargoOnly)return '贸易货物 · 不可安装 · 未来改装材料';
 const effects=Object.entries(d.stats).map(([key,value])=>key==='aiLevel'?AI_NAMES[value]:key.endsWith('Reduction')?`${statNames[key]} ${precise(value)}`:key==='regen'?`能量恢复 +${precise(value)}/秒`:key==='repair'?`胜利后恢复 ${value} 船体`:key==='scanner'?`扫描 +${value}（逃离 +${value*4} 个百分点）`:`${statNames[key]||key} +${precise(value)}`);
 if(d.category==='weapon'){const attack=d.stats.beam?'beam':d.stats.kinetic?'kinetic':'missile',interval={beam:.25,kinetic:.32,missile:1.15}[attack],energy={beam:1.05,kinetic:.8,missile:4}[attack];effects.push(`${interval} 秒 / 发`,`${energy} 电能 / 发`);}
 return effects.length?effects.join(' · '):'通过邻接增强光束武器';
}
function catalogEntries(){
 const query=ui.catalogQuery.trim().toLowerCase();
 return Object.entries(G.CATALOG).filter(([,d])=>(ui.catalogCategory==='all'||d.category===ui.catalogCategory)&&(ui.catalogRarity==='all'||d.rarity===ui.catalogRarity)&&(!query||`${d.name} ${d.description} ${d.synergy} ${categoryNames[d.category]} ${G.RARITIES[d.rarity].label} ${G.RARITIES[d.rarity].name}`.toLowerCase().includes(query)));
}
function catalogRows(){
 const items=catalogEntries();
 return items.length?items.map(([key,d])=>`<tr style="${rarityStyle(key)}"><td><div class="catalog-name"><span class="catalog-art rarity-surface" style="${rarityStyle(key)}">${moduleArt(key)}</span><div><strong>${esc(d.name)}</strong><small>${categoryNames[d.category]}</small>${rarityBadge(key)}</div></div></td><td><div class="catalog-footprint">${catalogShape(d.shape)}<span>${d.cargoOnly?'货仓专用':d.shape.length+' 格'}</span></div></td><td class="catalog-price">${fmt(d.price)}${d.rarity==='red'?'<small class="reserved-label">暂未开放获取</small>':''}</td><td><strong>${equipmentEffect(d)}</strong><small>${esc(d.description)}</small></td><td>${esc(d.synergy)}</td></tr>`).join(''):'<tr><td colspan="5" class="catalog-empty">没有符合条件的装备，换个名称、稀有度或分类试试。</td></tr>';
}
function catalogPage(){
 return `${pageHead('MODULE DATABASE / REV.05','装备图鉴','独立舰装与贸易货物。防护规模和减伤质量分别计算。',`<span class="catalog-count">${Object.keys(G.CATALOG).length}<small>种物品已收录</small></span>`)}<section class="panel catalog-panel"><div class="catalog-toolbar"><div class="catalog-categories">${[['all','全部'],...Object.entries(categoryNames)].map(([key,label])=>`<button data-action="catalog-category" data-category="${key}" aria-pressed="${ui.catalogCategory===key}">${label}</button>`).join('')}</div><label class="catalog-search">${icon('scan',17)}<input id="catalog-search" type="search" placeholder="搜索名称、效果或协同" aria-label="搜索装备" value="${esc(ui.catalogQuery)}"></label></div><div class="rarity-filters" aria-label="按稀有度筛选"><button data-action="catalog-rarity" data-rarity="all" aria-pressed="${ui.catalogRarity==='all'}">全部稀有度</button>${Object.entries(G.RARITIES).map(([key,r])=>`<button data-action="catalog-rarity" data-rarity="${key}" aria-pressed="${ui.catalogRarity===key}" style="--rarity-color:${r.color};--rarity-bg:${r.bg}"><i></i>${r.label} · ${r.name}</button>`).join('')}<span id="catalog-result-count">${catalogEntries().length} 件</span></div><div class="catalog-table-wrap"><table class="catalog-table"><thead><tr><th scope="col">装备 / 稀有度</th><th scope="col">占格形状</th><th scope="col">基础价格</th><th scope="col">装配效果</th><th scope="col">相邻协同</th></tr></thead><tbody id="catalog-rows">${catalogRows()}</tbody></table></div><div class="catalog-notes"><p>${icon('trade',16)}供应商舰装最高蓝色，贸易货物可达紫、橙色；冒险者舰装可出现紫色，橙色极少。红色预留未来事件。</p><p>${icon('credits',16)}白 / 绿 / 蓝 / 紫 / 橙 / 红的基础价格倍率为 1 / 2 / 4 / 20 / 100 / 1000。装备出售为基础价的 60%。贸易货物单独定价，产地买卖均半价，所有 NPC 一致。</p><p>${icon('bolt',16)}每门炮可关闭、自动或手动发射，独立计时、耗能和结算伤害；每次有效命中单独扣固定减伤。防御减伤按规模加权，混装可能降低。</p><p>${icon('cpu',16)}关闭的装备不提供属性或邻接加成；多个启用的驾驶核心取最高智能，不叠加。逃离概率最高 92%。无人机与导弹当前共用制导武器逻辑。</p></div></section>`;
}
function bindCatalog(){
 $('#catalog-search')?.addEventListener('input',e=>{ui.catalogQuery=e.target.value;$('#catalog-rows').innerHTML=catalogRows();$('#catalog-result-count').textContent=catalogEntries().length+' 件';});
}
