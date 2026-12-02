import { SHIP_CONFIGURATIONS } from './ship-config.js';
import { getConfigurationInfo } from './shipyard.js';
import { icon } from './art.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICONS={freight:'cargo',combat:'target',balanced:'ship'};
const ORDER=['freight','combat','balanced'];
const sizeText=size=>`${size.width} × ${size.height}`;

function capacityRow(label,current,target){
 const delta=target.usable-current.usable;
 return `<div class="configuration-capacity-row" aria-label="${label}：当前 ${sizeText(current)}，${current.usable} 格；切换后 ${sizeText(target)}，${target.usable} 格"><span>${label}</span><span><b>${current.usable}</b><small>${sizeText(current)}</small></span><span class="${delta>0?'capacity-more':delta<0?'capacity-less':''}"><strong>${target.usable}</strong><small>${sizeText(target)}</small></span></div>`;
}

/** The preview is informational only; game.switchConfiguration performs the atomic check. */
export function renderShipConfigurations(state){
 const current=getConfigurationInfo(state,state.ship.configuration||'balanced');
 return `<section class="panel configuration-panel" aria-label="舰船构型"><div class="panel-heading"><div><h2>舰船构型</h2></div><div class="configuration-heading-actions"><span class="configuration-cost">免费切换</span><button type="button" class="context-help" data-action="context-help" data-topic="upgrade" aria-label="构型说明">${icon('help',15)}<span>构型说明</span></button></div></div><div class="configuration-cards">${ORDER.filter(key=>Object.hasOwn(SHIP_CONFIGURATIONS,key)).map(key=>{
  const info=getConfigurationInfo(state,key),blocked=!info.ok&&!info.current,reasonId=`configuration-reason-${key}`;
  return `<article class="configuration-card${info.current?' current':''}${blocked?' blocked':''}" data-configuration-card="${key}"><header><span class="configuration-icon">${icon(ICONS[key],24)}</span><h3>${esc(info.name)}</h3>${info.current?'<span class="configuration-current">使用中</span>':''}</header><div class="configuration-proportion" aria-hidden="true" style="--main-share:${100*info.main.usable/(info.main.usable+info.cargo.usable)}%"></div><div class="configuration-capacity"><div class="configuration-capacity-labels"><span>有效格数</span><span>当前</span><span>${info.current?'本构型':'切换后'}</span></div>${capacityRow('主格仓',current.main,info.main)}${capacityRow('货仓',current.cargo,info.cargo)}</div>${blocked?`<p class="configuration-reason" id="${reasonId}">${esc(info.reason)}</p>`:''}<button type="button" class="btn ${info.current?'subtle':blocked?'subtle':'primary'} configuration-switch" data-action="ship-configuration" data-configuration="${key}" ${info.current||blocked?'disabled':''} ${blocked?`aria-describedby="${reasonId}"`:''}>${info.current?'当前构型':blocked?'暂不可切换':`切换为${esc(info.name)}`}</button></article>`;
 }).join('')}</div></section>`;
}
