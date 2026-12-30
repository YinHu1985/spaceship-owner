import { BASE_DRIVE } from './ship-stats.js';
import { energyDue } from './combat-volley.js';
import { ARENA_DAMAGE_SCALE } from './arena-combat.js';

export const POWER_PRIORITIES = Object.freeze({
  balanced:'均衡', weapons:'火力', defense:'防御', drive:'机动',
});
export const flightSpeedFor = speed => speed>30 ? speed : 160 + Math.max(0,speed||0)*24;

// The same installed bonus shortens arena downtime or adds field recovery.
export function shieldRecovery(stats,dueling=false){
  const base=2+(stats.shield||0)*.025+(stats.shieldRegen||0);
  const quick=stats.shieldDelayCut||0;
  return dueling
    ? {delay:Math.max(.5,3.6-quick),rate:base*ARENA_DAMAGE_SCALE}
    : {delay:0,rate:base+quick};
}

// Each pilot owns its own battery. Reserves limit access without moving any
// charge, so switching priorities, pausing or changing gear never refunds power.
export function createCombatPower(player,telemetry,dueling=false){
  let priority='balanced',stats,recovery,shotReserve=0,defenseReserve=0;
  function equip(next){
    stats=next;
    recovery=shieldRecovery(stats,dueling);
    defenseReserve=(stats.pointDefenses||[]).reduce((sum,gun)=>sum+gun.interceptEnergyCost,0);
    shotReserve=0;
    for(const w of stats.weapons||[]){
      if(w.mode!=='off'&&w.energyCost<=stats.energy)shotReserve=Math.max(shotReserve,w.energyCost);
    }
  }
  function reserve(){
    if(priority==='weapons')return shotReserve;
    if(priority==='drive')return stats.driveEnergyPerSecond||0;
    if(priority==='defense'){
      const recharge=player.shield<stats.shield?Math.min(stats.shield-player.shield,recovery.rate):0;
      return (stats.shieldEnergyPerSecond||0)+recharge*(stats.shieldEnergyPerPoint||0)+defenseReserve;
    }
    return 0;
  }
  function available(kind,energy=player.energy){
    return priority==='balanced'||priority===kind?energy:Math.max(0,energy-reserve());
  }
  function pay(kind,cost,field){
    if(!cost)return true;
    if(cost>available(kind)+1e-9)return false;
    player.energy=Math.max(0,player.energy-cost);
    telemetry.recordSystemEnergy(field,cost);
    return true;
  }
  function shields(dt,elapsed){
    if(!stats.shield)return;
    // A brownout never removes an existing shield or passive resistance.
    if(!pay('defense',(stats.shieldEnergyPerSecond||0)*dt,'shieldUpkeepEnergyUsed'))return;
    if(player.shield>=stats.shield||(dueling&&elapsed-player.hitAt<=recovery.delay))return;
    const unit=stats.shieldEnergyPerPoint||0;
    const amount=Math.min(stats.shield-player.shield,recovery.rate*dt,unit?available('defense')/unit:Infinity);
    if(amount>0&&pay('defense',amount*unit,'shieldRechargeEnergyUsed'))player.shield+=amount;
  }
  return {
    equip,shields,
    setPriority(value){
      if(typeof value!=='string'||!Object.hasOwn(POWER_PRIORITIES,value))return false;
      priority=value;
      return true;
    },
    priority:()=>priority,
    weaponEnergy:energy=>available('weapons',energy),
    canFire:w=>energyDue(w)<=available('weapons')+1e-9,
    drive:seconds=>pay('drive',(stats.driveEnergyPerSecond||0)*seconds,'driveEnergyUsed'),
    intercept:gun=>pay('defense',gun.interceptEnergyCost,'interceptEnergyUsed'),
    baseSpeed:flightSpeedFor(BASE_DRIVE),
  };
}
