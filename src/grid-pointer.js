/** Pointer geometry uses the first rendered cell, excluding grid padding/borders. */
function validMetrics(m) {
  return m && ['left','top','cellWidth','cellHeight','columnGap','rowGap'].every(key=>Number.isFinite(m[key]))
    && m.cellWidth>0 && m.cellHeight>0 && m.columnGap>=0 && m.rowGap>=0
    && Number.isInteger(m.columns) && m.columns>0 && Number.isInteger(m.rows) && m.rows>0;
}
const validPoint = point => point && Number.isFinite(point.x) && Number.isFinite(point.y);

/** Continuous coordinates measured in grid pitches; may lie outside the board. */
export function gridPoint(metrics,clientX,clientY) {
  if(!validMetrics(metrics)||!Number.isFinite(clientX)||!Number.isFinite(clientY))return null;
  return {x:(clientX-metrics.left)/(metrics.cellWidth+metrics.columnGap),y:(clientY-metrics.top)/(metrics.cellHeight+metrics.rowGap)};
}

/** Gaps and the border outside the final cell are not clickable cells. */
export function pointerToCell(metrics,clientX,clientY) {
  const point=gridPoint(metrics,clientX,clientY);if(!point)return null;
  const x=Math.floor(point.x),y=Math.floor(point.y);
  if(x<0||y<0||x>=metrics.columns||y>=metrics.rows)return null;
  const pitchX=metrics.cellWidth+metrics.columnGap,pitchY=metrics.cellHeight+metrics.rowGap;
  if(clientX-metrics.left-x*pitchX>=metrics.cellWidth||clientY-metrics.top-y*pitchY>=metrics.cellHeight)return null;
  return {x,y};
}

/** Keep the exact initial contact point relative to the item's grid origin. */
export function grabOffset(metrics,clientX,clientY,origin) {
  const point=gridPoint(metrics,clientX,clientY);
  return point&&validPoint(origin)?{x:point.x-origin.x,y:point.y-origin.y}:null;
}

/** Snap the dragged origin, not the pointer's cell. Negative origins stay invalid. */
export function dragPlacement(metrics,clientX,clientY,grab) {
  const point=gridPoint(metrics,clientX,clientY);
  if(!point||!validPoint(grab))return null;
  // +0 removes -0, which otherwise makes an unchanged left-edge drop look new.
  return {x:Math.round(point.x-grab.x)+0,y:Math.round(point.y-grab.y)+0};
}

/** Test an actual occupied tile; an item's rectangular bounds may contain holes. */
export function occupiedCell(shape,x,y) {
  return Number.isInteger(x)&&Number.isInteger(y)&&Array.isArray(shape)
    && shape.some(cell=>Array.isArray(cell)&&cell[0]===x&&cell[1]===y);
}

/**
 * Rotate a grab point with the same clockwise quarter-turn rule as getShape().
 * The point is relative to the normalized footprint's upper-left corner.
 * Optional metrics preserve the contact's fraction within a tile when cell gaps
 * or rectangular cells make a full grid pitch different from its visible tile.
 */
export function rotateGrab(shape,grab,turns=1,metrics) {
  if(!validPoint(grab)||!Number.isInteger(turns)||!Array.isArray(shape)||!shape.length
    ||!shape.every(cell=>Array.isArray(cell)&&cell.length===2&&cell.every(Number.isInteger)))return null;
  if(metrics!==undefined&&!validMetrics(metrics))return null;
  const minX=Math.min(...shape.map(cell=>cell[0])),minY=Math.min(...shape.map(cell=>cell[1]));
  let cells=shape.map(([x,y])=>[x-minX,y-minY]),point={...grab};
  const ratioX=metrics?metrics.cellWidth/(metrics.cellWidth+metrics.columnGap):1;
  const ratioY=metrics?metrics.cellHeight/(metrics.cellHeight+metrics.rowGap):1;
  for(let turn=0;turn<((turns%4)+4)%4;turn++){
    const maxY=Math.max(...cells.map(cell=>cell[1])),cellX=Math.floor(point.x),cellY=Math.floor(point.y);
    const fractionX=(point.x-cellX)/ratioX,fractionY=(point.y-cellY)/ratioY;
    point={x:maxY-cellY+(1-fractionY)*ratioX,y:cellX+fractionX*ratioY};
    cells=cells.map(([x,y])=>[maxY-y,x]);
  }
  return point;
}
