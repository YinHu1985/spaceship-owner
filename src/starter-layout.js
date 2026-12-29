/** Factory fittings, shared by new voyages, commissioned ships and their previews.
 * In narrow bays a pair of capacitors replaces a square battery. The arsenal
 * trades its spare 2 × 2 slot for a gun against missile interception. */
const layouts = {
  spinal: [
    ['beam',4,2], ['cannon',5,1], ['battery',3,0],
    ['reactor',2,1], ['shield',0,2], ['thruster',2,3], ['ai_basic',5,4],
  ],
  assault: [
    ['magnetic',0,2,1], ['cannon',7,0], ['capacitor',3,3,1], ['capacitor',2,0],
    ['reactor',3,1,2], ['shield',5,0], ['thruster',5,2], ['ai_basic',2,3],
  ],
  interceptor: [
    ['cannon',0,5,1], ['missile',2,1], ['battery',3,3],
    ['reactor',5,3], ['shield',4,1], ['booster',5,5,1], ['ai_basic',3,0],
  ],
  guardian: [
    ['beam',4,0], ['drone_pair',5,1,3], ['battery',2,0],
    ['reactor',3,2], ['shield',1,2], ['thruster',2,4], ['ai_basic',5,0],
  ],
  // The two highest-draw fits use a helium reactor touching a capacitor.
  carrier: [
    ['drone_pair',1,0], ['drone_pair',4,0], ['capacitor',3,1], ['capacitor',5,3,1],
    ['reactor_helium',1,2,2], ['shield',0,1], ['booster',4,1], ['ai_basic',5,2],
  ],
  arsenal: [
    ['missile',5,2], ['missile',6,0], ['cannon',7,2],
    ['capacitor',6,4,1], ['capacitor',3,3,1], ['reactor_helium',1,2],
    ['shield',0,0], ['thruster',0,3], ['ai_basic',0,2],
  ],
  phase: [
    ['beam',2,1], ['missile',3,4], ['capacitor',3,2,1], ['capacitor',7,2],
    ['reactor',5,1], ['shield',3,0], ['thruster',5,3], ['ai_basic',2,4],
  ],
  energy: [
    ['beam',1,0,1], ['beam',5,0,1], ['capacitor',3,0,1], ['capacitor',4,3,1],
    ['reactor',4,1], ['shield',6,1], ['thruster',2,2], ['ai_basic',3,1],
  ],
};

export function starterLayout(hullType) {
  return layouts[hullType].map(([type,x,y,rotation=0])=>[type,x,y,rotation]);
}

/** Loose spares are granted once, never with subsequent ship purchases. */
export function starterCargo(hullType) {
  return ['armor', hullType === 'arsenal' ? 'beam' : 'missile'];
}
