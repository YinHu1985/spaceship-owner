// One transient, click-through surface for equipment and small interface hints.
export function createTooltips({document,window}){
  let tip=null,observer=null;
  function hide(){
    observer?.disconnect();
    observer=null;
    tip?.remove();
    tip=null;
  }
  function place(target,hint){
    const anchor=target.getBoundingClientRect();
    const gap=10,width=tip.offsetWidth,height=tip.offsetHeight;
    const clamp=(value,max)=>Math.max(gap,Math.min(max-gap,value));
    let left=anchor.right+gap,top=anchor.top;
    if(hint){
      left=(anchor.left+anchor.right-width)/2;
      top=anchor.bottom+gap+height<window.innerHeight?anchor.bottom+gap:anchor.top-height-gap;
    }else if(left+width+gap>window.innerWidth){
      left=anchor.left-width-gap;
      if(left<gap){
        left=(anchor.left+anchor.right-width)/2;
        top=anchor.top>window.innerHeight-anchor.bottom?anchor.top-height-gap:anchor.bottom+gap;
      }else tip.classList.add('opens-left');
    }
    tip.style.left=clamp(left,window.innerWidth-width)+'px';
    tip.style.top=clamp(top,window.innerHeight-height)+'px';
  }
  function show(target,html,style=''){
    hide();
    const hint=target.dataset.hint;
    if(!hint&&!html)return;
    tip=document.createElement('div');
    tip.id=hint?'ui-tooltip':'item-tooltip';
    tip.setAttribute('role','tooltip');
    if(hint)tip.textContent=hint;
    else{
      tip.style.cssText=style;
      tip.innerHTML=html;
    }
    document.body.append(tip);
    if(!hint&&tip.offsetHeight>window.innerHeight-20)tip.classList.add('is-tight');
    place(target,hint);
    // Fire controls can go from cooling down to ready under a stationary pointer.
    if(hint&&window.MutationObserver){
      observer=new window.MutationObserver(()=>{
        if(!target.dataset.hint||!target.isConnected)return hide();
        tip.textContent=target.dataset.hint;
        place(target,true);
      });
      observer.observe(target,{attributes:true,attributeFilter:['data-hint']});
    }
  }
  return {show,hide};
}
