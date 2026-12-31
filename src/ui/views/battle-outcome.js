import { HULL_TYPES } from '../../hull-types.js';
import { isDocked } from '../../location-access.js';
import { previewHuntFailure } from '../../contracts.js';
import { FACTIONS } from '../../factions.js';
import { rescueFee } from '../../voyage.js';
import {icon} from '../../art.js';
import {FINAL_STORY} from '../../main-menu.js';
import {officerCall} from './officer.js';
import {esc,fmt,button} from '../view-helpers.js';

function fleetResults(result){
 const parts=Object.entries(result.hullParts||{}).map(([key,n])=>HULL_TYPES[key].name+' ×'+n);
 const escorts=(result.escorts||[]).map(e=>esc(e.name)+'号 '+(e.lost?'战损撤编，已拖回 · 1 耐久':e.hull+' / '+e.maxHull));
 return (parts.length?'<p class="fleet-salvage">回收零件 · '+parts.join('　')+'</p>':'')+
   (escorts.length?'<p>僚舰 · '+escorts.join('　')+'</p>':'');
}

function huntWarning(failure,preview=false) {
 if(!failure)return '';
 const {title,factionId,reputationDelta,delta}=failure;
 const loss=value=>value<0?'−'+Math.abs(value):'不变';
 const consequence=preview?`呼叫救援视为战败，委托「${esc(title)}」将失败，副本将关闭。`
   :`委托「${esc(title)}」已失败，副本已关闭。`;
 return `<p><strong class="coral">${consequence}</strong><br>个人声望 ${loss(reputationDelta)} · ${FACTIONS[factionId].name}声望 ${loss(delta)}</p>`;
}

export function renderBattleOutcome({state,result,settlement:r,before}){
 return `<div class="result-symbol ${result.victory?'':'defeat'}">${icon(result.victory?'check':'shield',40)}</div><div class="eyebrow">${state.encounter?'CONTACT REMAINS':result.victory?'SECTOR SECURED':'RESCUE COMPLETE'}</div><h2>${r.campaignCompleted?FINAL_STORY.outroTitle:state.encounter?'仍有敌舰拦截':result.victory?'航道已清理':'已获救返回空间站'}</h2>${r.campaignCompleted?`${officerCall(state.ship.hullType,"victory")}<div class="campaign-end-copy">${FINAL_STORY.outro}<strong class="campaign-end-badge">最终目标已完成 · 可继续自由探索</strong></div>`:''}<p>${esc(r.message||'本次航行已记录。')}</p>
   ${huntWarning(r.huntFailure)}
   <div class="encounter-facts"><div><span>击毁敌机</span><strong>${result.kills}</strong></div><div><span>击毁首领</span><strong>${result.bosses}</strong></div><div><span>获得物品</span><strong>${r.loot?.length||0}</strong></div></div><div class="loot-summary"><span>${icon('credits',18)} ${state.credits-before.credits>=0?'+':''}${state.credits-before.credits} 信用点</span><span>${icon('operations',18)} +${Math.max(0,state.scrap-before.scrap)} 运行日志</span></div>${fleetResults(r)}${button('close-modal',state.encounter?'准备下一场战斗':state.pendingLoot?.length?'整理战利品':r.campaignCompleted?'继续探索':isDocked(state)?'返回星港':'返回航行地图',isDocked(state)?'home':'map','primary wide')}${result.report?button('battle-report','查看战斗统计','','subtle wide result-report-button','data-report-source="result"'):''}`;
}

export function renderRescueRequest(state){
 return `<div class="eyebrow">EMERGENCY RECOVERY</div><h2>放弃战斗并呼叫救援？</h2>
   <p>所有模块保留，返回空间站，船体恢复至 55%。本次救援耗时 1 周，将收取 ${rescueFee(state)} 信用点。</p>
   ${huntWarning(previewHuntFailure(state),true)}
   <div class="modal-actions">${button('confirm-rescue','确认救援','','danger')}${button('close-modal','继续等待','','subtle')}</div>`;
}

/** Stateless boss status markup, shared by HUD refreshes. */
const actionNames={
  approach:'主炮准备',charging:'主炮蓄力',locked:'射线锁定',firing:'主炮照射',cooling:'散热破绽 · 伤害提高',
  emerge:'接近中',pounceLock:'扑击锁定',pounce:'高速扑击',drift:'晶簇移动',spikes:'晶刺蓄力',splitLock:'折射锁定',splitBeam:'折射照射',
  warning:'突进预警',rush:'高速突进',stagger:'核心暴露',return:'脱离航线',
};

export function renderBossIntel({boss}){
  if(!boss)return '';
  const phase=boss.dashPhase||boss.attackPhase;
  const live=boss.parts?.filter(p=>!p.dead).length;
  const status=boss.survivalPhase
    ? boss.survivalPhase+' · '+boss.remainingSeconds+' 秒'
    : phase==='cooling' && ['leviathan','geode'].includes(boss.modelId) ? '核心暴露 · 伤害提高' : actionNames[phase]||(boss.parts?.length?(live?'部件 '+live+' / '+boss.parts.length:'核心暴露'):'');
  const meter=(label,hp,total,kind,color)=>`<small class="boss-${kind}-value">${label} ${fmt(hp)} / ${fmt(total)}</small><div class="progress-track ${color}"><i style="width:${hp/total*100}%"></i></div>`;
  return `<div class="boss-card" data-attack-phase="${esc(phase||'')}"><span>首领信号</span><strong>${esc(boss.name)}</strong>${status?`<small class="boss-phase">${esc(status)}</small>`:''}${boss.maxShield?meter('护盾',boss.shield,boss.maxShield,'shield','blue'):''}${meter(boss.modelId==='leviathan'?'生命':boss.modelId==='geode'?'晶核':'船体',boss.hull,boss.maxHull,'hull','red')}</div>`;
}
