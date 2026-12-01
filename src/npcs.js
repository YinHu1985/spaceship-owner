/** Persistent NPC identities, travel clock and scene-aware dialogue entry points. */
import {getLocationInfo} from './campaign.js';

export const NPC_REFRESH_STEPS=12;
export const NPC_STATE_VERSION=1;
const SUPPLIERS = [
  {id:'sera',name:'塞拉·温恩',role:'轨道物资官',portrait:'vendor',accent:'#8bbfd3',bio:'经营经过港口检验的常规舰装，定期接收运输船送来的补给。',greeting:'欢迎靠港。我的清单里都是登记在册的舰装，品质从白色到蓝色。先检查你的货仓，我们可以一起结算差价。',rumor:'商店的货品按港口供货规则更新，最多到蓝色。想找更稀有的东西，可以和旁边刚返航的船长聊聊。'},
  {id:'orin',name:'奥林·凯',role:'联合补给站长',portrait:'vendor',accent:'#8bbfd3',bio:'熟悉每条补给航线，总会备好实用的武装与能源模块。',greeting:'船长，补给单已经到了。常规装备与驾驶核心都在货架上，你的闲置模块也可以折价交换。',rumor:'装进舰载格仓的模块才会工作。备用货仓只是仓库，再好的反应堆放在那里也不会多发一度电。'},
  {id:'naia',name:'奈雅·沃斯',role:'船员合作社理事',portrait:'vendor',accent:'#8bbfd3',bio:'替往来船员采购可靠舰装，白、绿、蓝色模块明码标价。',greeting:'合作社照常营业。白、绿、蓝色的常规货都有机会入库，挑好了我们再算总价。',rumor:'稀有度不是装配的全部。把电池放在光束炮旁边、让反应堆贴着电池，有限的格子也能多做不少事。'},
];

const ADVENTURERS = [
  {id:'ilan',name:'伊岚',role:'巡航商人',portrait:'pilot',accent:'#d7b47b',bio:'载着沿途收来的舰装，打算在下次跃迁前腾出货仓。',greeting:'正好，我要在起飞前清一清货仓。你带了什么？只要差价合适，咱们就交换。',rumor:'每次去新空间站我都先补满燃料。货仓可以慢慢装，航道上可没有随叫随到的补给船。'},
  {id:'rook',name:'罗克',role:'残骸拾荒者',portrait:'mechanic',accent:'#c39271',bio:'从废船深处拆出可用模块，手套上还留着焊接的痕迹。',greeting:'别看我这身灰，东西都还能用。找个你需要的，也许我正好想要你那件闲置装备。',rumor:'不规则模块别急着嫌弃。转一下角度，有时正好能填上舱里最难用的一块空隙。'},
  {id:'seph',name:'赛芙',role:'遗迹勘探员',portrait:'scout',accent:'#8fbbd9',bio:'刚从边境遗迹返航，偶尔会带回少见的精密设备。',greeting:'勘探船的货仓比想象中小。我带回了几件模块，看看有没有值得交换的。',rumor:'异常信号并不总是宝藏。有时那是诱饵；推进器和扫描仪会让你脱离追兵时多一点把握。'},
  {id:'aga',name:'阿迦',role:'独立护航飞手',portrait:'pilot',accent:'#80b6aa',bio:'长期护送民用船队，乐于交换适合长途战斗的舰装。',greeting:'护航任务结束了，我暂时用不上这些备用件。让我们看看双方的清单。',rumor:'护盾擅长吸收光束，装甲抵御实弹，近防则盯着导弹。遇到有特殊防御的指挥舰，混合火力通常更从容。'},
  {id:'talo',name:'塔洛',role:'星图测绘员',portrait:'scout',accent:'#afabd6',bio:'把未知航道画进星图，用多余装备换取下一趟航行的预算。',greeting:'我需要为下一次测绘筹备物资。你可以看看这些装备，我们按差价结算就好。',rumor:'地图上的线才是可用航路。两颗星看起来再近，没有连接也没法直接跃迁过去。'},
  {id:'vel',name:'维尔',role:'退役军械官',portrait:'mechanic',accent:'#a9b7c9',bio:'对每一件舰装都能说上几句，带着自己的备用零件箱。',greeting:'设备要先看用途，再看稀有度。我有一些备用舰装，合适的话就交换。',rumor:'更聪明的驾驶核心会选更好的航迹，但不会替你凭空增加护盾或火力。别把全部舱位都留给脑子。'},
  {id:'mira',name:'米娅',role:'回声研究员',portrait:'scout',accent:'#8bc4be',bio:'研究航道上的异常回波，随船设备时常需要更换。',greeting:'实验结束了，正好有几件闲置模块。你也有想换出去的东西吗？',rumor:'我研究回波时常把驾驶交给核心。不过，再聪明的核心也不会凭空造出能量，出发前记得检查电池和反应堆。'},
  {id:'ulo',name:'乌洛',role:'深空矿工',portrait:'mechanic',accent:'#ceab73',bio:'刚卸下一船矿石，带着淘换下来的工具与护航装备。',greeting:'矿舱已经清空，该整理装备了。有你用得上的就拿来谈谈，别让好东西一直躺在仓里。',rumor:'维修机器人在胜利结算后才维护船体。要扛住眼前的弹幕，还是得靠装甲、护盾和走位。'},
];

function hash(value) {
  let result=2166136261;
  for(const c of String(value)){result^=c.charCodeAt(0);result=Math.imul(result,16777619);}
  return result>>>0;
}

function randomFor(seed) {
  let value=hash(seed);
  return ()=>{
    value+=0x6D2B79F5;
    let next=value;
    next=Math.imul(next^(next>>>15),next|1);
    next^=next+Math.imul(next^(next>>>7),next|61);
    return ((next^(next>>>14))>>>0)/4294967296;
  };
}

const SURNAMES=['温恩','凯','沃斯','雷恩','索尔'];
const npcSeed=state=>hash(state.seed).toString(36);
export const npcStockKey=npc=>`npc:${typeof npc==='string'?npc:npc.id}`;
export function npcBaseCredits(npc){return Math.round((npc.kind==='standard'?18000:12000)*(1+(npc.level-1)*.6));}
function supplierId(state,sector,nodeId){return `npc-${npcSeed(state)}-s${sector}-${nodeId}`;}
function createRecord(state,id,profile,kind,level,home=null,index=0){
  return {id,profileId:profile.id,kind,level,relationship:'friendly',credits:npcBaseCredits({kind,level}),lastRefreshStep:state.npcs.steps,home,name:kind==='traveler'?`${profile.name}·${SURNAMES[Math.floor(index/ADVENTURERS.length)]}`:`${['艾琳','卡尔','莱娜','诺亚','赛拉','伊森','米娅','奥林','奈雅','罗恩','艾达','洛克','维拉','西恩','莉娅','尤恩'][hash(`${id}:name`)%16]}·${['温恩','凯','沃斯','雷恩','索尔','洛维','诺瓦','柯林','罗夏','伊利','沃德','森特','卡恩','菲恩','格雷','艾尔'][hash(`${id}:surname`)%16]}`};
}
/** Called by game creation, migration and travel, never by dialogue rendering. */
export function ensureNpcState(state){
  if(!state.npcs)state.npcs={version:NPC_STATE_VERSION,steps:0,records:{}};
  for(let i=0;i<40;i++){
    const id=`npc-${npcSeed(state)}-t${i}`;
    if(!Object.hasOwn(state.npcs.records,id))state.npcs.records[id]=createRecord(state,id,ADVENTURERS[i%ADVENTURERS.length],'traveler',1+i%10,null,i);
  }
  const maps={...(state.sectorMaps||{}),[state.sector]:state.map};
  for(const [sector,map]of Object.entries(maps))for(const node of map.nodes||[]){
    if(node.type!=='station')continue;
    const id=supplierId(state,sector,node.id);
    if(!Object.hasOwn(state.npcs.records,id)){
      const profile=SUPPLIERS[hash(`${state.seed}:${sector}:${node.id}:supplier`)%SUPPLIERS.length];
      state.npcs.records[id]=createRecord(state,id,profile,'standard',getLocationInfo({...state,sector:Number(sector),map},node).difficulty,{sector:Number(sector),nodeId:node.id});
    }
  }
  return state.npcs;
}
/** Only successful navigation consumes a turn, including a star gate crossing. */
export function advanceNpcTravel(state){
  ensureNpcState(state);state.npcs.steps++;
  for(const npc of Object.values(state.npcs.records))if(state.npcs.steps-npc.lastRefreshStep>=NPC_REFRESH_STEPS){
    npc.lastRefreshStep=state.npcs.steps; npc.credits=npcBaseCredits(npc);
    delete state.shops[npcStockKey(npc)];
  }
}
export function getNpcRecord(state,id){return state.npcs?.records?.[id]||null;}
function currentLocation(state){
  if(!state||state.encounter||!Number.isSafeInteger(state.day)||state.day<1||!Number.isSafeInteger(state.sector)||state.sector<1)return null;
  return state.map?.nodes?.find(n=>n.id===state.map.currentId)||null;
}
function projectNpc(state,npc,node){
  const profiles=npc.kind==='standard'?SUPPLIERS:ADVENTURERS,profile=profiles.find(p=>p.id===npc.profileId)||profiles[0];
  return {...profile,id:npc.id,name:npc.name,profileId:npc.profileId,kind:npc.kind,stockRule:npc.kind==='standard'?'standard':'adventurer',scene:node.type==='station'?'station':'wild',locationId:node.id,locationName:node.name,availableDay:state.day,credits:npc.credits,relationship:npc.relationship,refreshInSteps:Math.max(0,NPC_REFRESH_STEPS-(state.npcs.steps-npc.lastRefreshStep)),stockLabel:npc.kind==='standard'?'港口供货 · 白 / 绿 / 蓝':'远航货源 · 偶见紫色 / 极少橙色'};
}
/** Weighted sampling is deterministic per visit; reads never reroll or mutate NPCs. */
export function getCommercialNpcs(state){
  const node=currentLocation(state);if(!node||!state.npcs)return [];
  const random=randomFor(`${state.seed}:${state.sector}:${node.id}:${state.npcs.steps}:visitors`),difficulty=getLocationInfo(state,node).difficulty;
  const records=Object.values(state.npcs.records),visitors=records.filter(n=>n.kind==='traveler');
  const count=node.type==='station'?4:random()<.5?0:random()<.7?1:2;
  const chosen=[];
  for(let i=0;i<count&&visitors.length;i++){
    const weights=visitors.map(n=>.025+Math.exp(-Math.abs(n.level-difficulty)*.85));
    let roll=random()*weights.reduce((sum,w)=>sum+w,0),index=weights.length-1;
    for(let j=0;j<weights.length;j++){roll-=weights[j];if(roll<=0){index=j;break;}}
    chosen.push(visitors.splice(index,1)[0]);
  }
  const supplier=node.type==='station'?getNpcRecord(state,supplierId(state,state.sector,node.id)):null;
  return [...(supplier?[supplier]:[]),...chosen].map(npc=>projectNpc(state,npc,node));
}
export function getNpc(state,npcId){
  if(typeof npcId!=='string')return null;
  return getCommercialNpcs(state).find(npc=>npc.id===npcId)||null;
}
/** Strict validation protects persistent funds and the travel-only refresh clock. */
export function validNpcState(state){
  if(state.npcs===undefined)return false;
  const n=state.npcs;
  if(!n||n.version!==NPC_STATE_VERSION||!Number.isSafeInteger(n.steps)||n.steps<0||n.steps>state.day-1||!n.records||typeof n.records!=='object'||Array.isArray(n.records)||Object.keys(n.records).length>1000)return false;
  for(const [id,r]of Object.entries(n.records)){
    if(!r||r.id!==id||!/^npc-[a-z0-9]+-(?:t\d+|s\d+-n\d+)$/.test(id)||!['standard','traveler'].includes(r.kind)||!Number.isInteger(r.level)||r.level<1||r.level>10||!Number.isSafeInteger(r.credits)||r.credits<0||r.credits>1e12||!Number.isSafeInteger(r.lastRefreshStep)||r.lastRefreshStep<0||r.lastRefreshStep>n.steps||typeof r.name!=='string'||r.name.length>80||r.relationship!=='friendly')return false;
    const profiles=r.kind==='standard'?SUPPLIERS:ADVENTURERS;if(!profiles.some(p=>p.id===r.profileId))return false;
    if(r.kind==='standard'&&(!r.home||!Number.isInteger(r.home.sector)||r.home.sector<1||!/^n\d+$/.test(r.home.nodeId)||id!==supplierId(state,r.home.sector,r.home.nodeId)))return false;
    if(r.kind==='traveler'&&(!new RegExp(`^npc-${npcSeed(state)}-t(?:[0-9]|[1-3][0-9])$`).test(id)||r.home!==null))return false;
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
