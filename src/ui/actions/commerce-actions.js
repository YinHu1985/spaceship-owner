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
      ui.tradeInspection=comparing&&ui.tradeInspection?{...ui.tradeInspection,stockId:null}:null;
      ui.npcId=npc.id;ui.buy=[];ui.sell=[];G.getShop(state,npc.id);persist();host.close();ui.page='trade';render();
      if(!comparing)scrollTop();
    },
    'trade-hold'(button) {
      const ui=getUI(),hold=button.dataset.hold;
      if(ui.page!=='trade'||!['installed','cargo'].includes(hold))return;
      const inspecting=hold==='installed';
      if(inspecting===!!ui.tradeInspection)return;
      ui.tradeInspection=inspecting?{pinned:null,stockId:null}:null;
      render();
    },
    'trade-inspect'(button) {
      const ui=getUI(),id=button.dataset.moduleId;
      if(ui.page!=='trade'||!ui.tradeInspection||!getState().items.some(item=>item.id===id&&installed(item)))return;
      const inspection=ui.tradeInspection;
      inspection.pinned=inspection.pinned===id?null:id;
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
    repair() { act(G.repair(getState()));render(); },
    'ship-configuration'(button) { if(act(G.switchConfiguration(getState(),button.dataset.configuration))){getUI().selected=null;getUI().grab=null;}render(); },
    upgrade: button => dialogs.showUpgrade(button.dataset.key),
    'buy-upgrade'(button) { act(G.upgrade(getState(),button.dataset.key));host.close();render(); },
  };
}
