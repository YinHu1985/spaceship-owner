import * as G from '../../domain.js';
import { installed } from '../view-helpers.js';
import { localContact } from '../locations.js';
import { getRefitInfo, rerollAffix, promoteItem, overlimitAffix, dismantleItem, canDismantle, getBatchDismantleInfo, dismantleItems } from '../../refit.js';
import { renderBatchReview, renderOverlimitReview } from '../../refit-ui.js';
import { renderMarketReport } from '../views/market-report.js';
import { tradeSelection } from '../views/trade-offer.js';
import { emptyOffer } from '../model.js';

/** Docking, exchanges and workshop commands share no pointer or battle runtime state. */
export function createCommerceActions({getState,getUI,dialogs,host,act,persist,render,notify,navigate,rememberPage,scrollTop}) {
  // Every toggle replaces the selection. Only the reviewed selection can be committed.
  let reviewedBatch=null,reviewedLimit=null;
  const editingBatch=ui=>ui.page==='refit'&&!ui.modal&&Array.isArray(ui.refitBatch);
  function selectedForRefit(id,modal=null) {
    const ui=getUI();
    return ui.page==='refit'&&!ui.refitBatch&&ui.modal===modal&&id&&ui.refitSelected===id;
  }
  function finishRefit(result) {
    act(result,{showIncome:false});
    render();
  }
  function finishDismantle(result) {
    const ui=getUI();
    if(act(result,{showIncome:false})){
      ui.refitBatch=null;
      ui.refitSelected=null;
    }
    host.close();render();
  }
  return {
    'market-report'() {
      const state = getState(), ui = getUI();
      if (!['commercial','trade'].includes(ui.page) || !G.isLocationServiceAvailable(state)) return;
      host.show(renderMarketReport(state,ui),'market-report');
    },
    'visit-facility'(button) { navigate('commercial', button.dataset.facility); },
    'locate-market'(button) {
      const state = getState(), id = button.dataset.nodeId;
      if (!state.encounter && state.map.nodes.some(n => n.id === id && n.type === 'station')) navigate('map', id);
    },
    'npc-talk': button => dialogs.openNpcDialogue(button.dataset.npc),
    'npc-chat': button => dialogs.openNpcDialogue(button.dataset.npc,'chat'),
    'npc-trade'(button) {
      const state=getState(),ui=getUI(),npc=localContact(state,ui,button.dataset.npc);
      if(state.encounter)return notify('请先处理当前遭遇，再与此处人员交易。',true);
      if(!npc)return notify('当前无法联系对方。',true);
      const comparing=ui.page==='trade';
      if(comparing&&npc.id===ui.npcId)return host.close();
      if(comparing&&(ui.buy.length||ui.sell.length))return notify('请先确认交易或清空交换区。',true);
      if(!comparing||!ui.tradeInspection){
        ui.tradeInspection={shipId:state.ship.id,pinned:null,origin:rememberPage()};
      }
      Object.assign(ui,{npcId:npc.id,...emptyOffer()});G.getShop(state,npc.id);persist();host.close();ui.page='trade';render();
      if(!comparing)scrollTop();
    },
    'trade-inspect'(button) {
      const ui=getUI(),id=button.dataset.moduleId;
      if(ui.page!=='trade'||!ui.tradeInspection||ui.modal)return;
      const inspection=ui.tradeInspection;
      const state=getState(),loadout=G.getShipLoadout(state,inspection.shipId)||state;
      if(!loadout.items.some(item=>item.id===id&&installed(item)))return;
      inspection.pinned=inspection.pinned===id?null:id;
      render();
    },
    'unload-equipped'(button) {
      const state=getState(),ui=getUI(),{shipId,moduleId}=button.dataset;
      if(ui.modal||state.encounter||ui.refitBatch||!['trade','refit'].includes(ui.page))return;
      const trading=ui.page==='trade';
      const current=trading?ui.tradeInspection?.shipId:ui.shipId||state.ship.id;
      if(!shipId||current!==shipId||(trading&&ui.tradeInspection?.pinned!==moduleId))return;
      const loadout=G.getShipLoadout(state,shipId);
      if(!loadout?.items.some(item=>item.id===moduleId&&installed(item)))return;
      if(!act(G.runShipCommand(state,shipId,G.toCargo,moduleId)))return;
      if(trading)ui.tradeInspection.pinned=null;
      else ui.refitSelected=moduleId;
      render();
    },
    'clear-trade'() { Object.assign(getUI(),emptyOffer());render(); },
    'confirm-trade'() {
      const ui=getUI();
      if(act(G.transact(getState(),tradeSelection(ui)),{showIncome:false}))Object.assign(ui,emptyOffer());
      render();
    },
    'refit-open'(button) { getUI().refitSelected=button.dataset.moduleId;navigate('refit'); },
    'refit-select'(button) {
      const ui=getUI();
      if(ui.refitBatch||ui.modal)return;
      ui.refitSelected=button.dataset.moduleId;render();
    },
    'refit-reroll'({dataset:{moduleId,key}}) {
      if(selectedForRefit(moduleId))finishRefit(rerollAffix(getState(),moduleId,key));
    },
    'refit-promote'({dataset:{moduleId}}) {
      if(selectedForRefit(moduleId))finishRefit(promoteItem(getState(),moduleId));
    },
    'refit-overlimit'({dataset:{moduleId,key}}) {
      if(!selectedForRefit(moduleId))return;
      const info=getRefitInfo(getState(),moduleId);
      const option=info.overlimits.find(row=>row.key===key);
      if(!option?.ok)return notify(option?.reason||info.reason||'未找到该词条。',true);
      reviewedLimit={instance:info.instance,key};
      host.show(renderOverlimitReview(info,option),'refit-overlimit-modal');
    },
    'refit-overlimit-confirm'({dataset:{moduleId,key}}) {
      if(!selectedForRefit(moduleId,'refit-overlimit-modal')||!reviewedLimit||
        reviewedLimit.key!==key||reviewedLimit.instance.id!==moduleId)return;
      const state=getState(),{instance}=reviewedLimit;
      reviewedLimit=null;
      host.close();
      if(!state.items.includes(instance))return notify('装备已变更，请重新选择。',true);
      finishRefit(overlimitAffix(state,moduleId,key));
    },
    'refit-dismantle'(button) {
      if(!getUI().refitBatch&&!getUI().modal)dialogs.confirmDismantle(button.dataset.moduleId);
    },
    'refit-dismantle-confirm'(button) {
      const ui=getUI();
      if(ui.refitBatch||ui.modal!=='refit-dismantle-modal'||ui.refitSelected!==button.dataset.moduleId)return;
      finishDismantle(dismantleItem(getState(),ui.refitSelected));
    },
    'refit-batch-start'() {
      const ui=getUI(),state=getState();
      if(ui.page!=='refit'||ui.modal||ui.refitBatch||state.encounter||state.pendingLoot?.length)return;
      ui.refitBatch=[];render();
    },
    'refit-batch-cancel'() {
      const ui=getUI();
      if(!editingBatch(ui))return;
      reviewedBatch=null;ui.refitBatch=null;render();
    },
    'refit-batch-toggle'(button) {
      const ui=getUI(),state=getState(),id=button.dataset.moduleId;
      if(!editingBatch(ui))return;
      const ids=ui.refitBatch;
      if(ids.includes(id))ui.refitBatch=ids.filter(other=>other!==id);
      else {
        const item=state.items.find(entry=>entry.id===id);
        if(!item||!canDismantle(state,item))return;
        ui.refitBatch=[...ids,id];
      }
      render();
    },
    'refit-batch-review'() {
      const ui=getUI();
      if(!editingBatch(ui)||!ui.refitBatch.length)return;
      const info=getBatchDismantleInfo(getState(),ui.refitBatch);
      if(!info.ok)return notify(info.reason,true);
      reviewedBatch=ui.refitBatch;
      host.show(renderBatchReview(info),'refit-batch-modal');
    },
    'refit-batch-confirm'() {
      const ui=getUI();
      if(ui.page!=='refit'||ui.modal!=='refit-batch-modal'||!reviewedBatch||ui.refitBatch!==reviewedBatch)return;
      const result=dismantleItems(getState(),reviewedBatch);
      reviewedBatch=null;
      finishDismantle(result);
    },
  };
}
