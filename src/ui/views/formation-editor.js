import { shipArt } from '../../art.js';
import { TACTICS, MANUAL_ESCORT_POLICIES, guardTargets } from '../../fleet-formation.js';
import { HULL_TYPES } from '../../hull-types.js';
import { button, esc } from '../view-helpers.js';

const role=i=>i?'僚舰 '+i:'旗舰';
const notes={
  free:'自主选择攻击位置和闪避路线，仍可接受前卫掩护。',
  hold:'跟随旗舰保持相对位置，遇险时短距离避让。',
  guard:'替后方同列和邻列的舰船挡弹。纵队保持排距，分列时往返掩护。',
  assault:'主动接近目标，争取近距离开火。',
  support:'拉开与敌舰的距离，在后方提供火力。',
  focus:'优先攻击旗舰的目标。手操且配合旗舰时，参考旗舰正前方的敌舰。',
};

const policyNotes={
  follow:'僚舰维持任务，尽量配合你的走位、掩护与集火。',
  independent:'僚舰按原阵位互相配合，不跟随或掩护旗舰，也不跟随旗舰集火。',
  free:'僚舰暂时放弃任务，各自作战。切回自动驾驶后恢复原战术。',
};

export function manualPolicy(policy) {
  return `<div class="formation-policy" role="group" aria-label="手操时僚舰策略">
    <strong>手操时僚舰策略</strong>
    <div>${Object.entries(MANUAL_ESCORT_POLICIES).map(([key,name])=>button('formation-policy',name,'','subtle',
      `data-policy="${key}" aria-pressed="${policy===key}"`)).join('')}</div>
    <p aria-live="polite">${policyNotes[policy]}</p>
  </div>`;
}

function guardPreview(orders,policy) {
  return orders.map(({tactic},i)=>{
    if(tactic!=='guard')return '';
    const targets=guardTargets(orders,i);
    if(!targets.length)return `<span class="amber">${role(i)} 后方没有可掩护的舰船</span>`;
    const manual=i?guardTargets(orders,i,policy):[];
    const same=targets.length===manual.length;
    return `<span>${same?'':'自动 · '}${role(i)} 掩护 <strong>${targets.map(role).join('、')}</strong></span>`+
      (same?'':`<span>手操 · ${role(i)} ${manual.length?'掩护 '+manual.map(role).join('、'):'不执行掩护'}</span>`);
  }).join('');
}

function formationMap(ships,orders,selected,standby) {
  const covered=orders[selected]?.tactic==='guard'?guardTargets(orders,selected):[];
  function cellView(cell) {
    const index=orders.findIndex(order=>order.cell===cell);
    const position=`第 ${Math.floor(cell/3)+1} 排第 ${cell%3+1} 列`;
    const data=`type="button" data-action="formation-cell" data-cell="${cell}"`;
    if(index<0){
      const action=standby?`将${esc(standby.name)}号编入`:`将${role(selected)}移至`;
      return `<button ${data} aria-label="${action}${position}"${standby?.reason?' disabled':''}>＋</button>`;
    }
    const ship=ships[index],tactic=TACTICS[orders[index].tactic];
    return `<button ${data} data-member="${index}" data-ship-id="${esc(ship.id)}" class="${covered.includes(index)?'covered':''}"
      aria-label="${position} · ${role(index)} · ${esc(ship.name)}号 · ${tactic}" aria-pressed="${selected===index}">
      <span class="formation-piece"><span>${role(index)}<b>${esc(ship.name)}号</b></span>
        <span class="fleet-mini" aria-hidden="true">${shipArt(ship)}</span><small>${tactic}</small>
      </span></button>`;
  }
  return `<div class="formation-direction">↑ 敌方</div>
    <div class="formation-map" role="group" aria-label="阵型，前排在上">
      ${Array.from({length:9},(_,cell)=>cellView(cell)).join('')}
    </div>`;
}

function tacticalOrders(ship,order,selected,inline=false) {
  const type=HULL_TYPES[ship.hullType];
  const {tactic,abilityMode}=order;
  const description=!selected&&tactic==='focus'?'优先瞄准首领，引导选择集中火力的僚舰共同攻击。':
    !selected&&tactic==='hold'?'稳定在编队指定的纵深，给僚舰留出位置。':notes[tactic];
  const modeControl=selected?`<div class="formation-ability" role="group" aria-label="能力释放模式" data-hint="手动时等你下令释放能力。战斗中可临时切换。">
    <strong>${type.abilityName}</strong>
    ${['auto','manual'].map(mode=>button('formation-mode',mode==='auto'?'自动':'手动','','subtle',
      `data-mode="${mode}" aria-pressed="${abilityMode===mode}"`)).join('')}</div>`:'';
  const heading=inline?(modeControl||'<span>自动驾驶时生效</span>'):`<span>${role(selected)} · ${type.name}</span>`;
  return `<div class="formation-heading"><strong>${esc(ship.name)}号</strong>${heading}</div>
    <div class="formation-options" role="group" aria-label="作战战术">
      ${Object.entries(TACTICS).map(([key,name])=>button('formation-tactic',name,'','subtle',
        `data-tactic="${key}" aria-pressed="${tactic===key}"`)).join('')}
    </div>
    <p>${description}</p>
    ${inline?'':modeControl+(selected?'<p>手动时等你下令释放能力。战斗中可临时切换。</p>':
      '<p>旗舰战术在自动驾驶时生效，手动驾驶时由你控制走位。</p>')}`;
}

function presets(orders) {
  return (orders.length>1?button('formation-guard','护航预设','','subtle','data-hint="重排站位与战术，优先让护卫舰在前排掩护。"'):'')+
    button('formation-free','全员自由','','subtle','data-hint="全员改为自由作战，保留当前站位。"');
}

export function renderFleetDeployment(ships,orders,selected,policy,standby) {
  const cover=guardPreview(orders,policy);
  return `<section class="panel fleet-deploy" aria-label="阵型战术">
    <header><strong>阵型战术</strong><small>自动保存</small>${presets(orders)}</header>
    ${formationMap(ships,orders,selected,standby)}
    <div class="formation-cover" aria-live="polite">${cover||'拖动舰船可换位，也可选中舰船后点空格。'}</div>
  </section>
  <section class="panel fleet-orders" aria-label="单舰战术">
      ${standby?`<div class="formation-heading"><strong>${esc(standby.name)}号</strong><span>待命</span></div>
        <p>${esc(standby.reason)||'点选上方空格，或把舰船从名册拖入空格，编为僚舰后即可指定战术。'}</p>`:
        tacticalOrders(ships[selected],orders[selected],selected,true)}
  </section>`;
}

export function renderFormationEditor(ships,orders,selected,policy='follow') {
  return `<h2>阵型战术</h2>
    <div class="formation-editor">
      <div class="formation-board">
        ${formationMap(ships,orders,selected)}
        <p>拖动舰船可换位，也可选中舰船后点空格。</p>
      </div>
      <section class="formation-orders">
        ${tacticalOrders(ships[selected],orders[selected],selected)}
        <div class="formation-cover" aria-live="polite">${guardPreview(orders,policy)||'未指定前卫掩护'}</div>
      </section>
    </div>
    ${manualPolicy(policy)}
    <div class="formation-actions">
      ${presets(orders)}
      ${button('formation-save','保存阵型','','primary')}
    </div>`;
}
