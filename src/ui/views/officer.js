import { getOfficer, officerLine } from '../../officers.js';
import { getCampaignRules, getChartRules } from '../../campaign.js';
import { HULL_TYPES } from '../../hull-types.js';
import { abilityProfile } from '../../hull-abilities.js';
import { icon } from '../../art.js';
import { esc } from '../view-helpers.js';

// Bridge calls follow the flagship. Training calls belong to the selected ship.
export function officerBadge(hullType, preview = false, level = 0) {
  const o = getOfficer(hullType);
  const title = preview ? '查看' + HULL_TYPES[o.hullType].name + '副官' : '联系旗舰副官';
  return `<button type="button" class="officer-link ${preview?'preview-officer':'bridge-officer'}"
      data-action="officer" ${preview?`data-officer="${o.hullType}" data-level="${level}"`:''}
      style="--voice:${o.color}" data-hint="${title} · ${esc(o.name)}" aria-label="${title} · ${esc(o.name)}">
    <span class="officer-face"><img src="${o.portrait}" alt="" draggable="false"></span>
    <span class="officer-label"><small>AI 副官</small><b>${esc(o.name)}</b></span>
    ${icon('chevron',13)}
  </button>`;
}

const investigationScenes = new Map([
  ['depressurized_hold','wreck'], ['drydock','yard'], ['bonded_container','market'],
  ['broken_telescope','wreck'], ['ship_breaker','yard'], ['mail_pod','wreck'],
  ['crystal_furnace','yard'], ['spinning_tug','wreck'], ['black_box','wreck'],
  ['false_distress','wreck'], ['repair_swarm','yard'], ['double_star','chart'],
  ['ghost_shift','market'], ['phase_buoys','gate'], ['echo_chamber','gate'], ['frozen_moment','gate'],
]);

export function investigationScene(id) {
  return investigationScenes.get(id) || 'chart';
}

// Investigation decisions and campaign alerts retain their own modal actions.
export function officerScene({ hullType, scene, source, title, cue, copy = '', actions }) {
  const o = getOfficer(hullType);
  const line = officerLine(o.hullType, cue);
  return `<article class="transmission" style="--voice:${o.color}" data-speaker="${o.hullType}">
    <div class="transmission-art" aria-hidden="true">
      <img class="transmission-plate" src="./src/assets/scenes/${scene}.webp" alt="">
      <img class="transmission-person" src="${o.portrait}" alt="">
    </div>
    <header class="transmission-header">
      <span>${icon('scan',16)}${esc(source)}</span>
      <h2>${esc(title)}</h2>
    </header>
    <div class="transmission-desk">
      <div class="transmission-script">
        <div class="transmission-speaker"><strong>${esc(o.name)}</strong><span>AI 副官 · ${esc(o.role)}</span></div>
        <p class="transmission-line">${esc(line)}</p>
        ${copy}
      </div>
      <div class="transmission-actions">${actions}</div>
    </div>
  </article>`;
}

const localComms = new Map([
  ['station', 'station'], ['salvage', 'wreck'], ['anomaly', 'signal'], ['combat', 'hazard'],
]);

export function speaker({hullType,name,role,color,portrait}) {
  return {id:hullType,name,role:'AI 副官 · '+role,color,portrait};
}

export function campaignIntro(state) {
  const {mode,pressure}=state.campaign.config;
  const {fullExploration,fogOfWar}=getChartRules(state);
  const o=getOfficer(state.ship.hullType);
  if(getCampaignRules(state).objective==='none')return {
    title:'整备完毕',source:'航程通讯',speaker:speaker(o),
    lines:[
      {text:(fullExploration?'各星系的资料都已录入星图。':'星港和星门的位置已经标好了，其他资料等我们抵达后再补全。')+
        (fogOfWar?'飞出扫描范围后，我们就看不到当地的舰队了。':'我们可以随时查看各地的舰队动向。')},
      {text:'蓝色放大镜代表尚未调查的信号，金色矿晶代表可采集的资源。点星图下方的图例就能分别开关。'},
      {text:(fullExploration?'':'和港里的商人、冒险者聊聊近况，偶尔能听到航路传闻。我会把消息记进航行日志。')+'要是在星港休息几周，别忘了先看委托期限。'},
      {text:'我们没有指定目的地。星港间的生意、荒野里的遗迹，先去哪里由你决定。'},
    ],
  };
  const destination=mode==='single'?'远端高威胁区域':'最后一个星区';
  return {
    title:'航路接管警报',source:'主线通讯',speaker:speaker(o),
    lines:[
      {text:o.lines.start},
      {text:'旧航路管理 AI 失控了。它正在接管沿途的自动防卫设施，最先受到威胁的是边境网络。'},
      {text:`我追踪到了控制信号，源头在${destination}的静默中枢。摧毁守卫舰「归零者」，就能解除全域封锁。`},
      {text:pressure.preset==='off'?'本次航程未启用侵攻推进。我们可以按自己的节奏准备出发。':
        `${pressure.graceSteps} 周后，入侵就会开始。${pressure.intervalSteps===1?'每周':`每 ${pressure.intervalSteps} 周`}推进一批。${pressure.restSteps?`每推进三批，敌军就会休整 ${pressure.restSteps} 周。`:'敌军不会休整。'}`},
    ],
  };
}

export function trainingDialogue(ship) {
  const officer=getOfficer(ship.hullType),level=ship.upgrades.ability;
  return {
    title:`${HULL_TYPES[ship.hullType].abilityName} Lv.${level}`,source:`${ship.name}号 · AI 训练完成`,
    speaker:speaker(officer),lines:[{text:officerLine(ship.hullType,'training'+level)}],
  };
}

export function officerDialogue(hullType, flagship = null, node = null, level = flagship?.upgrades?.ability) {
  const o=getOfficer(hullType),hull=HULL_TYPES[o.hullType];
  const ability=abilityProfile(o.hullType,level);
  const cue=flagship&&localComms.get(node?.type);
  const choices=[{label:`介绍一下「${hull.abilityName}」`,next:1}];
  if(cue)choices.push({label:'说说你自己吧',next:2});
  choices.push({label:flagship?'结束通讯':'返回',next:null});
  const lines=[
    {text:cue?o.lines[cue]:o.intro,choices,optional:true},
    {text:`这艘${hull.name}的专属能力是「${hull.abilityName}」。${ability.description}`,next:null,
      illustration:`./src/assets/ships/${o.hullType}.webp`},
  ];
  if(cue)lines.push({text:o.intro});
  return {
    title:hull.name,source:flagship?`旗舰通讯 · ${flagship.name}号`:'舰型档案',
    speaker:speaker(o),lines,
  };
}

// Brief inline communications keep the existing preflight and reward actions.
export function officerCall(hullType, cue) {
  const o = getOfficer(hullType);
  return `<div class="officer-call" data-speaker="${o.hullType}" style="--voice:${o.color}">
    <span class="officer-face"><img src="${o.portrait}" alt=""></span>
    <div><b>${esc(o.name)} · ${esc(o.role)}</b><p>${esc(officerLine(o.hullType,cue))}</p></div>
  </div>`;
}
