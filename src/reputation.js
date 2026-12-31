/** A captain's record is independent of allegiance, equipment and the calendar. */
export const REPUTATION_RULES = Object.freeze({
  initial:10, cap:100, perLevel:10, maxLevel:10,
  success:3, failure:5, bounty:7, rewardStep:.20,
});

export function getReputation(state) {
  const rules=REPUTATION_RULES;
  const points=state.campaign.reputation ?? rules.initial;
  return {points,level:Math.min(rules.maxLevel,1+Math.floor(points/rules.perLevel))};
}

export function validReputation(points) {
  return Number.isInteger(points) && points>=0 && points<=REPUTATION_RULES.cap;
}

export function changeReputation(state,delta) {
  const {points}=getReputation(state);
  state.campaign.reputation=Math.max(0,Math.min(REPUTATION_RULES.cap,points+delta));
  return state.campaign.reputation-points;
}

// Rotate the two adjacent tiers across the five local job types. A board
// never rerolls just because the player reopened the screen or loaded a save.
const slots=['freight','escort','purchase','mission','hunt'];
export function assignmentLevel(rank,kind,rotation) {
  const slot=slots.indexOf(kind);
  if(slot<0)return rank;
  const position=(slot+rotation)%slots.length;
  const offset=position===0?-1:position===2?1:0;
  return Math.min(REPUTATION_RULES.maxLevel,Math.max(1,rank+offset));
}

export function reputationTerms(kind,level,rank) {
  const rules=REPUTATION_RULES;
  if(kind==='bounty')return {reputationBonus:rules.bounty,reputationPenalty:0};
  return {reputationBonus:rules.success+Math.sign(level-rank),reputationPenalty:rules.failure};
}

export function assignmentPay(amount,level) {
  return 5*Math.round(amount*(1+(level-1)*REPUTATION_RULES.rewardStep)/5);
}
