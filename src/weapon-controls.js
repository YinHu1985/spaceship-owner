import { HULL_TYPES, normalizeHullType } from './hull-types.js';
import { abilityProfile } from './hull-abilities.js';
import { CATALOG } from './catalog.js';
import { resolveItem } from './equipment.js';
import { itemRarityStyle } from './item-presentation.js';
import { WEAPON_SHORTCUTS } from './weapon-bindings.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { moduleArt } from './art.js';

export const WEAPON_KEYS = WEAPON_SHORTCUTS;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const installed=item=>Number.isInteger(item?.x)&&Number.isInteger(item?.y);

/** Ignore repeats, text entry and browser shortcuts. Physical keys also work with an IME. */
export function weaponKey(event) {
  if(event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return null;
  if(event.target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]'))return null;
  const key=/^Key[QERT]$/.test(event.code||'')?event.code.slice(3).toLowerCase():String(event.key||'').toLowerCase();
  return WEAPON_KEYS.includes(key)?key:null;
}

export function renderWeaponBindings(state,item) {
  if(!isWeaponDefinition(CATALOG[item?.type])||!installed(item))return '';
  return `<div class="weapon-binding-controls"><div><h3>快捷开火</h3><button class="context-help" data-action="context-help" data-topic="battle" aria-label="快捷开火说明">?</button></div><div role="group" aria-label="绑定${esc(resolveItem(item).name)}快捷键">${WEAPON_KEYS.map(key=>{
    const bound=state.weaponBindings?.[key],active=bound===item.id,other=state.items.find(i=>i.id===bound);
    return `<button type="button" data-action="bind-weapon" data-slot="${key}" data-module-id="${esc(item.id)}" aria-pressed="${active}" data-hint="${active?'解除绑定':other?'替换'+esc(resolveItem(other).name):'绑定到'+key.toUpperCase()}">${key.toUpperCase()}${active?'<small>已绑定</small>':''}</button>`;
  }).join('')}</div></div>`;
}

/** One stable set of DOM buttons; live telemetry updates only labels and fills. */
export function renderWeaponHotbar(state) {
  const hull=HULL_TYPES[normalizeHullType(state.ship?.hullType)];
  const ability=abilityProfile(hull.key,state.ship?.upgrades?.ability);
  return `<div class="weapon-hotbar" id="weapon-hotbar" role="group" aria-label="舰型能力与快捷武器 Q E R T">
    <button type="button" id="hull-ability" class="weapon-hotkey hull-ability" data-action="activate-ability" aria-keyshortcuts="Space" data-hint="${hull.name} · Lv.${ability.level} · 冷却 ${ability.cooldown} 秒 · ${esc(ability.description)}" disabled>
      <kbd>空格</kbd><strong>${esc(hull.abilityName)}</strong><span class="hotkey-state">就绪</span><i class="hotkey-charge" aria-hidden="true"></i>
    </button>${WEAPON_KEYS.map(key=>{
    const item=state.items.find(i=>i.id===state.weaponBindings?.[key]),def=item&&resolveItem(item),available=installed(item)&&isWeaponDefinition(def);
    return `<button type="button" class="weapon-hotkey ${available?'bound':'empty'}" data-action="hotkey-fire" data-slot="${key}" data-module-id="${esc(item?.id)}" aria-label="${key.toUpperCase()} ${def?esc(def.name):'未绑定'}" style="${itemRarityStyle(def)}" disabled><kbd>${key.toUpperCase()}</kbd>${def?`<span class="hotkey-art">${moduleArt(item.type)}</span>`:''}<strong>${available?esc(def.name):def?'未安装':'未绑定'}</strong><span class="hotkey-state">${available?'等待遥测':def?'货仓中':'选择武器绑定'}</span><i class="hotkey-charge" aria-hidden="true"></i></button>`;
  }).join('')}</div>`;
}
