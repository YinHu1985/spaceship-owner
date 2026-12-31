import * as G from '../../domain.js';
import { localContact } from '../locations.js';
import { getRefitInfo } from '../../refit.js';
import { getEnemyRank } from '../../enemy-types.js';
import { getLocationInfo } from '../../campaign.js';
import { renderHelpContent } from '../../ui-help.js';
import { renderNpcDialogue } from '../../npc-dialogue.js';
import { selectedLoadout } from '../ship-context.js';
import { renderIncome, renderLoot, renderLootDiscard, renderDismantle, renderEncounter, renderItemHelp, renderUpgrade } from '../views/dialogs.js';

/** Dialog workflows; the injected host alone owns focus/inert and modal DOM. */
export function createDialogController({ events, getState, getUI, document, host, inventory, audio, battle, flightSettings, notify, render, act }) {
  const $ = selector => document.querySelector(selector);
  function openIncome() {
    const state = getState(), ui = getUI(), receipt = ui.income;
    if (!receipt) return;
    ui.income = null;
    audio.play('income');
    host.show(renderIncome({state,receipt}), 'income-modal');
  }
  function openLootDialog() {
    // Restore any uncommitted drag before taking the view's selection snapshot.
    inventory.beforeRender();
    const state = getState(), ui = getUI();
    const refresh = ui.modal === 'loot-modal';
    const scroll = refresh ? $('.loot-layout')?.scrollTop || 0 : 0;
    const listScroll = refresh ? $('.loot-choices')?.scrollTop || 0 : 0;
    const previousChoice = refresh ? $('.loot-choice.selected')?.dataset.lootItem : null;
    const grid = refresh ? $('#loot-cargo-grid')?.parentElement : null;
    const gridLeft = grid?.scrollLeft || 0, gridTop = grid?.scrollTop || 0;
    const loot = state.pendingLoot || [];
    if (!G.getCargoItems(state).some(item => item.id === ui.selected)) ui.selected = null;
    if (!loot.some(item => item.id === ui.lootSelected)) ui.lootSelected = null;
    if (!ui.selected && !ui.lootSelected && loot.length) {
      ui.lootSelected = loot[0].id;
      ui.rotation = loot[0].rotation || 0;
      ui.grab = inventory.defaultGrab(loot[0], ui.rotation);
    }
    host.show(renderLoot({state,ui,selected:inventory.selectedItem()}), 'loot-modal');
    inventory.bindGrid();
    $('.loot-layout').scrollTop = scroll;
    const list = $('.loot-choices');
    list.scrollTop = listScroll;
    // Keep a newly staged item visible without scrolling the entire dialog.
    if (ui.lootSelected && previousChoice !== ui.lootSelected) {
      const choice = $('.loot-choice.selected')?.getBoundingClientRect();
      if (choice) {
        const bounds = list.getBoundingClientRect();
        if (choice.bottom > bounds.bottom) list.scrollTop += choice.bottom - bounds.bottom;
        else if (choice.top < bounds.top) list.scrollTop -= bounds.top - choice.top;
      }
    }
    const newGrid = $('#loot-cargo-grid').parentElement;
    newGrid.scrollLeft = gridLeft;
    newGrid.scrollTop = gridTop;
  }
  function finishLootCollection() {
    const state = getState(), ui = getUI();
    if (ui.modal !== 'loot-modal') return;
    if (state.pendingLoot?.some(item => G.resolveItem(item).protected)) return notify('特殊赠品不能丢弃，请先腾出货仓空间并收取。', true);
    if (state.pendingLoot?.length) return host.show(renderLootDiscard(state), 'loot-discard-modal');
    ui.lootSelected = null; ui.selected = null;
    host.close(); render();
  }
  function requestClose() {
    const ui = getUI();
    if (ui.modal === 'contract-modal journal-modal') {
      host.close();
      // The journal leaves the page in place, but the modal host cleared its grid listeners.
      if (ui.page === 'hangar') inventory.bindGrid();
      return;
    }
    if (ui.modal === 'formation-modal' && getState().encounter?.phase === 'preparation') return openEncounter();
    if (ui.modal === 'encounter-modal' && getState().encounter?.phase === 'preparation') return prepareLoadout();
    if (ui.modal === 'loot-modal') return finishLootCollection();
    if (ui.modal === 'loot-discard-modal') return openLootDialog();
    host.close(); render();
  }
  function confirmDismantle(id) {
    const state = getState(), info = getRefitInfo(state,id);
    if (!info.dismantle?.ok) return notify(info.dismantle?.reason || '这件物品不能拆解。', true);
    const item = state.items.find(item => item.id === id);
    if (item) host.show(renderDismantle({info,id,item}), 'refit-dismantle-modal');
  }
  function openEncounter() {
    const state = getState(), ui = getUI();
    if (!state.encounter || battle.isActive?.()) return false;
    // A flight setting re-renders the briefing in place. Keep the controls in
    // reach even when the briefing is taller than the player's screen.
    const refresh = ui.modal === 'encounter-modal';
    const scroll = refresh ? $('#modal-root .modal')?.scrollTop : null;
    const action = refresh && document.activeElement?.dataset?.action;
    ui.preparingEncounter = false;
    host.show(renderEncounter({state,ui,testAutopilot:flightSettings.getSettings().testAutopilot}), 'encounter-modal');
    if (scroll != null) $('#modal-root .modal').scrollTop = scroll;
    if (action === 'flight-mode' || action === 'flight-speed') {
      $('#modal-root [data-action="'+action+'"][aria-pressed="true"]')?.focus({preventScroll:true});
    }
    return true;
  }
  function prepareLoadout() {
    const state = getState(), ui = getUI();
    if (state.encounter?.phase !== 'preparation' || battle.isActive?.()) return false;
    ui.preparingEncounter = true;
    ui.page = 'hangar'; ui.selected = null; ui.lootSelected = null;
    host.close(); render();
    return true;
  }
  let speakingTo = null;
  function openNpcDialogue(id, topic = 'greeting') {
    const state = getState(), npc = localContact(state,getUI(),id);
    if (!npc) return notify('当前无法联系对方。', true);
    let rumor;
    if (topic === 'chat') {
      if (getUI().modal !== 'npc-dialogue-modal' || speakingTo !== id) return;
      if (events?.visit('npc-dialogue',id)) return;
      const result = G.hearRumor(state,id);
      if (result.ok) {
        act(result,{quiet:true});
        rumor = result.rumor;
      }
    }
    speakingTo = topic === 'greeting' ? id : null;
    host.show(renderNpcDialogue(npc,{player:state.ship,topic,rumor}), 'npc-dialogue-modal');
  }
  function help(topic = 'help', rank = null) {
    const state = getState(), ui = getUI();
    battle.pause();
    if (topic === 'enemies') ui.enemyRank = rank === null ? getEnemyRank(state.sector,state.encounter?.danger || 1,state.encounter?.difficulty || getLocationInfo(state).difficulty).index : rank;
    host.show(renderHelpContent(topic,{enemyRank:ui.enemyRank}), topic === 'enemies' ? 'enemy-guide-modal' : 'context-help-modal');
  }
  function itemHelp(id) {
    const loadout = selectedLoadout(getState(),getUI());
    const item = loadout.items.find(item => item.id === id);
    if (item) host.show(renderItemHelp(item,loadout), 'context-help-modal');
  }
  return {
    openIncome, openLootDialog, finishLootCollection, requestClose,
    confirmDismantle, openEncounter, prepareLoadout, openNpcDialogue, help, itemHelp,
    showUpgrade(key,selection,focusIndex){
      const previous=$('.expansion-map .slot-grid-scroll');
      const left=previous?.scrollLeft,top=previous?.scrollTop;
      const modalTop=$('.expansion-modal')?.scrollTop;
      const state=selectedLoadout(getState(),getUI());
      host.show(renderUpgrade({state,key,index:selection}),key==='grid'||key==='cargo'?'expansion-modal':'upgrade-modal');
      const next=$('.expansion-map .slot-grid-scroll');
      if(next&&previous){
        next.scrollLeft=left;
        next.scrollTop=top;
      }
      if(modalTop)$('.expansion-modal').scrollTop=modalTop;
      if(focusIndex!=null)$(`.bay-cell[data-index="${focusIndex}"]`)?.focus({preventScroll:true});
    },
  };
}
