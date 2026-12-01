import { icon, shipArt } from './art.js';
import { DEFAULT_CAMPAIGN_CONFIG, MAP_SIZE_OPTIONS, getCampaignConfig, getSectorInfo, normalizeCampaignConfig } from './campaign.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sizeNames={15:'紧凑',30:'标准',50:'宽广',80:'辽阔',120:'巨型'};
export function campaignSummary(source){const c=getCampaignConfig(source);return c.mode==='single'?`单星区远征 · ${c.sectorSize} 个地点`:`${c.sectorCount} 个星区 · 每区约 ${c.sectorSize} 个地点`;}

function scenery(){return `<div class="title-scenery" aria-hidden="true"><div class="title-planet"></div><div class="title-orbit orbit-a"></div><div class="title-orbit orbit-b"></div><div class="title-ship">${shipArt()}</div><svg class="title-chart" viewBox="0 0 600 600"><path d="M45 470 135 415 215 435 310 310 385 280 460 170 550 135"/><path d="M135 415 165 285 310 310 290 175 460 170M215 435 405 450 385 280 520 350"/>${[[45,470],[135,415],[215,435],[310,310],[385,280],[460,170],[550,135],[165,285],[290,175],[405,450],[520,350]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4"/>`).join('')}</svg></div>`;}
function frame(content,variant=''){return `<main class="title-screen ${variant}">${scenery()}<header class="title-wordmark">${icon('ship',25)}<span>FRONTIER DRIFTER</span><button class="icon-button" data-action="settings" aria-label="设置">${icon('settings',19)}</button></header>${content}<footer class="title-footer"><span>本地单人航程</span><span>SHIP SYSTEM / 07</span></footer></main>`;}

export function renderMainMenu(state=null,{battlePaused=false}={}){
  const location=state?.map.nodes.find(n=>n.id===state.map.currentId);
  return frame(`<section class="title-command"><span class="title-kicker">FRONTIER DRIFTER</span><h1>边境<br><span>漫游者</span></h1><nav class="title-actions" aria-label="主菜单"><button class="title-primary" data-action="continue-game" ${state?'':'disabled'}>${icon('play',20)}<span>继续游戏</span></button><button data-action="new-game">${icon('plus',19)}<span>新游戏</span></button><button data-action="import">${icon('upload',19)}<span>导入存档</span></button><button data-action="context-help" data-topic="campaign">${icon('help',19)}<span>游戏说明</span></button></nav><input id="menu-save-import" type="file" accept="application/json,.json" hidden>${state?`<div class="title-save"><div><b>${esc(state.ship.name)}号</b><span>航行日 ${state.day}</span></div><p>${esc(campaignSummary(state))}</p><small>${esc(location?.name)}${battlePaused?' · 战斗已暂停':state.encounter?' · 遭遇待处理':state.pendingLoot?.length?' · 有待收取物品':''}</small>${state.campaign?.finalBossDefeated?'<strong class="title-completed">归零者已击败 · 自由探索</strong>':''}</div>`:'<p class="title-no-save">暂无可继续的航程</p>'}</section>`);
}

export function renderDifficultyPreview(config){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  const levels=c.mode==='single'?Array.from({length:10},(_,i)=>i+1):Array.from({length:c.sectorCount},(_,i)=>getSectorInfo(i+1,c).difficulty);
  return `<div class="voyage-difficulty" role="img" aria-label="${c.mode==='single'?'距离':'各星区'}难度：${levels.join('、')}">${levels.map((level,index)=>`<span style="--threat:${level}" title="${c.mode==='single'?'距离段':'星区'} ${index+1} · 难度 ${level}"><b>${level}</b></span>`).join('')}</div><div class="voyage-scale-labels"><span>${c.mode==='single'?'起点':'边境'}</span><span>最终目标 · 难度 10</span></div>`;
}

export function renderNewGame(config=DEFAULT_CAMPAIGN_CONFIG){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  return frame(`<section class="voyage-setup"><div class="voyage-heading"><div><span class="title-kicker">NEW VOYAGE</span><h1>新航程</h1></div><button class="context-help" data-action="context-help" data-topic="campaign">${icon('help',17)}规则说明</button></div><div class="voyage-modes" role="group" aria-label="航程模式">${[['sectors','星区远航','map'],['single','单星区远征','scan']].map(([mode,name,art])=>`<button data-action="campaign-mode" data-mode="${mode}" aria-pressed="${c.mode===mode}">${icon(art,23)}<span>${name}</span></button>`).join('')}</div><div class="voyage-fields">${c.mode==='sectors'?`<label for="voyage-count"><span>星区总数</span><input id="voyage-count" type="number" min="2" max="30" step="1" value="${c.sectorCount}" inputmode="numeric" aria-describedby="voyage-count-range"/><small id="voyage-count-range">2–30 个星区</small></label>`:'<div class="voyage-single-stat"><span>星区总数</span><strong>01</strong><small>连续大地图</small></div>'}<label for="voyage-size"><span>${c.mode==='single'?'地图规模':'每个星区规模'}</span><select id="voyage-size">${MAP_SIZE_OPTIONS[c.mode].map(size=>`<option value="${size}" ${size===c.sectorSize?'selected':''}>${sizeNames[size]} · ${size} 个地点${size===15?'左右':''}</option>`).join('')}</select></label></div><div class="voyage-preview"><div><h2>难度分布</h2><b id="voyage-summary">${esc(campaignSummary(c))}</b></div><div id="voyage-difficulty-preview">${renderDifficultyPreview(c)}</div></div><div class="voyage-buttons"><button class="btn subtle" data-action="main-menu">返回</button><button class="btn primary" data-action="start-new-game">${icon('play',18)}开始航程</button></div></section>`,'setup-screen');
}

export const FINAL_STORY=Object.freeze({
  introTitle:'最终信号：归零者',
  intro:'这里是旧航路网络的控制中枢。守卫舰“归零者”仍在执行封锁命令，把所有来访舰船视为入侵者。关闭它的核心，空间站之间的最后一道封锁就能解除。',
  outroTitle:'航路封锁已解除',
  outro:'归零者的主炮熄灭，控制中枢发出了数百年前就该发送的解除封锁指令。附近空间站重新接入航路网络，向游隼号发来确认：航道已开放。',
});
