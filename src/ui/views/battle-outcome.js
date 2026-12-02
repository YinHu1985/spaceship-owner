import {icon} from '../../art.js';
import {FINAL_STORY} from '../../main-menu.js';
import {esc,fmt,button} from '../view-helpers.js';

export function renderBattleOutcome({state,result,settlement:r,before}){
 return `<div class="result-symbol ${result.victory?'':'defeat'}">${icon(result.victory?'check':'shield',40)}</div><div class="eyebrow">${result.victory?'SECTOR SECURED':'RESCUE COMPLETE'}</div><h2>${r.campaignCompleted?FINAL_STORY.outroTitle:result.victory?'航道已清理':'已获救返回空间站'}</h2>${r.campaignCompleted?`<div class="campaign-end-copy">${FINAL_STORY.outro}<strong class="campaign-end-badge">最终目标已完成 · 可继续自由探索</strong></div>`:''}<p>${esc(r.message||'本次航行已记录。')}</p><div class="encounter-facts"><div><span>击毁敌机</span><strong>${result.kills}</strong></div><div><span>击毁首领</span><strong>${result.bosses}</strong></div><div><span>获得物品</span><strong>${r.loot?.length||0}</strong></div></div><div class="loot-summary"><span>${icon('credits',18)} ${state.credits-before.credits>=0?'+':''}${state.credits-before.credits} 信用点</span><span>${icon('scrap',18)} +${Math.max(0,state.scrap-before.scrap)} 合金</span>${r.income?.fuel?`<span>${icon('fuel',18)} +${r.income.fuel} 燃料</span>`:''}</div>${button('close-modal',state.pendingLoot?.length?'整理战利品':r.campaignCompleted?'继续探索':'整备舰船','ship','primary wide')}${result.report?button('battle-report','查看战斗统计','','subtle wide result-report-button','data-report-source="result"'):''}`;
}

export function renderRescueRequest(state){
 return `<div class="eyebrow">EMERGENCY RECOVERY</div><h2>放弃战斗并呼叫救援？</h2><p>所有模块保留，返回空间站，船体恢复至 55%。本次救援将收取 ${Math.min(state.credits,Math.floor(state.credits*.12)+40)} 信用点。</p><div class="modal-actions">${button('confirm-rescue','确认救援','','danger')}${button('close-modal','继续等待','','subtle')}</div>`;
}

/** Stateless boss status markup, shared by HUD refreshes. */
export function renderBossIntel(data){
 return data.boss?`<div class="boss-card" data-attack-phase="${esc(data.boss.attackPhase || '')}"><span>首领信号</span><strong>${esc(data.boss.name)}</strong>${data.boss.attackPhase?`<small class="boss-phase">${esc(({approach:'主炮准备',charging:'主炮蓄力',locked:'射线锁定',firing:'主炮照射',cooling:'散热破绽 · 伤害提高'})[data.boss.attackPhase]||data.boss.attackPhase)}</small>`:''}${data.boss.maxShield?`<small class="boss-shield-value">护盾 ${fmt(data.boss.shield)} / ${fmt(data.boss.maxShield)}</small><div class="progress-track blue"><i style="width:${data.boss.shield/data.boss.maxShield*100}%"></i></div>`:''}<small class="boss-hull-value">船体 ${fmt(data.boss.hull)} / ${fmt(data.boss.maxHull)}</small><div class="progress-track red"><i style="width:${data.boss.hull/data.boss.maxHull*100}%"></i></div></div>`:'';
}
