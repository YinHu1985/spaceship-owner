import { getArenaOpponents, createArenaRival } from './arena-roster.js';
import { canVisit } from './location-access.js';
import { computeStats } from './ship-stats.js';
import { bad, good, hasPendingLoot, log } from './state-events.js';

/** The ticket is paid up front. Only the wallet and final receipt reach the
 * campaign. The simulation and its temporary ship never enter a save file. */
export function beginArenaMatch(state, id, {testMode=false}={}) {
  if (!canVisit(state,'arena') || hasPendingLoot(state)) return bad('当前无法参加竞技场对战。');
  const opponent=getArenaOpponents(testMode).find(entry=>entry.id===id);
  if (!opponent) return bad('请选择一位对手。');
  if (state.credits<opponent.fee) return bad('信用点不足，无法支付门票。');
  const rival=createArenaRival(id);
  const player={
    ship:structuredClone(state.ship), items:structuredClone(state.items),
    weaponBindings:{...state.weaponBindings}, encounter:{phase:'combat'},
  };
  player.hull=computeStats(player).maxHull;
  const arena={ship:rival.ship, stats:computeStats(rival), level:opponent.level};
  state.credits-=opponent.fee;
  let settled=false;
  function settle(outcome) {
    if (settled || !['victory','defeat','draw','forfeit','cancelled'].includes(outcome)) return bad('无法重复结算比赛。');
    settled=true;
    const refund=outcome==='draw'||outcome==='cancelled';
    const paid=refund?opponent.fee:outcome==='victory'?opponent.prize:0;
    state.credits+=paid;
    const net=paid-opponent.fee;
    const title={victory:'对战获胜',defeat:'对战失利',draw:'平局',forfeit:'已认输',cancelled:'比赛取消'}[outcome];
    const payment=opponent.testOnly?'测试对战':refund?'门票已退还':(net>0?'+':'')+net+' 信用点';
    const message=`竞技场 · ${opponent.name}号 · ${title} · ${payment}`;
    if (outcome!=='cancelled') log(state,message);
    return good(message,{title,paid,net,outcome});
  }
  return good('模拟对战开始。',{match:{opponent,arena,player,settle}});
}
