/** Each template defines its own routes and salvage pool. A site's entries are
 * x, y, name, encounter (empty for salvage), optional loot pool override.
 * n0 is the exit. n5 in a mission is reserved for its one objective. */
const layouts = {
  ruins:[
    {
      id:'ark',theme:'移民方舟',loot:'industrial',
      sites:[
        [12,50,'回航锚点'],[34,23,'水培花园','beasts'],[34,77,'登舰廊桥'],
        [53,50,'休眠舱阵列','anomaly','research'],[69,20,'晶核巢穴','crystal','mining'],
        [85,64,'航行档案室','anomaly','research'],
      ],
      links:[[0,1],[0,2],[1,3],[2,3],[1,4],[3,5],[4,5]],
    },
    {
      id:'pit',theme:'深井采矿场',loot:'mining',
      sites:[
        [12,48,'回航锚点'],[37,48,'井口兽群','beasts'],[19,82,'废料驳船','salvage','industrial'],
        [34,15,'勘探浮标','anomaly','research'],[60,24,'晶核巢穴','crystal'],
        [86,16,'富集矿脉'],[55,77,'破碎钻台','pirates','industrial'],[84,70,'深井信标','anomaly'],
      ],
      links:[[0,1],[0,2],[1,3],[1,4],[4,5],[1,6],[2,6],[6,7]],
    },
    {
      id:'arsenal',theme:'废弃军港',loot:'military',
      sites:[
        [12,50,'回航锚点'],[29,23,'护航舰墓地','beasts'],[29,77,'干船坞','salvage','industrial'],
        [46,50,'警戒中继站','guard'],[50,14,'晶核巢穴','crystal','research'],
        [67,50,'反应堆舱','anomaly','industrial'],[50,86,'补给区'],
        [78,17,'导弹库','guard'],[78,83,'泊位残骸','pirates'],[89,50,'指挥室','anomaly','research'],
      ],
      links:[[0,1],[0,2],[1,4],[1,3],[2,3],[2,6],[3,5],[4,7],[6,8],[5,7],[5,8],[7,9],[8,9]],
    },
  ],
  wormhole:[
    {
      id:'reef',theme:'捕食者环礁',loot:'mining',
      sites:[
        [12,50,'回航锚点'],[28,19,'孢子海','beasts'],[28,81,'漂流岩群'],
        [54,50,'卵囊残骸','anomaly','research'],[57,14,'育幼群','beasts'],
        [86,47,'巨兽巢穴','beasts','research'],[60,84,'蜕壳带'],
      ],
      links:[[0,1],[0,2],[1,4],[2,6],[4,5],[5,6],[3,4],[3,6]],
    },
    {
      id:'prism',theme:'棱镜星云',loot:'research',
      sites:[
        [12,47,'回航锚点'],[32,19,'偏振屏障','crystal'],[32,80,'光谱测绘桩'],
        [47,49,'衍射中心','anomaly'],[61,14,'共鸣晶塔','crystal'],
        [87,25,'星核碎片','salvage','mining'],[58,83,'游离晶簇','crystal','mining'],
        [71,51,'折射井','anomaly'],[87,79,'观测舱'],
      ],
      links:[[0,1],[0,2],[0,3],[1,4],[2,6],[3,4],[3,6],[3,7],[4,5],[6,8],[7,5],[7,8]],
    },
    {
      id:'smugglers',theme:'走私航道',loot:'industrial',
      sites:[
        [12,50,'回航锚点'],[26,20,'海盗哨船','pirates','military'],[25,80,'漂流货柜'],
        [45,50,'废弃关卡','anomaly'],[49,14,'劫掠舰队','pirates','military'],
        [85,19,'弹药中转点','salvage','military'],[47,85,'暗礁航标'],
        [66,32,'黑市护卫','pirates'],[67,69,'燃料仓'],[86,81,'遇难商船','anomaly','research'],
        [88,50,'私掠旗舰','pirates','military'],
      ],
      links:[[0,1],[0,2],[1,4],[1,3],[2,6],[3,6],[4,7],[3,7],[3,8],[6,8],[7,5],[7,10],[8,9],[9,10]],
    },
  ],
  mission:[
    {
      id:'beacon',theme:'边哨中继站',loot:'military',hunt:{template:'pirates',name:'私掠舰长「断桅」',site:'海盗泊位'},
      sites:[
        [11,50,'回航锚点'],[42,30,'掠夺艇编队','pirates'],[31,79,'停机坪','salvage','industrial'],
        [65,80,'废弃升降台'],[55,53,'短波干扰源','anomaly','research'],[86,40,'遗址勘测区'],
      ],
      links:[[0,1],[0,2],[1,5],[1,4],[2,3],[3,4],[3,5]],
    },
    {
      id:'laboratory',theme:'生态试验场',loot:'research',hunt:{template:'beasts',name:'噬星兽「蚀月」',site:'巨兽巢穴'},
      sites:[
        [12,48,'回航锚点'],[37,23,'幼兽群','beasts'],[31,80,'饲养舱'],
        [43,51,'隔离闸'],[62,15,'泄漏的孵化池','anomaly'],[88,40,'遗址勘测区'],
        [58,84,'逃生艇','salvage','industrial'],[66,43,'觅食群','beasts','mining'],
      ],
      links:[[0,1],[0,2],[1,3],[1,4],[2,3],[2,6],[3,7],[4,7],[6,5],[7,5]],
    },
    {
      id:'refinery',theme:'晶矿精炼厂',loot:'industrial',hunt:{template:'crystal',name:'晶核母体「白昼」',site:'结晶室'},
      sites:[
        [11,52,'回航锚点'],[28,25,'游离晶群','crystal','mining'],[27,81,'矿渣带','salvage','mining'],
        [49,52,'控制阀'],[52,16,'谐振器','anomaly','research'],[88,49,'遗址勘测区'],
        [49,85,'传送带'],[73,78,'冷却塔'],[75,21,'晶化熔炉','crystal','mining'],
      ],
      links:[[0,1],[0,2],[1,4],[1,3],[2,6],[3,6],[4,8],[3,8],[6,7],[7,5],[8,5]],
    },
  ],
};

const factions = {beasts:'beasts',crystal:'crystals',pirates:'pirates',guard:'ai'};

/** The index advances once per refresh even if several periods pass offscreen.
 * Regenerating terrain must never be a side effect of reading a save. */
export function instanceLayout(record) {
  const pool=layouts[record.kind];
  return pool[(record.seed+record.generation)%pool.length];
}

// Use the saved ID on load so adding another template cannot invalidate
// charts already rolled with a shorter pool.
export function savedInstanceLayout(kind,id) {
  return layouts[kind].find(layout=>layout.id===id);
}

export function instanceSite(layout,index,record) {
  const [x,y,title,kind='salvage',lootProfile=layout.loot]=layout.sites[index];
  const objective=index===5&&record.kind==='mission';
  const hunting=objective&&record.hunt;
  const template=hunting?layout.hunt.template:kind;
  const factionId=factions[template];
  const type=factionId?'combat':template;
  const name=hunting?layout.hunt.site:title;
  // Low-level orders should not send a first-time captain into a double boss.
  const danger=index===0?0:!factionId?1:record.difficulty
    ? (record.difficulty>=6 && hunting ? 3 : 2)
    : index===1 ? 2 : 3;
  const difficulty=record.difficulty??Math.min(10,danger+1+Math.min(4,record.generation));
  const troop=factionId?{
    id:hunting?'hunt':template,template,factionId,respawn:null,
    ...(hunting?{name:layout.hunt.name}:{}),
    difficultyRule:record.difficulty
      ? {enemy:{base:record.difficulty}}
      : {enemy:{base:danger,weights:{depth:0.5,weeks:1/36},max:9},reward:{base:1,weights:{enemy:1},max:10}},
  }:null;
  return {x,y,name,type,danger,difficulty,lootProfile,troop,investigationSite:index!==0&&!objective};
}
