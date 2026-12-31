/** Persistent NPC identities, periodic restocking and scene-aware dialogue entry points. */
import { worldSteps } from './world-clock.js';
import { restoreLocation, sectorFromMapId, sectorLocation } from './world-links.js';
import {getLocationInfo} from './campaign.js';
import {isLocationServiceAvailable} from './campaign-pressure.js';
import {hash, rng as randomFor} from './random.js';

export const NPC_REFRESH_STEPS=12;
export const NPC_STATE_VERSION=2;
const EQUIPMENT_SUPPLIERS = [
  {id:'sera',name:'塞拉·温恩',portrait:'vendor',accent:'#8bbfd3',bio:'经营经过港口检验的常规舰装，定期接收运输船送来的补给。',
    greeting:'欢迎靠港，舰长。刚过检的那批货在左边，旧件也可以在我这里折价。',
    rumor:'昨天验了一船货，箱子里居然有张手绘星图。画图的人把每个补给站都画成了一只茶壶。'},
  {id:'orin',name:'奥林·凯',portrait:'vendor',accent:'#8bbfd3',bio:'熟悉每条补给航线，总会备好实用的武装与能源模块。',
    greeting:'刚好赶上交班。我还有几分钟，先把两边的货单对一下？',
    rumor:'前一班的人拿电池给咖啡机供电，忘了拔。那台机器现在比我的小艇还耐跑。'},
  {id:'naia',name:'奈雅·沃斯',portrait:'vendor',accent:'#8bbfd3',bio:'替往来船员采购可靠舰装，常备型号和新到散件明码标价。',
    greeting:'合作社收到你的靠泊申请了。要是仓里有用不上的东西，连同清单一起发来吧。',
    rumor:'最近跑货的船长都来打听回程货。空着半个货仓跑回去，连食堂的老钟都替他们心疼。'},
];

const COMMODITY_SUPPLIERS = [
  {id:'tess',portrait:'vendor',accent:'#e6b675',bio:'替港口的生产商分销本地特产，也从过往货船收购紧缺物资。',
    greeting:'这批本地货刚卸完。你要带几箱？我让装卸队一起搬。',
    rumor:'上次有艘货船来装矿石，船长把备用座椅都拆了，还真让他多塞进两箱。'},
  {id:'leon',portrait:'vendor',accent:'#e6b675',bio:'常年经营大宗货物，熟悉本港的出货与收购行情。',
    greeting:'看看今天的货单吧。除了本港的四种特产，我还收了一批外地货。',
    rumor:'我这里有本旧账簿，翻到哪一页都能看到同一艘船。那位船长跑了二十年同一条航线。'},
];

// Retain the original equipment supplier's identity, wallet and refresh clock.
const STATION_SHOPS = {
  standard: { suffix:'', role:'装备商', stockLabel:'常备舰装与轮换型号', profiles:EQUIPMENT_SUPPLIERS },
  commodity: { suffix:'-goods', role:'货物商', stockLabel:'本地特产 · 批量供货', profiles:COMMODITY_SUPPLIERS },
};
const SHOP_RULES = Object.keys(STATION_SHOPS);

// The advertised specialty drives both the model mix and the chance of
// finding a relevant native affix. Other stock can come from any discipline.
export const ADVENTURER_STOCK = {
  ilan: { label:'通用舰装与增效挂件', families:['scanner','prism','capacitor','repairbot'], fittings:true, preferred:['rate','efficiency','sync','chargePower','swingRate','flight','bank','scanDamage','focus','supply','repair'] },
  rook: { label:'紧凑舰装与拆船件', compact:true, preferred:['efficiency','output'] },
  seph: { label:'波动炮与战术脉冲', types:['wave_lance','wave_arc','wave_fan'], families:['emp'], preferred:['range','power','charge'] },
  aga:  { label:'持续供能与护盾', families:['reactor','shield','pointdefense'], preferred:['efficiency','guard','crossGuard','output'] },
  talo: { label:'导航与机动设备', families:['thruster','booster','ai_basic','ai_tactical','ai_advanced'], preferred:['thrust','velocity','escape'] },
  vel:  { label:'重炮与穿甲武器', types:['magnetic','torpedo'], families:['railgun'], preferred:['power','pierce','blast'] },
  mira: { label:'光束炮与储能设备', families:['beam','battery','capacitor'], preferred:['power','capacity','range'] },
  ulo:  { label:'装甲与大型储能', families:['armor','battery'], preferred:['capacity','guard','crossGuard'] },
};

const ADVENTURERS = [
  {id:'ilan',name:'伊岚',role:'巡航商人',portrait:'pilot',accent:'#d7b47b',bio:'载着沿途收来的舰装，打算在下次跃迁前腾出货仓。',
    greeting:'正想给下趟货腾个位子。来，看看咱俩能不能换出点空当。',wildGreeting:'收到你的信号了。趁跃迁引擎还在冷却，咱们对一下货单？',
    rumor:'我第一次跑矿，带着整船矿石绕了一圈，又回采掘站问价。柜台那位笑到交班。'},
  {id:'rook',name:'罗克',role:'残骸拾荒者',portrait:'mechanic',accent:'#c39271',bio:'从废船深处拆出可用模块，手套上还留着焊接的痕迹。',
    greeting:'等我把手套摘了……好了，能接收清单了。刚拆下来的几件，你先挑。',wildGreeting:'接收正常。我把切割机停了，刚才那阵杂音是我这边的。想看看打捞件？',
    rumor:'上回在一艘废船里找到了失踪三年的维修机。它还在补同一个洞，旁边已经没船壳了。'},
  {id:'seph',name:'赛芙',role:'遗迹勘探员',portrait:'scout',accent:'#8fbbd9',bio:'刚从边境遗迹返航，偶尔会带回少见的精密设备。',
    greeting:'勘探队只肯报销样本的运费。我得把这几件备用装备换出去，才装得下石头。',wildGreeting:'信号有点飘。勘探船正在收探针，我把闲置设备的清单传给你。',
    rumor:'有座遗迹的门锁用的是老式港口协议。我们敲了两天，最后刷食堂卡进去了。'},
  {id:'aga',name:'阿迦',role:'独立护航飞手',portrait:'pilot',accent:'#80b6aa',bio:'长期护送民用船队，乐于交换适合长途战斗的舰装。',
    greeting:'护航队已经解散了。清单上都是我这趟没用上的备件，你要哪件？',wildGreeting:'我这边能看见你的航灯。保持现在的间距，货单走短波发给你。',
    rumor:'有个货船队把船都漆成一样的颜色，交接班时全靠认船尾的补丁。'},
  {id:'talo',name:'塔洛',role:'星图测绘员',portrait:'scout',accent:'#afabd6',bio:'把未知航道画进星图，用多余装备换取下一趟航行的预算。',
    greeting:'测绘经费又用光了。你要是看上什么，就当赞助下一张星图吧。',wildGreeting:'刚好测完这段航道。航灯别关，我顺着你的定位信标把货单发过去。',
    rumor:'上周有人嫌两颗星挨得这么近还得绕路。我把图转了半圈，他才看见那道引力井。'},
  {id:'vel',name:'维尔',role:'退役军械官',portrait:'mechanic',accent:'#a9b7c9',bio:'对每一件舰装都能说上几句，带着自己的备用零件箱。',
    greeting:'清单按检修日期排好了。碰到不熟的型号，把序列号念给我听。',wildGreeting:'这里是维尔。我的货单只有一页，走备用频道也能收全。',
    rumor:'以前带过个新兵，能听着电池响声报剩余电量。后来他去修乐器了。'},
  {id:'mira',name:'米娅',role:'回声研究员',portrait:'scout',accent:'#8bc4be',bio:'研究航道上的异常回波，随船设备时常需要更换。',
    greeting:'实验刚结束。我这儿有几件用完的设备，正想和人换点别的。',wildGreeting:'等等，我先关掉信号源。好了，这次听见的的确是你。要交换设备吗？',
    rumor:'前天收到一段重复的求救信号，追了四个小时才发现，是我自己去年的通话测试。'},
  {id:'ulo',name:'乌洛',role:'深空矿工',portrait:'mechanic',accent:'#ceab73',bio:'刚卸下一船矿石，带着淘换下来的工具与护航装备。',
    greeting:'矿舱总算卸空了。现在轮到工具箱，帮我看看有什么能换的？',wildGreeting:'听得清，我刚把钻机停下。手头有一箱备用件，你看得上就开价。',
    rumor:'矿队有条老规矩，谁先看见新矿脉，谁来起名。所以这附近有三块石头都叫“下班”。'},
];

const SURNAMES=['温恩','凯','沃斯','雷恩','索尔'];
const npcSeed=state=>hash(state.seed).toString(36);
export const npcStockKey=npc=>`npc:${typeof npc==='string'?npc:npc.id}`;
export function npcBaseCredits(npc){return Math.round((npc.kind==='standard'?2000000:12000)*(1+(npc.level-1)*.6));}
function supplierId(state,sector,nodeId,rule){return `npc-${npcSeed(state)}-s${sector}-${nodeId}${STATION_SHOPS[rule].suffix}`;}
function createRecord(state,id,profile,kind,level,home=null,index=0){
  return {id,profileId:profile.id,kind,level,relationship:'friendly',credits:npcBaseCredits({kind,level}),lastRefreshStep:worldSteps(state),home,name:kind==='traveler'?`${profile.name}·${SURNAMES[Math.floor(index/ADVENTURERS.length)]}`:`${['艾琳','卡尔','莱娜','诺亚','赛拉','伊森','米娅','奥林','奈雅','罗恩','艾达','洛克','维拉','西恩','莉娅','尤恩'][hash(`${id}:name`)%16]}·${['温恩','凯','沃斯','雷恩','索尔','洛维','诺瓦','柯林','罗夏','伊利','沃德','森特','卡恩','菲恩','格雷','艾尔'][hash(`${id}:surname`)%16]}`};
}
/** Called by game creation, migration and travel, never by dialogue rendering. */
export function ensureNpcState(state){
  if(!state.npcs)state.npcs={version:NPC_STATE_VERSION,records:{}};
  for(let i=0;i<40;i++){
    const id=`npc-${npcSeed(state)}-t${i}`;
    if(!Object.hasOwn(state.npcs.records,id))state.npcs.records[id]=createRecord(state,id,ADVENTURERS[i%ADVENTURERS.length],'traveler',1+i%10,null,i);
  }
  const maps=state.map.instanceId?state.sectorMaps:{...(state.sectorMaps||{}),[state.sector]:state.map};
  for(const [sector,map]of Object.entries(maps))for(const node of map.nodes||[]){
    if(node.type!=='station')continue;
    for(const stockRule of SHOP_RULES){
      const id=supplierId(state,sector,node.id,stockRule);
      if(Object.hasOwn(state.npcs.records,id))continue;
      const {profiles,suffix}=STATION_SHOPS[stockRule];
      const profile=profiles[hash(`${state.seed}:${sector}:${node.id}:supplier${suffix}`)%profiles.length];
      const level=node.marketLevel??getLocationInfo({...state,sector:Number(sector),map},node).difficulty;
      const npc=createRecord(state,id,profile,'standard',level,sectorLocation(Number(sector),node.id));
      state.npcs.records[id]={...npc,stockRule};
    }
  }
  return state.npcs;
}
/** Consumes the already committed world week. Reading a shop never advances time. */
export function refreshNpcSupplies(state){
  const step=worldSteps(state);
  for(const npc of Object.values(state.npcs.records))if(step-npc.lastRefreshStep>=NPC_REFRESH_STEPS){
    npc.lastRefreshStep=step; npc.credits=npcBaseCredits(npc);
    delete state.shops[npcStockKey(npc)];
  }
}
export function getNpcRecord(state,id){return state.npcs?.records?.[id]||null;}
function currentLocation(state){
  if(!state||state.map?.instanceId||!isLocationServiceAvailable(state,'trade')||!Number.isSafeInteger(state.day)||state.day<1||!Number.isSafeInteger(state.sector)||state.sector<1)return null;
  return state.map?.nodes?.find(n=>n.id===state.map.currentId)||null;
}
function projectNpc(state,npc,node){
  const shop=npc.kind==='standard'?STATION_SHOPS[npc.stockRule]:null;
  const profiles=shop?.profiles||ADVENTURERS,profile=profiles.find(p=>p.id===npc.profileId)||profiles[0];
  const greeting=node.type==='station'?profile.greeting:profile.wildGreeting||profile.greeting;
  return {...profile,greeting,id:npc.id,name:npc.name,profileId:npc.profileId,kind:npc.kind,role:shop?.role||profile.role,
    stockRule:shop?npc.stockRule:'adventurer',stockLabel:shop?.stockLabel||ADVENTURER_STOCK[profile.id].label,
    scene:node.type==='station'?'station':'wild',locationId:node.id,locationName:node.name,availableDay:state.day,
    credits:npc.credits,relationship:npc.relationship,refreshInSteps:Math.max(0,NPC_REFRESH_STEPS-(worldSteps(state)-npc.lastRefreshStep))};
}
/** Weighted sampling is deterministic per visit; reads never reroll or mutate NPCs. */
export function getCommercialNpcs(state){
  const node=currentLocation(state);if(!node||!state.npcs)return [];
  const random=randomFor(`${state.seed}:${state.sector}:${node.id}:${worldSteps(state)}:visitors`),difficulty=node.marketLevel??getLocationInfo(state,node).difficulty;
  const records=Object.values(state.npcs.records),visitors=records.filter(n=>n.kind==='traveler');
  const count=node.type==='station'?4:random()<.5?0:random()<.7?1:2;
  const chosen=[];
  for(let i=0;i<count&&visitors.length;i++){
    const weights=visitors.map(n=>.025+Math.exp(-Math.abs(n.level-difficulty)*.85));
    let roll=random()*weights.reduce((sum,w)=>sum+w,0),index=weights.length-1;
    for(let j=0;j<weights.length;j++){roll-=weights[j];if(roll<=0){index=j;break;}}
    chosen.push(visitors.splice(index,1)[0]);
  }
  const suppliers=node.type==='station'?SHOP_RULES.map(rule=>getNpcRecord(state,supplierId(state,state.sector,node.id,rule))).filter(Boolean):[];
  return [...suppliers,...chosen].map(npc=>projectNpc(state,npc,node));
}
export function getNpc(state,npcId){
  if(typeof npcId!=='string')return null;
  return getCommercialNpcs(state).find(npc=>npc.id===npcId)||null;
}
/** Strict validation protects persistent funds and the last supply date. */
export function validNpcState(state){
  if(state.npcs===undefined)return false;
  const n=state.npcs;
  if(!n||n.version!==NPC_STATE_VERSION||!n.records||typeof n.records!=='object'||Array.isArray(n.records)||Object.keys(n.records).length>1000)return false;
  for(const [id,r]of Object.entries(n.records)){
    if(!r||r.id!==id||!['standard','traveler'].includes(r.kind)||!Number.isInteger(r.level)||r.level<1||r.level>10||!Number.isSafeInteger(r.credits)||r.credits<0||r.credits>1e12||!Number.isSafeInteger(r.lastRefreshStep)||r.lastRefreshStep<0||r.lastRefreshStep>worldSteps(state)||typeof r.name!=='string'||r.name.length>80||r.relationship!=='friendly')return false;
    if(r.kind==='standard'){
      if(r.stockRule===undefined)r.stockRule='standard'; // Existing mixed shops become equipment shops.
      if(!SHOP_RULES.includes(r.stockRule)||!STATION_SHOPS[r.stockRule].profiles.some(p=>p.id===r.profileId))return false;
      if(!restoreLocation(r.home)||!/^n\d+$/.test(r.home.nodeId))return false;
      const homeSector=sectorFromMapId(r.home.mapId);
      if(!homeSector||id!==supplierId(state,homeSector,r.home.nodeId,r.stockRule))return false;
    }else if(!ADVENTURERS.some(p=>p.id===r.profileId)||!new RegExp(`^npc-${npcSeed(state)}-t(?:[0-9]|[1-3][0-9])$`).test(id)||r.home!==null)return false;
  }
  ensureNpcState(state);return true;
}

/** Scene policy is shared by every dialogue entry, including future wilderness scenes. */
export function getNpcInteractionPolicy(scene='station') {
  const knownScene=scene==='station'||scene==='wild';
  return {
    scene,
    protected:scene==='station',
    canTrade:knownScene,
    canRob:false,
    // Eligibility is metadata only. A future robbery mechanic must explicitly opt in.
    robberyEligible:scene==='wild',
    context:scene==='station'?'港口安全区 · 禁止敌对行动':scene==='wild'?'野外接触 · 尚未开放敌对交互':'无法在此场景与对方互动',
  };
}

export function getNpcActions(npc,{scene=npc?.scene||'station'}={}) {
  const policy=getNpcInteractionPolicy(scene);
  if(!npc||typeof npc.id!=='string')return [];
  return [
    ...(policy.canTrade?[{id:'trade',label:'看看你的货物',icon:'trade'}]:[]),
    ...(policy.canTrade?[{id:'chat',label:'聊聊近况',icon:'chat'}]:[]),
    {id:'leave',label:'结束对话',icon:'close'},
  ];
}

export function getNpcDialogue(npc,{scene=npc?.scene||'station',topic='greeting'}={}) {
  if(!npc)return null;
  const policy=getNpcInteractionPolicy(scene);
  const chatting=topic==='chat'||topic==='rumor';
  return {
    title:npc.name,
    topic:chatting?'rumor':'greeting',
    text:policy.canTrade?(chatting?npc.rumor:npc.greeting):'暂时无法与对方交谈。',
    context:policy.context,
    policy,
    actions:getNpcActions(npc,{scene}),
  };
}
