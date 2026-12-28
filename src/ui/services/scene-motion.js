const easing='cubic-bezier(.2,.72,.25,1)';
const reduced=window=>window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

// Translation preserves the pixel distances used by the camera and inventory.
// Pure fades keep fixed-position descendants in their original coordinate space.
export function reveal(node,window,duration,offset=0,fromOpacity=0) {
  if(!node?.animate||reduced(window))return;
  const frames=[{opacity:fromOpacity},{opacity:1}];
  if(offset){
    frames[0].translate='0 '+offset+'px';
    frames[1].translate='0 0';
  }
  node.animate(frames,{duration,easing});
}

/** Navigation is synchronous. An outgoing scene contributes only its inert
 * background to the crossfade, never the controls or the scaled map. */
export function presentScene(root,html,window,entering=false) {
  const previous=entering?null:root.querySelector('.game-shell');
  const oldSky=previous?.querySelector('.world-backdrop');
  root.innerHTML=html;
  const next=root.querySelector('.game-shell');
  const sky=next?.querySelector('.world-backdrop');
  if(!next)return;
  const changed=previous?.className!==next.className;
  if(!sky){
    if(changed)reveal(next.querySelector('.combat-content'),window,145);
    return;
  }
  const moved=oldSky?.dataset.scene!==sky.dataset.scene || oldSky?.dataset.sector!==sky.dataset.sector;
  const levelChanged=!changed && next.classList.contains('page-map') &&
    !!previous.querySelector('.sector-overview-layout')!==!!next.querySelector('.sector-overview-layout');
  if(!moved&&!changed&&!levelChanged)return;
  if(oldSky&&moved&&sky.animate&&!reduced(window)) {
    // Keep just the outgoing artwork. A subsequent navigation removes it
    // immediately, even when the last animation hasn't finished.
    sky.after(oldSky);
    const fade=oldSky.animate([{opacity:1},{opacity:0}],{duration:275,easing,fill:'forwards'});
    fade.onfinish=fade.oncancel=()=>oldSky.remove();
    sky.animate([{scale:'1.023'},{scale:'1'}],{duration:340,easing});
  }
  if(levelChanged)return reveal(next.querySelector('.chart-layout'),window,140);
  if(changed&&!moved&&previous?.querySelector('.ship-inspector')&&next.querySelector('.ship-inspector')){
    const weapons=next.querySelector('.weapon-list');
    if(weapons)weapons.open=!!previous.querySelector('.weapon-list')?.open;
    return reveal(next.querySelector('.hangar-layout>.equipment-panel,.hangar-layout>.hull-services'),window,140);
  }
  const opening=next.classList.contains('tool-open')||next.classList.contains('page-trade');
  if(previous?.classList.contains('tool-open')!==next.classList.contains('tool-open')){
    reveal(next.querySelector('.bridge-position'),window,180);
    reveal(next.querySelector('.tool-launchers'),window,180,-4);
  }
  reveal(next.querySelector('.content'),window,opening?185:210,opening?10:moved?5:-5);
}
