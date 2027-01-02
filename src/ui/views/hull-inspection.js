import { icon } from '../../art.js';
import { normalizeShipIdentity, SHIP_COLORS } from '../../ship-identity.js';
import { HULL_TYPES } from '../../hull-types.js';
import { ENEMY_MODELS, ENEMY_RANKS, WILD_MODELS, getEnemyModel } from '../../enemy-types.js';
import { esc } from '../view-helpers.js';

function inspectButton(label,attributes) {
  return `<button type="button" class="inspect-hull" aria-label="查看${esc(label)}立体模型" aria-haspopup="dialog"
    data-action="inspect-hull" ${attributes}><span>${icon('rotate',15)}3D</span></button>`;
}
export function inspectShip(ship){
  const {hullType,color}=normalizeShipIdentity(ship);
  return inspectButton(HULL_TYPES[hullType].name,`data-inspect-type="${hullType}" data-paint="${color}"`);
}
export function inspectEnemy(model,rank){
  return inspectButton(model.name,`data-inspect-enemy="${model.id}" data-rank="${rank}"`);
}
export function inspectionDetails({inspectType,paint,inspectEnemy,rank}) {
  if(Object.hasOwn(ENEMY_MODELS,inspectEnemy)||Object.hasOwn(WILD_MODELS,inspectEnemy)){
    const color=ENEMY_RANKS[Number(rank)]??ENEMY_RANKS[0];
    return {id:inspectEnemy,hostile:true,color:color.index,name:getEnemyModel(inspectEnemy).name,finish:color.name};
  }
  const {hullType,color}=normalizeShipIdentity({hullType:inspectType,color:paint});
  return {id:hullType,hostile:false,color,name:HULL_TYPES[hullType].name,finish:SHIP_COLORS[color].name};
}
export function inspectionMarkup({id,name,finish}){
  const natural=Object.hasOwn(WILD_MODELS,id);
  return `<div class="model-framing">
    <header><h2 id="inspect-title">${esc(name)}</h2><span>${esc(finish)}涂装</span></header>
    <button type="button" class="inspect-close" aria-label="关闭">${icon('close',22)}</button>
    <canvas tabindex="0" aria-label="${esc(name)}，拖动或使用方向键旋转模型" autofocus></canvas>
    <footer>
      <button data-pose="overhead">俯视</button><button data-pose="profile">${natural?'侧面':'侧舷'}</button>
      <button data-pose="aft">${natural?'正面':'舰尾'}</button><button data-pose="below">${natural?'仰视':'舰底'}</button>
      <button data-pose="default">${icon('rotate',15)}复位</button>
    </footer></div>`;
}
