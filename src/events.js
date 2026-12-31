/** Shared event selection and effects. Only domain trigger adapters create sources.
 * Previews are disposable. A choice is always priced again against live state. */
import { CATALOG } from './catalog.js';
import { EVENT_CATALOG } from './event-catalog.js';
import { canAllocateItems, createOwnedItem } from './item-instances.js';
import { isLootType, rollLoot, rollLootAffixes } from './loot-rules.js';
import { rng } from './random.js';
import { computeStats } from './ship-stats.js';
import { FACTIONS, changeFactionStanding, getFactionStanding } from './factions.js';
import { acceptContract, CONTRACT_TERMS } from './contracts.js';
import { bad, good, log, queueLoot, operationLogGain } from './state-events.js';

function selectEvent(source, catalog) {
  const { trigger, node, facility, npc, key } = source;
  const pool = catalog.filter(def => def.trigger === trigger &&
    (!def.ruleset || def.ruleset===source.ruleset) &&
    (!def.controller || def.controller===source.controller) &&
    (!def.issuer || (Object.hasOwn(FACTIONS,def.issuer) &&
      source.standing?.[def.issuer]>=(def.minStanding??-100) && source.standing[def.issuer]<=(def.maxStanding??100))) &&
    (def.chance===undefined || rng(key+':opportunity:'+def.id)()<def.chance) &&
    (!def.nodeType || def.nodeType === node.type) &&
    (!def.stationType || def.stationType === node.stationType) &&
    (!def.facility || def.facility === facility) &&
    (!def.npcKind || def.npcKind === npc?.kind) &&
    (!def.profileId || def.profileId === npc?.profileId) &&
    (!def.npcId || def.npcId === npc?.id));
  return pool[Math.floor(rng(key + ':event')() * pool.length)];
}

function quote(state, option, source) {
  const { cost = {}, items = [], credits = 0, scrap = 0 } = option;
  const choice = { ...option };
  if(option.standing) {
    choice.standing={};
    for(const [id,amount] of Object.entries(option.standing)){
      const current=getFactionStanding(state,id);
      if(current===null||FACTIONS[id].permanentEnemy||!Number.isSafeInteger(amount))choice.disabledReason='无法变更声望';
      else choice.standing[id]=Math.max(-100,Math.min(100,current+amount))-current;
    }
  }
  if(option.contractId){
    const mission=source.mission;
    if(!mission||option.contractId!==mission.id)choice.disabledReason='该委托已失效';
    else {
      const {bonus,penalty}=CONTRACT_TERMS[mission.kind];
      choice.contractTerms=`委托难度 ${mission.difficulty} · 第 ${mission.deadline} 周结束前勘测并交付 · ${mission.credits} 信用点 · 个人声望 +${mission.reputationBonus}，失败 −${mission.reputationPenalty} · ${FACTIONS[mission.factionId].name}声望 +${bonus}，失败 −${penalty}`;
    }
  }
  if (scrap) choice.scrap = operationLogGain(state, scrap);
  if (option.repair) choice.repair = Math.max(0, Math.min(option.repair, computeStats(state).maxHull - state.hull));
  if (option.battle && !source.startBattle) choice.disabledReason = '此处无法迎战';
  else if (option.repair && !choice.repair) choice.disabledReason = '舰体耐久已满';
  else if (state.credits < (cost.credits || 0)) choice.disabledReason = '信用点不足';
  else if (state.credits + credits - (cost.credits || 0) > 1e12)
    choice.disabledReason = '资源已达存储上限';
  else if (items.length && (!canAllocateItems(state,items.length) || !items.every(isLootType)))
    choice.disabledReason = '无法创建物品实例';
  if (items.length) {
    // A preview and its settlement are rebuilt separately from the same seed.
    choice.itemRolls = items.map((type, index) => {
      const random = rng(`${source.key}:${option.id || 'automatic'}:${index}:${type}:affixes`);
      return {type, affixes:rollLootAffixes(type, random, {source:'salvage', difficulty:source.difficulty})};
    });
  }
  return choice;
}

function describeResources({credits, scrap, items = []}) {
  return [credits && `${credits} 信用点`, scrap && `${scrap} 运行日志`, ...items.map(type => CATALOG[type].name)]
    .filter(Boolean).join('、');
}

function settle(state, source, title, option) {
  if (option.disabledReason) return bad(option.disabledReason);
  if (option.contractId) return acceptContract(state,option.contractId);
  const { cost = {}, itemRolls = [], credits = 0, scrap = 0, repair = 0, outcome = '' } = option;
  const location = `${source.node.name} · ${option.label || title}`;
  if (option.battle) {
    const encounter = source.startBattle({title, outcome});
    const message = `${location}。${outcome}`;
    log(state, message);
    return good(message, {encounter});
  }

  const loot = itemRolls.map(item => queueLoot(state, createOwnedItem(state, item.type, null, null, 0, item)));
  state.credits += credits - (cost.credits || 0);
  state.scrap += scrap;
  state.hull += repair;
  const paid = describeResources({credits:cost.credits}), gained = describeResources(option);
  const changes = [paid && `消耗 ${paid}`, repair && `修复舰体 ${Number(repair.toFixed(2))} 点`].filter(Boolean);
  for(const [id,amount] of Object.entries(option.standing??{})) {
    const {delta}=changeFactionStanding(state,id,amount);
    changes.push(`${FACTIONS[id].name}声望 ${delta>0?'+':''}${delta}`);
  }
  const summary = changes.length ? changes.join('，') + '。' : '';
  const message = `${location}。${outcome}${summary}${gained ? '获得 ' + gained + '。' : ''}`;
  log(state,message);
  // The receipt already lists every credited resource and physical item.
  const receiptMessage = outcome ? outcome + summary : message;
  return good(message, {eventTitle:title, receipt:true, receiptMessage, income:{credits,scrap}, loot, repair});
}

/** A null event means this optional trigger has no matching content.
 * Immediate outcomes use the same allocation checks and settlement as choices. */
export function runEvent(state, source, selection = null, catalog = EVENT_CATALOG) {
  const expired = () => bad('该事件选项已失效。');
  if (source.automatic) {
    if (selection !== null) return expired();
    return settle(state, source, source.automatic.title, quote(state,source.automatic,source));
  }
  const def = selectEvent(source,catalog);
  if (!def) return selection === null ? {ok:true, event:null} : expired();
  const key = `${source.key}:${def.id}`;
  const random = rng(key + ':loot');
  const loot = () => rollLoot(random, {source:'salvage', difficulty:source.difficulty, profile:source.node.lootProfile, equipmentOnly:true});
  const {node, npc, facility, difficulty, credits, scrap} = source;
  const choices = def.choices({node, npc, facility, difficulty, credits, scrap, loot,mission:source.mission})
    .map(option => quote(state,option,source));
  if (selection === null) {
    return {ok:true, event:{id:def.id, key, trigger:source.trigger, title:def.title, description:def.description, choices}};
  }
  // The original investigation command also accepts a local option ID.
  const localId = source.trigger === 'investigation' && typeof selection === 'string';
  if (!localId && selection.key !== key) return expired();
  const option = choices.find(choice => choice.id === (localId ? selection : selection.choiceId));
  return option ? settle(state, source, def.title, option) : expired();
}
