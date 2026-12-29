import { grantCatalogItem, grantTestCredits } from '../../test-grants.js';
import { affixText } from '../../item-presentation.js';

/** Test grants use normal saving, with a toast so the catalog stays open for repeated clicks. */
export function createTestActions({getState,getUI,act,render}) {
  const allowed=ui=>ui.testMode && ui.screen==='game' && !ui.modal && ui.page!=='battle';
  return {
    'test-credits'(){
      if(!allowed(getUI()))return;
      if(act(grantTestCredits(getState()),{showIncome:false}))render();
    },
    'catalog-grant'(button){
      const ui=getUI();
      if(!allowed(ui)||ui.page!=='catalog'||ui.catalogTab!=='equipment')return;
      const rarity=ui.catalogRarity==='all'?undefined:ui.catalogRarity;
      const quantity=Number(button.dataset.quantity);
      const result=grantCatalogItem(getState(),button.dataset.type,{rarity,quantity});
      const rolls=result.item?.affixes && affixText(result.item);
      if(rolls)result.message+=' '+rolls;
      act(result,{showIncome:false});
    },
  };
}
