/** Stateless dialog content. Modal focus, workflow and game mutations belong to controllers. */
import { CATALOG } from '../../catalog.js';
import { getCargoItems, getCargoSize, cargoShape as getShape } from '../../cargo.js';
import { resolveItem } from '../../equipment.js';
import { countUnits } from '../../material-stacks.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { computeStats } from '../../ship-stats.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { renderShipCost } from './fleet.js';
import { renderExpansion } from './bay-expansion.js';
import { renderTrainingQuote } from './ability-training.js';
import { icon, moduleArt } from '../../art.js';
import { itemDisplayName as itemName, refitHistory, itemHelpLink, equipmentEffect } from '../../item-presentation.js';
import { gearPreview, renderAffixSummary, renderEquipmentStats } from './equipment-stats.js';
import { renderAffixLimits } from './catalog.js';
import { renderCargoGrid, renderLootChoices } from '../../cargo-ui.js';
import { renderSpecialStorage } from './special-storage.js';
import { renderAudioSettings } from '../../audio-ui.js';
import { campaignStartSummary, campaignSummary, FINAL_STORY } from '../../main-menu.js';
import { SHIP_COLORS } from '../../ship-identity.js';
import { getLocationInfo } from '../../campaign.js';
import { esc, fmt, pct, precise, button, contextHelp, rarityStyle, rarityBadge } from '../view-helpers.js';
import { renderFlightOptions } from './battle.js';
import { renderEncounterIntel } from './encounter-intel.js';
import { officerScene, officerCall } from './officer.js';

export function renderCampaignNotice(notice,state) {
 const flags=state?.campaign?.storyFlags;
 return officerScene({
   hullType:state?.ship?.hullType,scene:'network',source:'航路警报',title:notice.title,
   cue:flags?.aiCoreAdvance?'core':flags?.aiInnerAdvance?'advance':'warning',
   copy:`<p>${esc(notice.message)}</p>`,actions:button('close-modal','收到','check','primary'),
 });
}


export function renderIncome({state,receipt}) {
 const items=receipt.items.map(item=>{
   const preview=CATALOG[item.type].cargoOnly?'':gearPreview(item);
   return `<div style="${rarityStyle(item)}" ${preview}>${moduleArt(item.type)}<span>${esc(itemName(item))} ${renderAffixSummary(item)}</span>${rarityBadge(item)}</div>`;
 }).join('');
 return `<div class="eyebrow">RECEIPT / CARGO</div><h2>${esc(receipt.title||'收入结算')}</h2><p>${esc(receipt.message||'物资已到账。')}</p><div class="income-list">${[['credits','信用点'],['scrap','运行日志']].filter(([key])=>receipt.gains[key]>0).map(([key,label])=>`<div><span>${label}</span><strong>+${fmt(receipt.gains[key])}</strong></div>`).join('')}</div>${items?`<div class="income-items">${items}</div>`:''}<div class="modal-actions">${button('close-modal',state.pendingLoot?.length?'整理收入物品':'确认收取','check','primary')}</div>`;
}

function lootSelection(item,pending,rotation) {
  const id=`data-module-id="${esc(item.id)}"`;
  const d=resolveItem(item);
  const rotate=d.shape.length>1?button('rotate','旋转','rotate','subtle'):'';
  const special=d.storageGroup&&!item.shipment;
  const stash=special?button(pending?'loot-collect':'storage-deposit','存入专用','','primary',id+' data-destination="special"'):'';
  const transfer=pending?button('loot-collect',special?'普通货仓':'装入货仓',special?'':'cargo',special?'subtle':'primary',id+' data-destination="cargo"')
    :item.shipment?'':button('loot-buffer','移回暂存','trade','subtle',id);
  const angle=pending&&rotate?` · ${rotation*90}°`:'';
  return `<div class="loot-selection"><span>${esc(itemName(item))}${angle}</span>
    <div class="loot-actions">${rotate}${stash}${transfer}</div></div>`;
}

export function renderLoot({state,ui,selected}) {
  const loot=state.pendingLoot||[],pending=selected&&loot.some(i=>i.id===selected.id);
  const items=getCargoItems(state),size=getCargoSize(state);
  const used=items.reduce((n,i)=>n+getShape(i.type).length,0);
  const choices=loot.map(i=>i.id===ui.lootSelected?{...i,rotation:ui.rotation}:i);
  return `<div class="eyebrow">CARGO / RECOVERY</div><h2>整理收入物品</h2>
    <div class="loot-layout">
      <section class="loot-cargo-pane">
        <div class="cargo-toolbar"><h3>我的货仓</h3><span class="cargo-capacity">${used} / ${size.width*size.height} 格</span>${button('cargo-arrange','整理','','subtle')}</div>
        ${renderCargoGrid({id:'loot-cargo-grid',items,...size,selectedId:ui.selected})}
        ${renderSpecialStorage(state,ui,'loot')}
        ${selected&&!pending?lootSelection(selected,false,ui.rotation):''}
      </section>
      <section class="loot-pending-pane" data-loot-buffer>
        <div class="cargo-toolbar"><h3>暂存区 · ${countUnits(loot)} 件</h3>${contextHelp('cargo','入仓说明')}</div>
        ${renderLootChoices(choices,ui.lootSelected)}
        ${pending?lootSelection(selected,true,ui.rotation):''}
      </section>
    </div>
    <div class="loot-footer">
      ${button('loot-collect-all','全部自动放入','cargo','primary',loot.length?'':'disabled')}
      ${button('loot-finish','完成整理','check',loot.length?'subtle':'primary')}
    </div>`;
}

function qualitySummary(item) {
  return `<span style="${rarityStyle(item)}">${rarityBadge(item)} ${renderAffixSummary(item)}</span>`;
}

export function renderLootDiscard(state) {
  return `<div class="eyebrow">CARGO / JETTISON</div><h2>丢弃暂存区的 ${countUnits(state.pendingLoot)} 件物品？</h2>
    <p>包括从货仓移回的物品。丢弃后无法找回。</p>
    <ul class="loot-discard-list">${state.pendingLoot.map(item=>`<li ${CATALOG[item.type].cargoOnly?'':gearPreview(item)}>${esc(itemName(item))} ${qualitySummary(item)}</li>`).join('')}</ul>
    <div class="modal-actions">${button('loot-open','继续整理','','subtle')}${button('loot-discard-rest','丢弃并完成','','danger')}</div>`;
}

export function renderDismantle({info,id,item}) {
 const cells=info.item.shape.length,limited=cells<info.dismantle.yields.length;
 const limit=limited?`这件装备最多回收 ${cells} 种材料，按下列顺序优先保留。`:'';
 const yields=info.dismantle.yields.map(y=>`<li>${esc(CATALOG[y.type].name)} <b>${y.min===y.max?y.min:`${y.min}–${y.max}`} 件</b> · ${pct(y.chance)}% ${limited?'判定概率':'回收率'}</li>`).join('');
 return `<div class="eyebrow">WORKSHOP / RECOVERY</div><h2>拆解${esc(itemName(item))}？</h2>${qualitySummary(info.item)}<p>装备将被消耗，回收材料自动放入专用收纳，合并同类材料。${limit}</p><ul class="refit-salvage-preview">${yields}</ul><div class="modal-actions">${button('refit-dismantle-confirm','确认拆解','scrap','danger',`data-module-id="${esc(id)}"`)}${button('close-modal','取消','','subtle')}</div>`;
}

export function renderEncounter({state,ui,testAutopilot=false}) {
 const en=state.encounter,st=computeStats(state),story=en.investigationChallenge;
 const title=en.finalBoss?FINAL_STORY.introTitle:en.occupation?'AI 占领军封锁此地':
   story?`${story.title} · 主动迎战`:en.investigation?'异常信标 · 遭遇伏击':'前方发现敌对舰群';
 const intro=en.finalBoss?FINAL_STORY.intro:story?.outcome;
 return `<div class="eyebrow coral">HOSTILE SIGNAL DETECTED</div><h2>${esc(title)}</h2>${intro?`<div class="encounter-story">${en.finalBoss?officerCall(state.ship.hullType,"final"):""}<p>${esc(intro)}</p></div>`:''}${renderEncounterIntel(en)}<div class="encounter-facts"><div><span>${en.occupation?'占领军等级 / 威胁':'区域难度 / 当地威胁'}</span><strong>${en.difficulty||getLocationInfo(state).difficulty} / ${en.danger||1}</strong></div><div><span>敌舰强度</span><strong>×${precise(en.enemyScale||getLocationInfo(state).enemyScale)}</strong></div><div><span>基础逃离概率</span><strong>${pct(st.escapeChance)}%</strong></div></div>${renderFlightOptions({ui,stats:st,testAutopilot})}${st.weaponCount===0||(!st.energy&&!st.weapons.some(w=>w.mode!=='off'&&w.energyCost===0))?'<p class="loadout-warning">缺少可用武装或储能。</p>':''}<div class="modal-actions encounter-actions">${button('fight',ui.autoPreferred?'自动迎战':'手动迎战',ui.autoPreferred?'cpu':'target','primary')}${en.phase==='preparation'?button('encounter-loadout','调整配装','cargo','subtle')+button('fleet-tactics','阵型战术','','subtle'):''}${button('escape',en.escapeAttempted?'航道已锁定':'尝试逃离','engine','subtle',en.escapeAttempted?'disabled':'')}</div>`;
}

export function renderItemHelp(item,state) {
 const d=resolveItem(item),helpLink=itemHelpLink(d);
 const details=d.cargoOnly?`<section><h3>存放方式</h3><p>${esc(equipmentEffect(d))}</p></section>`:
   renderEquipmentStats(d,{state})+renderAffixLimits(d);
 return `<div class="eyebrow">MODULE / INFO</div><h2>${esc(itemName(item))}</h2><div class="context-help-content">
   <div class="help-sections" style="${rarityStyle(d)}">
     ${details}
     <section><h3>基础特性</h3><p>${esc(d.description)}</p></section>
     <section><h3>${d.cargoOnly?'用途':'邻接协同'}</h3><p>${esc(d.synergy)}</p></section>
     <section><h3>实例</h3>${rarityBadge(d)}<p>序列号 ${esc(item.id)}${esc(refitHistory(d))}</p></section>
   </div></div><div class="help-topic-nav">${contextHelp(helpLink.topic,helpLink.label)}</div>`;
}

export function renderUpgrade({state,key,index}) {
 if(key==='grid'||key==='cargo')return renderExpansion(state,key,index);
 if(key==='ability')return renderTrainingQuote(state);
 const info=getUpgradeInfo(state,key),labels={hull:'结构加固',scanner:'导航阵列'};
 if(!info)return '';
 const unavailable=info.maxed||state.credits<info.credits||info.ownedParts<info.parts;
 return `<div class="eyebrow">${esc(state.ship.name)}号 · ${HULL_TYPES[state.ship.hullType].name}</div>
   <h2>${labels[key]} · ${info.maxed?'已达上限':'等级 '+(info.level+1)}</h2><p>${esc(info.description)}</p>
   ${info.maxed?'':renderShipCost(state,state.ship.hullType,info)}
   <div class="modal-actions">${button('buy-upgrade','确认升级','plus','primary',`data-key="${key}" data-ship-id="${esc(state.ship.id)}" ${unavailable?'disabled':''}`)}${button('close-modal','取消','','subtle')}</div>`;
}

function settingToggle(action,label,enabled=false) {
 return `<button class="flight-setting-toggle" data-action="${action}" aria-label="${label}" aria-pressed="${enabled}">
   <span>${label}</span><span class="flight-setting-state">${enabled?'已开启':'已关闭'}</span><span class="flight-setting-track" aria-hidden="true"></span>
 </button>`;
}

export function renderSettings({ui,audioSettings,testAutopilot,battleActive,hasSave}) {
 return `<div class="eyebrow">SHIP COMPUTER</div><h2>系统设置</h2>${renderAudioSettings(audioSettings)}
   <div class="settings-section">${settingToggle('toggle-tutorials','副官教程',ui.tutorials!==false)}
     <small class="test-mode-note">每段教程在同一航程中只讲一次。关闭后仍会收到剧情和入侵警报。</small>
   </div>
   <div class="settings-section"><div class="flight-settings-heading"><h3>自动驾驶</h3>${contextHelp('battle','自动驾驶说明')}</div>
     ${settingToggle('test-autopilot','强力自动驾驶（测试）',testAutopilot)}</div>
   <div class="settings-section"><h3>战斗画质</h3><div class="quality-options">${[['high','标准'],['low','性能优先']].map(([q,l])=>button('quality',l,'',ui.quality===q?'primary':'subtle',`data-quality="${q}" aria-pressed="${ui.quality===q}"`)).join('')}</div></div>
   ${battleActive?'':`<div class="settings-section"><h3>本地存档</h3><div class="settings-buttons">${hasSave?button('export','导出存档','download','subtle'):''}${button('import','导入存档','upload','subtle')}</div><input id="save-import" type="file" accept="application/json,.json" hidden></div>
   <div class="settings-section">${settingToggle('test-mode','测试模式',ui.testMode)}
     <small class="test-mode-note">可在图鉴领取物品、在顶栏增加信用点、在竞技场挑战后期舰船。物品和信用点存入当前航程，关闭后仍保留。</small></div>
   <div class="settings-section danger-zone"><div><h3>开启新航程</h3></div>${button('new-game','配置新游戏','plus','subtle')}${ui.screen==='game'?button('main-menu','返回主菜单','home','subtle'):''}</div>`}
   <div class="modal-actions">${button('close-modal','完成','check','primary')}</div>`;
}

export function renderNewGameConfirm({ui,config}) {
 return `<div class="eyebrow">NEW VOYAGE</div><h2>开始新的航程？</h2><p>${esc(campaignSummary(config))}</p>
   <p>${esc(campaignStartSummary(config))}</p>
   <p>${esc(ui.newShip.name)}号 · ${HULL_TYPES[normalizeHullType(ui.newShip.hullType)].name} · ${SHIP_COLORS[ui.newShip.color].name}涂装</p><p>这会替换当前本地存档。如需保留旧航程，可先导出。</p><div class="modal-actions">${button('confirm-new-game','替换存档并开始','','primary')}${button('export','导出旧存档','download','subtle')}${button('close-modal','取消','','subtle')}</div>`;
}
