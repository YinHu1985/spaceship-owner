/** Each module has the same role and adjacency bonuses across all hull types. */
const types=['beam','cannon','battery','reactor','shield','thruster','ai_basic'];
// Each preset also leaves a contiguous 2 × 2 area for a first upgrade.
const layouts={
  spinal:[[4,2],[5,1],[3,0],[2,1],[0,2],[2,3],[5,4]],
  assault:[[0,0],[7,0],[1,0],[3,1,1],[4,2],[1,2],[6,3]],
  interceptor:[[0,5,1],[5,1],[1,3],[2,1],[3,0],[3,3],[6,3]],
  guardian:[[4,0],[5,0],[2,0],[3,2],[1,2],[2,4],[6,3]],
  carrier:[[4,0,1],[5,1],[2,0],[1,2,3],[0,1],[3,2],[4,1]],
  arsenal:[[6,0],[7,0],[4,2],[2,2],[0,1],[0,3],[3,2]],
  phase:[[4,0],[5,1],[2,1],[1,3,3],[0,2],[3,4],[5,4]],
  energy:[[0,0],[7,0],[1,0],[2,2,1],[4,2],[3,0],[3,3]],
};

export function starterLayout(hullType) {
  return layouts[hullType].map(([x,y,rotation=0],i)=>[types[i],x,y,rotation]);
}
