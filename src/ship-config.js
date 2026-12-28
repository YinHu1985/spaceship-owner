/** Loose cargo travels with the fleet. Only the fitted bays belong to a hull. */
export const FLEET_CARGO=Object.freeze({width:8,height:8,usable:64});
export const MAX_CARGO_ROWS=16;
export const MAX_GRID_LEVEL=3;
// Heavy opponents need two additional rows for their scripted hardpoints.
const ENEMY_GRID_LEVEL=5;

// Three hulls first open side cells around their core. All other expansions
// add a full row before the taper, retaining every usable coordinate.
function bay(name,base,at,example,items,firstExpansion) {
  const source=firstExpansion??base;
  const rows=Array.from({length:ENEMY_GRID_LEVEL+1},(_,level)=>{
    if(level===0)return Object.freeze(base);
    const extra=firstExpansion?level-1:level;
    return Object.freeze([...source.slice(0,at),...Array(extra).fill('########'),...source.slice(at)]);
  });
  return Object.freeze({name,items:Object.freeze(items.map(Object.freeze)),example,rows:Object.freeze(rows)});
}

// Examples use negative y values for equipment anchored to the stern.
export const HULL_BAYS=Object.freeze({
  spinal:bay('中轴炮道',[
    '...##...', '.######.', '########', '########', '..####..',
  ],4,'双光束炮 · 电池 · 蓄能器',[
    ['beam',3,0],['beam',4,0],['battery',3,3],['beam_charge_green',2,1],['beam_charge_green',5,1],
  ]),
  assault:bay('双撞角',[
    '###..###', '########', '########', '.######.',
  ],3,'装甲板 · 横置实弹炮',[
    ['armor',0,0],['armor',5,0],['cannon',0,1,1],['cannon',5,1,1],
  ]),
  interceptor:bay('后掠翼',[
    '...##...', '..####..', '..####..', '.######.', '.######.', '###..###',
  ],5,'双推进器 · 反应堆',[
    ['thruster',1,-3],['thruster',5,-3],['reactor',3,-3],
  ]),
  guardian:bay('内收首尾',[
    '..####..', '..####..', '.######.', '.######.', '..####..', '..####..',
  ],3,'双护盾 · 反应堆',[
    ['shield',1,2],['shield',5,2],['reactor',3,2],
  ],[
    '..####..', '.######.', '########', '########', '.######.', '..####..',
  ]),
  carrier:bay('宽机库',[
    '.######.', '########', '########', '.######.',
  ],3,'双无人机舱 · 扫描仪',[
    ['drone',0,1],['drone',5,1],['scanner',3,1],
  ]),
  arsenal:bay('四角弹舱',[
    '##....##', '##....##', '########', '########', '##....##',
  ],3,'四组导弹 · 侧射导轨',[
    ['missile',0,1],['missile',6,1],['missile',0,3],['missile',6,3],
    ['missile_side_green',2,2],['missile_side_green',5,2],
  ],[
    '##....##', '###..###', '########', '########', '###..###', '##....##',
  ]),
  phase:bay('相位核心',[
    '...##...', '..####..', '########', '###..###', '.######.', '...##...',
  ],4,'两侧分别放护盾与脉冲',[
    ['shield',1,2],['emp',5,2],
  ],[
    '..####..', '.######.', '########', '###..###', '########', '..####..',
  ]),
  energy:bay('宽体动力舱',[
    '########', '########', '########', '..####..',
  ],3,'双反应堆 · 电池',[
    ['battery',3,1],['reactor',1,1],['reactor',5,1],
  ]),
});

function rowsFor(hullType,gridUpgrades,limit) {
  if(typeof hullType!=='string'||!Object.hasOwn(HULL_BAYS,hullType)||
     !Number.isInteger(gridUpgrades)||gridUpgrades<0||gridUpgrades>limit)return null;
  return HULL_BAYS[hullType].rows[gridUpgrades];
}

export function hullRows(hullType,gridUpgrades=0) {
  return rowsFor(hullType,gridUpgrades,MAX_GRID_LEVEL);
}

export function enemyHullRows(hullType,gridUpgrades=ENEMY_GRID_LEVEL) {
  return rowsFor(hullType,gridUpgrades,ENEMY_GRID_LEVEL);
}

function dimensions(rows) {
  if(!rows)return null;
  return {
    main:{width:8,height:rows.length,usable:rows.join('').replaceAll('.','').length},
    cargo:FLEET_CARGO,
  };
}

export function hullDimensions(hullType='spinal',gridUpgrades=0) {
  return dimensions(hullRows(hullType,gridUpgrades));
}

// Legacy saves opened a whole outline at once. Keep those cells and layer
// individual purchases on top, indexed from the bow (y * 8 + x).
export function canExpandCell(ship,index) {
  if(!Number.isInteger(index)||index<0)return false;
  const x=index%8,y=Math.floor(index/8);
  return hullRows(ship.hullType,MAX_GRID_LEVEL)?.[y]?.[x]==='#' &&
    hullRows(ship.hullType,ship.upgrades.grid)?.[y]?.[x]!=='#' &&
    !ship.expandedCells?.includes(index);
}

export function shipBayRows(ship) {
  const base=hullRows(ship.hullType,ship.upgrades?.grid);
  if(!base||ship.expandedCells===undefined)return base;
  const cells=ship.expandedCells;
  if(!Array.isArray(cells)||cells.length>MAX_GRID_LEVEL*8)return null;
  const rows=base.slice(),outline=hullRows(ship.hullType,MAX_GRID_LEVEL);
  for(const index of cells){
    if(!Number.isInteger(index)||index<0)return null;
    const x=index%8,y=Math.floor(index/8);
    if(outline[y]?.[x]!=='#'||rows[y]?.[x]==='#')return null;
    while(rows.length<=y)rows.push('........');
    rows[y]=rows[y].slice(0,x)+'#'+rows[y].slice(x+1);
  }
  return rows;
}

export function shipBaySize(ship) {
  return dimensions(shipBayRows(ship))?.main??null;
}

export function enemyHullDimensions(hullType,gridUpgrades) {
  return dimensions(enemyHullRows(hullType,gridUpgrades));
}
