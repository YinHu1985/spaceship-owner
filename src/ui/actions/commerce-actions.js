import * as G from '../../domain.js';
import { installed } from '../view-helpers.js';
import { localContact } from '../locations.js';
import { enhanceItem, dismantleItem } from '../../refit.js';
import { renderMarketReport } from '../views/market-report.js';

/** Docking, exchanges and workshop commands share no pointer or battle runtime state. */
export function createCommerceActions({getState,getUI,dialogs,host,act,persist,render,notify,navigate,scrollTop}) {
  return {
    'market-report'() {
      const state = getState(), ui = getUI();
      if (!['commercial','trade'].includes(ui.page) || !G.isLocationServiceAvailable(state)) return;
      host.show(renderMarketReport(state,ui),'market-report');
    },
    'visit-facility'(button) { navigate('commercial', button.dataset.facility); },
    'leave-trade'() {
      const { facility } = getUI();
      if (facility) navigate('commercial', facility);
      else navigate('map');
    },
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
      ui.tradeInspection=comparing&&ui.tradeInspection
        ? {...ui.tradeInspection,stockId:null}
        : {shipId:state.ship.id,pinned:null,stockId:null};
      ui.npcId=npc.id;ui.buy=[];ui.sell=[];G.getShop(state,npc.id);persist();host.close();ui.page='trade';render();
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
      if(ui.modal||state.encounter||!['trade','refit'].includes(ui.page))return;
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
    'clear-trade'() { const ui=getUI();ui.buy=[];ui.sell=[];render(); },
    'confirm-trade'() {
      const ui=getUI();if(act(G.transact(getState(),{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId}),{showIncome:false})){ui.buy=[];ui.sell=[];}render();
    },
    'refit-open'(button) { getUI().refitSelected=button.dataset.moduleId;navigate('refit'); },
    'refit-select'(button) { getUI().refitSelected=button.dataset.moduleId;render(); },
    'refit-enhance'(button) { act(enhanceItem(getState(),button.dataset.moduleId,button.dataset.track));render(); },
    'refit-dismantle': button => dialogs.confirmDismantle(button.dataset.moduleId),
    'refit-dismantle-confirm'(button) { if(act(dismantleItem(getState(),button.dataset.moduleId))){getUI().refitSelected=null;host.close();render();} },
  };
}
