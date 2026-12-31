import { renderOfferCounts, renderTradeSummary, tradeOffer } from '../views/trade-offer.js';
import { fmt } from '../view-helpers.js';

/** Keep the original slider and number field alive while dragging or typing.
 * Only the exchange changes. The two cargo panes keep their scroll and focus. */
export function editSaleQuantity(state,ui,control,restore=false) {
  if(ui.page!=='trade'||ui.modal||control.disabled)return;
  const row=control.closest('[data-sale-id]'),id=row?.dataset.saleId;
  if(!id||!ui.sell.includes(id))return;
  const panel=row.closest('.offer-panel');
  const field=row.querySelector('input[type="number"]'),slider=row.querySelector('input[type="range"]');
  const warning=row.querySelector('.sale-warning');
  const current=ui.sellQuantities?.[id]??1, max=Number(field.max);
  const adjust=control.dataset.saleAdjust;
  const amount=restore?current:adjust==='all'?max:adjust==='less'?current-1:adjust==='more'?current+1:control.valueAsNumber;
  if(!Number.isSafeInteger(amount)||amount<1||amount>max){
    warning.hidden=false;
    panel.querySelector('[data-action="confirm-trade"]').disabled=true;
    return;
  }
  warning.hidden=true;
  (ui.sellQuantities??={})[id]=amount;
  const {staged,quote}=tradeOffer(state,ui);
  const item=staged.find(i=>i.side==='sell'&&i.id===id);
  if(!item)return;
  if(field.valueAsNumber!==amount)field.value=amount;
  if(slider.valueAsNumber!==amount)slider.value=amount;
  row.querySelector('[data-sale-adjust="less"]').disabled=amount===1;
  row.querySelector('[data-sale-adjust="more"]').disabled=amount===max;
  row.querySelector('[data-sale-adjust="all"]').disabled=amount===max;
  row.querySelector('.sale-subtotal span').textContent='售后剩余 '+fmt(item.available-amount)+' 件';
  row.querySelector('.sale-subtotal b').textContent='+'+fmt(item.price);
  panel.querySelector('.offer-label').innerHTML=renderOfferCounts(staged);
  panel.querySelector('.trade-summary').innerHTML=renderTradeSummary(state,quote,staged);
}
