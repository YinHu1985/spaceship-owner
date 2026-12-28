import { isReadonlyChart } from './chart-mode.js';

export const shipPages = { hangar:'舱室', upgrade:'舰体' };
export const isShipPage = page => Object.hasOwn(shipPages,page);

export function windowName(state,ui) {
  if(isShipPage(ui.page))return '舰船';
  if(ui.page==='refit')return '装备改造';
  if(ui.page==='fleet')return '编队';
  if(ui.page==='catalog')return '图鉴';
  if(ui.page==='map'&&isReadonlyChart(state,ui))return '只读星图';
  return null;
}
