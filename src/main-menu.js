import { icon } from './art.js';
import { HULL_TYPES, normalizeHullType } from './hull-types.js';
import { renderHullChoices, renderHullPreview } from './ui/views/hull-selector.js';
import { SHIP_COLORS, normalizeShipIdentity } from './player-art.js';
import { hullDimensions } from './ship-config.js';
import { CAMPAIGN_STARTS, CHART_SHAPES, DEFAULT_CAMPAIGN_CONFIG, MAP_SIZE_OPTIONS, OPEN_CHART_SIZES, PRESSURE_PRESETS, canChooseChartShape, getCampaignConfig, getChartRules, getChartShape, getSectorInfo, normalizeCampaignConfig } from './campaign.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sizeNames={15:'紧凑',30:'标准',50:'宽广',80:'辽阔',120:'巨型',150:'宏大',200:'浩瀚'};
export function campaignSummary(source){
  const c=getCampaignConfig(source);
  if(c.smallSectorSize)return `开放世界 · 主星区 ${c.sectorSize} 个地点 · ${c.sectorCount-1} 个小星区各 ${c.smallSectorSize} 个地点`;
  if(c.ruleset==='open')return `开放世界 · ${c.sectorCount} 个星区 · 每区 ${c.sectorSize} 个地点`;
  return c.mode==='single'?`逃亡模式 · 单星区远征 · ${c.sectorSize} 个地点`:`逃亡模式 · ${c.sectorCount} 个星区 · 每区约 ${c.sectorSize} 个地点`;
}

function frame(content, variant = '') {
  return `<main class="title-screen ${variant}">
    ${variant==='menu-screen'?'<div class="title-scenery" aria-hidden="true"><img fetchpriority="high" src="./src/assets/scenes/wake.webp" alt=""></div>':''}
    <header class="title-wordmark">${icon('ship',25)}<span>FRONTIER DRIFTER</span><button class="icon-button" data-action="settings" aria-label="设置" data-hint="设置">${icon('settings',19)}</button></header>
    ${content}
  </main>`;
}

export function renderLandscapeHint() {
  return `<svg class="turn-phone" viewBox="0 0 120 120" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="60" cy="60" r="54" stroke-opacity=".16" stroke-dasharray="2 6"/>
    <path d="M69 9a52 52 0 0 1 42 42l-9-7m9 7 6-10M51 111A52 52 0 0 1 9 69l9 7m-9-7-6 10"/>
    <rect x="21" y="39" width="78" height="42" rx="7" stroke-opacity=".36" stroke-dasharray="4 5"/>
    <g class="turn-phone-device">
      <rect x="39" y="21" width="42" height="78" rx="7" fill="#0e1d32" stroke-width="2.5"/>
      <path d="M55 27h10M53 93h14"/>
      <path d="M60 46l11 24-11-5-11 5zM60 55v10" stroke="#ade0db"/>
    </g>
  </svg>
  <h2>建议横屏游玩</h2>
  <p>旋转手机后，此提示会自动关闭。</p>
  <button type="button" class="btn subtle" data-action="close-modal">继续竖屏</button>`;
}

export function renderMainMenu(state = null, { battlePaused = false, invalidSave = false } = {}) {
  const location = state?.map.nodes.find(node => node.id === state.map.currentId);
  const resume = ['continue-game', '继续游戏', 'play'];
  const actions = [
    ['new-invasion', '逃亡模式', 'ship'],
    ['new-open', '开放世界', 'map'],
    ['load-game', '读取存档', 'save'],
    ['context-help', '游戏说明', 'help'],
  ];
  actions.splice(state?0:2,0,resume);
  const menuButtons = actions.map(([action, label, glyph]) => {
    const primary = action==='continue-game' && !!state;
    const attrs = action === 'context-help' ? ' data-topic="campaign"' : '';
    const disabled = action === 'continue-game' && !state ? ' disabled' : '';
    return `<button class="${primary ? 'title-primary' : ''}" data-action="${action}"${attrs}${disabled}>${icon(glyph,20)}<span>${label}</span></button>`;
  });
  const status = battlePaused ? '战斗已暂停' : state?.encounter ? '遭遇待处理' : state?.pendingLoot?.length ? '有待收取物品' : '';
  const noSave = invalidSave ? '本地存档已损坏或版本不兼容，可读取其他存档。' : '暂无可继续的航程';
  const save = state ? `<div class="title-save"><div><b>${esc(state.ship.name)}号 · ${HULL_TYPES[normalizeHullType(state.ship.hullType)].name}</b><span>航行第 ${state.day} 周</span></div><p>${esc(campaignSummary(state))}</p><small>${esc(location?.name)}${status ? ' · '+status : ''}</small>${state.campaign?.finalBossDefeated ? '<strong class="title-completed">归零者已击败 · 自由探索</strong>' : ''}</div>` : `<p class="title-no-save">${noSave}</p>`;
  return frame(`<section class="title-command"><h1>边境<br><span>漫游者</span></h1><nav class="title-actions" aria-label="主菜单">${menuButtons.join('')}</nav>${save}</section>`, 'menu-screen');
}

function mainChartOnly(config) {
  return config.smallSectorSize && !canChooseChartShape({sectorSize:config.smallSectorSize});
}

export function renderDifficultyPreview(config){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  if(c.ruleset==='open')return '';
  const levels=c.mode==='single'?Array.from({length:10},(_,i)=>i+1):Array.from({length:c.sectorCount},(_,i)=>getSectorInfo(i+1,c).difficulty);
  return `<div class="voyage-difficulty${levels.length>15?' dense-difficulty':''}" role="img" aria-label="${c.mode==='single'?'距离':'各星区'}难度：${levels.join('、')}">${levels.map((level,index)=>`<span style="--threat:${level}" data-hint="${c.mode==='single'?'距离段':'星区'} ${index+1} · 难度 ${level}"><b>${level}</b></span>`).join('')}</div><div class="voyage-scale-labels"><span>${c.mode==='single'?'起点':'边境'}</span><span>最终目标 · 难度 10</span></div>`;
}

export function campaignStartSummary(config,compact=false){
  const start=CAMPAIGN_STARTS[config.start??'standard'];
  const {fullExploration,fogOfWar}=getChartRules(config);
  const shape=!compact&&canChooseChartShape(config)?` · ${CHART_SHAPES[getChartShape(1,config)]}${mainChartOnly(config)?'主星区':'星图'}`:'';
  const chart=compact?'':`${shape} · ${fullExploration?'开局全探索':'逐步探索'} · ${fogOfWar?'战争迷雾开启':'无战争迷雾'}`;
  if(config.ruleset==='open')return `${compact?'':'开局资金 · '+start.funds+' · '}${start.credits.toLocaleString('zh-CN')} 信用点${chart}`;
  const {preset,graceSteps,intervalSteps,restSteps}=config.pressure;
  const name=start.pressure!==preset?'自定义':compact?'':start.name;
  const timing=preset==='off'?'入侵关闭':`${graceSteps} 周后入侵 · ${intervalSteps===1?'连推 3 周':`每 ${intervalSteps} 周推进，连推 3 批`} · 休整 ${restSteps} 周`;
  return [name,`${start.credits.toLocaleString('zh-CN')} 信用点`,timing].filter(Boolean).join(' · ')+chart;
}

export function renderCampaignStarts(config){
  const key=config.start??'standard',open=config.ruleset==='open';
  const heading=open?'开局资金':'推荐开局';
  return `<section class="voyage-starts" aria-labelledby="start-heading">
    <h2 id="start-heading">${heading}</h2>
    <div role="group" aria-labelledby="start-heading">
      ${Object.entries(CAMPAIGN_STARTS).map(([id,start])=>`
        <button type="button" data-action="campaign-start" data-start="${id}"
          aria-pressed="${id===key&&(open||config.pressure.preset===start.pressure)}">
          <strong>${open?start.funds:start.name}</strong>
          <span>${icon('credits',14)}${start.credits.toLocaleString('zh-CN')}</span>
          ${open?'':`<small>${PRESSURE_PRESETS[start.pressure].label}入侵</small>`}
        </button>`).join('')}
    </div>
    ${open?'':`<p class="voyage-start-summary" aria-live="polite">${campaignStartSummary(config,true)}</p>`}
  </section>`;
}

export function renderPressureSettings(config){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG,p=c.pressure;
  if(c.ruleset==='open')return '';
  const custom=p.preset==='custom',off=p.preset==='off';
  const field=(id,label,value,min,max)=>`<label for="voyage-pressure-${id}"><span>${label}</span>
    <div><input id="voyage-pressure-${id}" type="number" min="${min}" max="${max}" step="1" value="${value}" ${custom?'':'readonly'} inputmode="numeric"><small>周</small></div></label>`;
  return `<section class="voyage-pressure" id="voyage-pressure-config">
    <div class="voyage-pressure-heading"><h2>主线推进</h2></div>
    <label class="voyage-pressure-preset" for="voyage-pressure-preset"><span>AI 入侵节奏</span><select id="voyage-pressure-preset">${Object.entries(PRESSURE_PRESETS).map(([key,preset])=>`<option value="${key}" ${p.preset===key?'selected':''}>${esc(preset.label)}</option>`).join('')}</select></label>
    <div class="voyage-pressure-fields" ${off?'hidden':''}>
      ${field('grace','首次入侵',p.graceSteps,1,10000)}
      ${field('interval','批次间隔',p.intervalSteps,1,1000)}
      ${field('rest','每三批休整',p.restSteps,0,1000)}
    </div>
    <small class="voyage-pressure-note">${off?'不发生星系沦陷，仍可挑战最终中枢。':c.mode==='single'?'从起点沿航路向外扩散，每三批额外休整一次。':'每个星区从入口向出口推进三批，休整后再入侵下一区。'}</small></section>`;
}

export function renderShipSetup(shipOptions={}){
  const ship=normalizeShipIdentity(shipOptions),dimensions=hullDimensions(ship.hullType);
  return `<section class="voyage-ship-setup">
    <div class="voyage-ship-heading"><h2>舰船登记</h2><strong id="voyage-ship-name">${esc(ship.name)}号</strong></div>
    <div id="voyage-ship-preview" class="hull-preview" aria-live="polite">${renderHullPreview(ship)}</div>
    ${renderHullChoices(ship)}
    <div class="voyage-ship-readout"><span>初始舱位</span><span id="voyage-ship-capacity">主仓 ${dimensions.main.usable} 格 · 舰队货仓 ${dimensions.cargo.width}×${dimensions.cargo.height}</span></div>
    <div class="voyage-name-field">
      <label for="voyage-ship-name-input">舰名</label>
      <div><input id="voyage-ship-name-input" type="text" maxlength="32" value="${esc(shipOptions.name??ship.name)}" autocomplete="off" aria-describedby="voyage-ship-name-help">
        <button type="button" class="icon-button" data-action="random-ship-name" aria-label="随机舰名" data-hint="随机舰名">${icon('reset',18)}</button></div>
      <small id="voyage-ship-name-help">最多 16 字 · 不含“号”</small>
    </div>
    <div class="voyage-paint-heading"><span>舰体涂装</span><b id="voyage-paint-name">${SHIP_COLORS[ship.color].name}</b></div>
    <div class="voyage-paints" role="group" aria-label="舰体涂装">
      ${Object.entries(SHIP_COLORS).map(([key,color])=>`<button type="button" data-action="new-ship-color" data-color="${key}" aria-label="${color.name}涂装" aria-pressed="${ship.color===key}" style="--ship-paint:${color.paint}"><span aria-hidden="true"></span>${icon('check',15)}</button>`).join('')}
    </div>
  </section>`;
}

// Small silhouettes illustrate the distribution of systems, not gate links.
const spiralIcon=(arms,curve,dots)=>Array.from({length:arms},(_,i)=>
  `<path d="${curve}" pathLength="${dots+.05}" transform="rotate(${i*360/arms})"/>`).join('');
const shapeIcons={
  disk:'<circle r="11" pathLength="16"/><circle r="6" pathLength="8"/><circle r="1" fill="currentColor"/>',
  ring:'<circle r="12" pathLength="16"/><circle r="8" pathLength="12"/>',
  square:'<path d="M-10-10H11M-10-5H11M-10 0H11M-10 5H11M-10 10H11" stroke-dasharray=".1 4.9"/>',
  spiral2:spiralIcon(2,'M0 0C-5 4-9-2-5-6S10-13 13 0',8),
  spiral3:spiralIcon(3,'M0 0C-9-6 9-13 13 0',6),
  spiral4:spiralIcon(4,'M0 0C-4-8 10-12 13 0',6),
};
export function renderChartShapeField(config) {
  if(!canChooseChartShape(config))return '';
  const selected=getChartShape(1,config);
  return `<div class="voyage-shape">
    <span id="voyage-shape-label">${mainChartOnly(config)?'主星区形状':'星图形状'}</span>
    <div role="group" aria-labelledby="voyage-shape-label">
      ${Object.entries(CHART_SHAPES).map(([key,label])=>`
        <button type="button" data-action="campaign-shape" data-shape="${key}" aria-pressed="${selected===key}">
          <svg aria-hidden="true" viewBox="-15 -15 30 30" fill="none" stroke="currentColor"
            stroke-width="2.4" stroke-linecap="round" stroke-dasharray=".05 .95">${shapeIcons[key]}</svg>
          ${label}
        </button>`).join('')}
    </div>
  </div>`;
}

function worldSetup(c) {
  const open = c.ruleset==='open';
  const multi = !open && c.mode==='sectors';
  const {fullExploration,fogOfWar}=getChartRules(c);
  const sizes = open ? OPEN_CHART_SIZES : MAP_SIZE_OPTIONS[c.mode];
  const shapeMin = multi && sizes.find(sectorSize=>canChooseChartShape({sectorSize}));
  const modes = [['sectors','星区远航','map'],['single','单星区远征','scan']];
  return `<section class="voyage-world-setup">
    ${renderCampaignStarts(c)}
    ${open?'':`<div class="voyage-modes" role="group" aria-label="星区布局">${modes.map(([key,name,art])=>
      `<button data-action="campaign-mode" data-mode="${key}" aria-pressed="${c.mode===key}">${icon(art,21)}<span>${name}</span></button>`).join('')}</div>`}
    <div class="voyage-fields">
      ${multi?`<label for="voyage-count"><span>星区总数</span><input id="voyage-count" type="number" min="2" max="30" step="1" value="${c.sectorCount}" inputmode="numeric" aria-describedby="voyage-count-range"/><small id="voyage-count-range">2–30 个星区</small></label>`:
        renderChartShapeField(c) ||
        `<div class="voyage-single-stat"><span>星区总数</span><strong>${String(c.sectorCount).padStart(2,'0')}</strong><small>${open?'环形航路':'连续大地图'}</small></div>`}
      <label for="voyage-size"><span>${c.smallSectorSize?'主星区规模':c.mode==='single'?'地图规模':'每个星区规模'}</span>
        <select id="voyage-size">${sizes.map(size=>`<option value="${size}" ${size===c.sectorSize?'selected':''}>${sizeNames[size]} · ${size} 个地点${size===15?'左右':''}</option>`).join('')}</select>
        ${shapeMin?`<small>每区 ${shapeMin} 个地点起可选形状</small>`:''}
      </label>
    </div>
    ${multi?`<div id="voyage-multi-shape">${renderChartShapeField(c)}</div>`:''}
    <div class="voyage-chart-options" role="group" aria-label="星图情报">
      <label><input type="checkbox" id="voyage-full-exploration" aria-label="开局全探索"${fullExploration?' checked':''}>开局全探索</label>
      <label><input type="checkbox" id="voyage-no-fog" aria-label="无战争迷雾"${fogOfWar?'':' checked'}>无战争迷雾</label>
    </div>
    ${open?'':`<div class="voyage-preview"><div><h2>难度分布</h2><b id="voyage-summary">${esc(campaignSummary(c))}</b></div>
      <div id="voyage-difficulty-preview">${renderDifficultyPreview(c)}</div>
    </div>
    ${renderPressureSettings(c)}`}
  </section>`;
}

export function renderNewGame(config=DEFAULT_CAMPAIGN_CONFIG,shipOptions={}){
  const c=normalizeCampaignConfig(config)||DEFAULT_CAMPAIGN_CONFIG;
  return frame(`<section class="voyage-setup">
    <div class="voyage-heading"><h1>${c.ruleset==='open'?'开放世界':'逃亡模式'}</h1><button class="context-help" data-action="context-help" data-topic="campaign">${icon('help',17)}规则说明</button></div>
    <div class="voyage-setup-columns">${worldSetup(c)}${renderShipSetup(shipOptions)}</div>
    <div class="voyage-buttons"><button class="btn subtle" data-action="main-menu">返回</button><button class="btn primary" data-action="start-new-game">${icon('play',18)}开始航程</button></div>
  </section>`,'setup-screen');
}

export const FINAL_STORY=Object.freeze({
  introTitle:'最终信号：归零者',
  intro:'失控 AI 的指令源就在这里。守卫舰“归零者”正维持对全域防卫网络的接管。摧毁它的控制核心，所有沦陷星系都将解除封锁。',
  outroTitle:'航路封锁已解除',
  outro:'归零者的主炮熄灭，接管指令停止传输。各地防卫设施退出敌对模式，沦陷港口陆续恢复通讯。AI 侵攻已经终止，所有航道重新开放。',
});
