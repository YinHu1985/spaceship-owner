import { menuGaps, placeMapMenu } from '../map-menu-placement.js';
import { createEventScope } from '../lifecycle.js';

/** The menu belongs to the panel, outside the scrolling/scaled camera. Measure
 * against the actual viewport so the local radio and scrollbars are excluded. */
export function bindChartOverlay(view, window) {
  const panel = view?.closest('.galaxy-panel');
  const menu = panel?.querySelector('[data-chart-menu]');
  const anchor = view?.querySelector('[data-map-stage] .selected');
  if (!menu || !anchor) return null;
  const events = createEventScope();
  const stage = view.querySelector('[data-map-stage]');
  const name = anchor.querySelector('.starmap-label');
  const subtitle = menu.classList.contains('chart-shortcut') && name?.querySelector('small');
  const stars = [...stage.querySelectorAll('[data-node],[data-sector-select]')]
    .filter(node=>node!==anchor)
    .map(node=>({x:parseFloat(node.style.left)/100, y:parseFloat(node.style.top)/100}));
  let frame = null;

  function update() {
    const rect = view.getBoundingClientRect(), origin = panel.getBoundingClientRect();
    const left = rect.left+view.clientLeft, mapTop = rect.top+view.clientTop;
    const top = Math.max(0,mapTop), width = view.clientWidth;
    const height = Math.min(window.innerHeight,mapTop+view.clientHeight)-top;
    const target = anchor.getBoundingClientRect();
    const x = target.left + target.width/2 - left, y = target.top + target.height/2 - top;
    if (x<0 || y<0 || x>width || y>height || !width || !height) {
      menu.removeAttribute('data-side');
      return;
    }
    const gap = Math.ceil(Math.max(target.height,target.width)/2)+13;
    const box = name?.getBoundingClientRect();
    const extra = subtitle && subtitle.getBoundingClientRect();
    let label = null;
    if (box?.width) {
      // The subtitle sits outside the name's layout box. Keep both clear of
      // an arrival shortcut without letting the subtitle reposition the name.
      const other = extra?.width ? extra : box;
      const x0 = Math.min(box.left,other.left), y0 = Math.min(box.top,other.top);
      label = {x:x0-left,y:y0-top,width:Math.max(box.right,other.right)-x0,height:Math.max(box.bottom,other.bottom)-y0};
    }
    const gaps = menuGaps({x,y},label,gap);
    // A phone has room for a full card above or below most stars. Scroll
    // only its information area when neither side fits, keeping actions fixed.
    const limit = width<620 ? Math.max(150,Math.max(y-gaps.top,height-y-gaps.bottom)-10) : height-20;
    menu.style.maxWidth = `${Math.max(0,width-20)}px`;
    menu.style.maxHeight = `${Math.max(0,Math.min(height-20,limit))}px`;
    const size = menu.getBoundingClientRect(), world = stage.getBoundingClientRect();
    const obstacles = [];
    // Use percentage coordinates, never force a layout read for every star on a pan.
    for (const point of stars) {
      const dx = world.left + point.x*world.width-left-x, dy = world.top + point.y*world.height-top-y;
      if (Math.abs(dx)<size.width+gap+22 && Math.abs(dy)<size.height+gap+22)
        obstacles.push({x:x+dx-20,y:y+dy-20,width:40,height:40});
    }
    const position = placeMapMenu({width,height,anchor:{x,y},menu:size,obstacles,gap,label});
    if (!position) return;
    menu.style.left = `${Math.round(left-origin.left-panel.clientLeft+position.x)}px`;
    menu.style.top = `${Math.round(top-origin.top-panel.clientTop+position.y)}px`;
    menu.style.setProperty('--chart-arrow',`${Math.round(position.offset)}px`);
    menu.dataset.side = position.side;
  }

  function requestUpdate() {
    if (frame!==null) return;
    frame = window.requestAnimationFrame(()=>{frame=null;update();});
  }
  events.listen(window,'scroll',requestUpdate,{passive:true,capture:true});
  events.listen(window,'resize',requestUpdate);
  const observer = window.ResizeObserver && new window.ResizeObserver(requestUpdate);
  observer?.observe(view);
  observer?.observe(menu);
  if (name) observer?.observe(name);
  if (subtitle) observer?.observe(subtitle);
  update();
  return {update,requestUpdate,destroy(){
    events.clear();
    observer?.disconnect();
    if(frame!==null) window.cancelAnimationFrame(frame);
  }};
}
