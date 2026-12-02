import { getEnemyRank } from '../../enemy-types.js';
import { getLocationInfo } from '../../campaign.js';
import { renderEnemyGuide } from '../../enemy-guide.js';
import { renderCatalogRows, catalogEntries } from '../views/catalog.js';
import { createEventScope } from '../lifecycle.js';

export function createCatalogController({getState,getUI,document,dialogs,render}) {
  const $=selector=>document.querySelector(selector),events=createEventScope();
  return {
    bind(){
      events.clear();
      events.listen($('#catalog-search'),'input',event=>{
        const ui=getUI();ui.catalogQuery=event.target.value;
        const items=catalogEntries(ui);
        $('#catalog-rows').innerHTML=renderCatalogRows({ui,items});
        $('#catalog-result-count').textContent=items.length+' 件';
      });
    },
    destroy:()=>events.clear(),
    actions:{
      'catalog-tab'(button){const ui=getUI(),state=getState();ui.catalogTab=button.dataset.tab==='enemies'?'enemies':'equipment';if(ui.catalogTab==='enemies')ui.enemyRank=getEnemyRank(state.sector,state.encounter?.danger||1,state.encounter?.difficulty||getLocationInfo(state).difficulty).index;render();},
      'catalog-category'(button){getUI().catalogCategory=button.dataset.category;render();},
      'catalog-rarity'(button){getUI().catalogRarity=button.dataset.rarity;render();},
      'enemy-guide-rank'(button){
        const rank=Number(button.dataset.rank),ui=getUI();if(!Number.isInteger(rank)||rank<0||rank>5)return;
        ui.enemyRank=rank;
        if(ui.modal){const scroll=$('#modal-root .modal')?.scrollTop||0;dialogs.help('enemies',rank);$('#modal-root .modal').scrollTop=scroll;}
        else if(ui.page==='catalog'&&ui.catalogTab==='enemies'){const panel=$('#enemy-catalog'),scroll=panel.scrollTop;panel.innerHTML=renderEnemyGuide(rank,{embedded:true});panel.scrollTop=scroll;}
        document.querySelector(`${ui.modal?'#modal-root':'#enemy-catalog'} [data-action="enemy-guide-rank"][data-rank="${rank}"]`)?.focus({preventScroll:true});
      },
    },
  };
}
