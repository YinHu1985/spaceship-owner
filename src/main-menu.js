import { icon, shipArt } from './art.js';
import { SHIP_COLORS, normalizeShipIdentity } from './player-art.js';
import { SHIP_CONFIGURATIONS, configurationDimensions } from './ship-config.js';
import { DEFAULT_CAMPAIGN_CONFIG, MAP_SIZE_OPTIONS, PRESSURE_PRESETS, getCampaignConfig, getSectorInfo, normalizeCampaignConfig } from './campaign.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sizeNames={15:'紧凑',30:'标准',50:'宽广',80:'辽阔',120:'巨型'};
export function campaignSummary(source){const c=getCampaignConfig(source);return c.mode==='single'?`单星区远征 · ${c.sectorSize} 个地点`:`${c.sectorCount} 个星区 · 每区约 ${c.sectorSize} 个地点`;}

function scenery(ship={}){return `<div class="title-scenery" aria-hidden="true"><div class="title-planet"></div><div class="title-orbit orbit-a"></div><div class="title-orbit orbit-b"></div><div class="title-ship">${shipArt(ship)}</div><svg class="title-chart" viewBox="0 0 600 600"><path d="M45 470 135 415 215 435 310 310 385 280 460 170 550 135"/><path d="M135 415 165 285 310 310 290 175 460 170M215 435 405 450 385 280 520 350"/>${[[45,470],[135,415],[215,435],[310,310],[385,280],[460,170],[550,135],[165,285],[290,175],[405,450],[520,350]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4"/>`).join('')}</svg></div>`;}
function frame(content,variant='',ship={}){return `<main class="title-screen ${variant}">${scenery(ship)}<header class="title-wordmark">${icon('ship',25)}<span>FRONTIER DRIFTER</span><button class="icon-button" data-action="settings" aria-label="设置">${icon('settings',19)}</button></header>${content}<footer class="title-footer"><span>本地单人航程</span><span>SHIP SYSTEM / 07</span></footer></main>`;}

export function renderMainMenu(state=null,{battlePaused=false}={}){
  const location=state?.map.nodes.find(n=>n.id===state.map.currentId);
  return frame(`<section class="title-command"><span class="title-kicker">FRONTIER DRIFTER</span><h1>边境<br><span>漫游者</span></h1><nav class="title-actions" aria-label="主菜单"><button class="title-primary" data-action="continue-game" ${state?'':'disabled'}>${icon('play',20)}<span>继续游戏</span></button><button data-action="new-game">${icon('plus',19)}<span>新游戏</span></button><button data-action="import">${icon('upload',19)}<span>导入存档</span></button><button data-action="context-help" data-topic="campaign">${icon('help',19)}<span>游戏说明</span></button></nav><input id="menu-save-import" type="file" accept="application/json,.json" hidden>${state?`<div class="title-save"><div><b>${esc(state.ship.name)}号</b><span>航行日 ${state.day}</span></div><p>${esc(campaignSummary(state))}</p><small>${esc(location?.name)}${battlePaused?' · 战斗已暂停':state.encounter?' · 遭遇待处理':state.pendingLoot?.length?' · 有待收取物品':''}</small>${state.campaign?.finalBossDefeated?'<strong class="title-completed">归零者已击败 · 自由探索</strong>':''}</div>`:'<p class="title-no-save">暂无可继续的航程</p>'}</section>`,'',state?.ship);
}

export function renderDifficultyPreview(config){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  const levels=c.mode==='single'?Array.from({length:10},(_,i)=>i+1):Array.from({length:c.sectorCount},(_,i)=>getSectorInfo(i+1,c).difficulty);
  return `<div class="voyage-difficulty" role="img" aria-label="${c.mode==='single'?'距离':'各星区'}难度：${levels.join('、')}">${levels.map((level,index)=>`<span style="--threat:${level}" title="${c.mode==='single'?'距离段':'星区'} ${index+1} · 难度 ${level}"><b>${level}</b></span>`).join('')}</div><div class="voyage-scale-labels"><span>${c.mode==='single'?'起点':'边境'}</span><span>最终目标 · 难度 10</span></div>`;
}

export function renderPressureSettings(config){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG,p=c.pressure;
  const custom=p.preset==='custom',off=p.preset==='off';
  return `<section class="voyage-pressure" id="voyage-pressure-config"><div class="voyage-pressure-heading"><h2>主线推进</h2><button class="context-help" data-action="context-help" data-topic="campaign">${icon('help',15)}规则</button></div><label class="voyage-pressure-preset" for="voyage-pressure-preset"><span>AI 侵攻频率</span><select id="voyage-pressure-preset">${Object.entries(PRESSURE_PRESETS).map(([key,preset])=>`<option value="${key}" ${p.preset===key?'selected':''}>${esc(preset.label)}</option>`).join('')}</select></label><div class="voyage-pressure-fields" ${off?'hidden':''}><label for="voyage-pressure-grace"><span>开始侵攻前</span><div><input id="voyage-pressure-grace" type="number" min="1" max="10000" step="1" value="${p.graceSteps}" ${custom?'':'readonly'} inputmode="numeric"><small>次航行</small></div></label><label for="voyage-pressure-interval"><span>每轮推进间隔</span><div><input id="voyage-pressure-interval" type="number" min="1" max="1000" step="1" value="${p.intervalSteps}" ${custom?'':'readonly'} inputmode="numeric"><small>次航行</small></div></label></div><small class="voyage-pressure-note">${off?'不发生星系沦陷，仍可挑战最终中枢。':custom?'按设定航行步数推进。':'参数已按地图规模调整。'}${off?'':' 交易、配装和战斗不推进计时。'}</small></section>`;
}

export function renderCampaignIntro(state){
  const p=state.campaign.config.pressure;
  return `<div class="eyebrow">PRIORITY / NAVIGATION NETWORK</div><h2>航路接管警报</h2><div class="campaign-intro-copy"><p>旧航路管理 AI 已失控。它正在重新接管沿途的自动防卫设施，边境网络将最先失守。</p><p>控制源位于${state.campaign.config.mode==='single'?'远端高威胁区域':'最后一个星区'}的静默中枢。摧毁守卫舰「归零者」，即可解除全域封锁。</p></div><div class="campaign-intro-status">${p.preset==='off'?'本次航程未启用侵攻推进。':`首次侵攻前可航行 ${p.graceSteps} 步 · 每 ${p.intervalSteps} 步推进一轮`}</div><div class="modal-actions"><button class="btn primary" data-action="close-modal">确认航路情报</button></div>`;
}

export function renderShipSetup(shipOptions={}){
  const ship=normalizeShipIdentity(shipOptions),dimensions=configurationDimensions(ship.configuration);
  return `<section class="voyage-ship-setup"><div class="voyage-ship-heading"><span class="title-kicker">SHIP REGISTRY</span><h2>舰船登记</h2></div><div id="voyage-ship-preview" class="voyage-ship-preview">${shipArt(ship)}</div><div class="voyage-ship-readout"><strong id="voyage-ship-name">${esc(ship.name)}号</strong><span id="voyage-ship-capacity">主仓 ${dimensions.main.usable} 格 · 货仓 ${dimensions.cargo.usable} 格</span></div><div class="voyage-configurations" role="group" aria-label="开局舰船构型">${Object.entries(SHIP_CONFIGURATIONS).map(([key,configuration])=>`<button type="button" data-action="new-ship-configuration" data-configuration="${key}" aria-pressed="${ship.configuration===key}">${icon(key==='freight'?'cargo':key==='combat'?'target':'ship',18)}<span>${configuration.name}</span></button>`).join('')}</div><div class="voyage-name-field"><label for="voyage-ship-name-input">舰名</label><div><input id="voyage-ship-name-input" type="text" maxlength="32" value="${esc(shipOptions.name??ship.name)}" autocomplete="off" aria-describedby="voyage-ship-name-help"><button type="button" class="icon-button" data-action="random-ship-name" aria-label="随机舰名" title="随机舰名">${icon('reset',18)}</button></div><small id="voyage-ship-name-help">最多 16 字 · 不含“号”</small></div><div class="voyage-paint-heading"><span>舰体涂装</span><b id="voyage-paint-name">${SHIP_COLORS[ship.color].name}</b></div><div class="voyage-paints" role="group" aria-label="舰体涂装">${Object.entries(SHIP_COLORS).map(([key,color])=>`<button type="button" data-action="new-ship-color" data-color="${key}" aria-label="${color.name}涂装" aria-pressed="${ship.color===key}" style="--ship-paint:${color.paint}"><span aria-hidden="true"></span>${icon('check',15)}</button>`).join('')}</div></section>`;
}

export function renderNewGame(config=DEFAULT_CAMPAIGN_CONFIG,shipOptions={}){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  return frame(`<section class="voyage-setup"><div class="voyage-heading"><div><span class="title-kicker">NEW VOYAGE</span><h1>新航程</h1></div><button class="context-help" data-action="context-help" data-topic="campaign">${icon('help',17)}规则说明</button></div><div class="voyage-setup-columns"><section class="voyage-world-setup"><div class="voyage-modes" role="group" aria-label="航程模式">${[['sectors','星区远航','map'],['single','单星区远征','scan']].map(([mode,name,art])=>`<button data-action="campaign-mode" data-mode="${mode}" aria-pressed="${c.mode===mode}">${icon(art,23)}<span>${name}</span></button>`).join('')}</div><div class="voyage-fields">${c.mode==='sectors'?`<label for="voyage-count"><span>星区总数</span><input id="voyage-count" type="number" min="2" max="30" step="1" value="${c.sectorCount}" inputmode="numeric" aria-describedby="voyage-count-range"/><small id="voyage-count-range">2–30 个星区</small></label>`:'<div class="voyage-single-stat"><span>星区总数</span><strong>01</strong><small>连续大地图</small></div>'}<label for="voyage-size"><span>${c.mode==='single'?'地图规模':'每个星区规模'}</span><select id="voyage-size">${MAP_SIZE_OPTIONS[c.mode].map(size=>`<option value="${size}" ${size===c.sectorSize?'selected':''}>${sizeNames[size]} · ${size} 个地点${size===15?'左右':''}</option>`).join('')}</select></label></div><div class="voyage-preview"><div><h2>难度分布</h2><b id="voyage-summary">${esc(campaignSummary(c))}</b></div><div id="voyage-difficulty-preview">${renderDifficultyPreview(c)}</div></div>${renderPressureSettings(c)}</section>${renderShipSetup(shipOptions)}</div><div class="voyage-buttons"><button class="btn subtle" data-action="main-menu">返回</button><button class="btn primary" data-action="start-new-game">${icon('play',18)}开始航程</button></div></section>`,'setup-screen',shipOptions);
}

export const FINAL_STORY=Object.freeze({
  introTitle:'最终信号：归零者',
  intro:'失控 AI 的指令源就在这里。守卫舰“归零者”正维持对全域防卫网络的接管。摧毁它的控制核心，所有沦陷星系都将解除封锁。',
  outroTitle:'航路封锁已解除',
  outro:'归零者的主炮熄灭，接管指令停止传输。各地防卫设施退出敌对模式，沦陷港口陆续恢复通讯。AI 侵攻已经终止，所有航道重新开放。',
});
