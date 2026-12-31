import { getCampaignRules } from '../../campaign.js';
import { getOfficer } from '../../officers.js';
import { HULL_TYPES } from '../../hull-types.js';
import { getCampaignPressureInfo, REPULSE_STEPS } from '../../campaign-pressure.js';
import { speaker } from './officer.js';

function portAdvice(state) {
  const start=state.campaign.config.start;
  if(state.day===1&&start==='mobilize')
    return '舰长，动员款已到账。先去「商店街」添置武器，再到「船坞」装好。在港里整备不耽误航程。';
  if(state.day===1&&start==='salvage')
    return '舰长，咱们手头有点紧。先接一单顺路的「港口委托」，再去附近的残骸区打捞。';
  return '舰长，我们已经入港。去「商店街」补几件装备，或到「港口委托」接一单赚路费。';
}

// Resolve the flagship when the lesson opens. Previewing a hull never changes the speaker.
export function tutorialScript(state,topic,context={}) {
  const officer=getOfficer(state.ship.hullType);
  const lesson=(title,...texts)=>({
    title,source:'副官教程',speaker:speaker(officer),lines:texts.map(text=>({text})),
  });
  switch(topic) {
    case 'port':return lesson('第一次出港',portAdvice(state),
      '准备好了，点星港上方的「出港」。我会把航行地图调出来。');
    case 'shop':return lesson('商店街',
      '点店主头像，选「看看你的货物」。装备商能补齐舰装，货物商手里有当地特产。',
      '想赚差价？打开顶栏的「航行日志」，点「行情」比比各港的回收价，再决定带什么货。');
    case 'market':return lesson('自由集市',
      '这里的冒险者各有一舱货，偶尔还能淘到紫装和橙装。同名装备也要比一比词条。',
      '点头像就能看货。要是有好几位冒险者在港，交易页里点「下一位」就能换人。');
    case 'yard':return lesson('船坞',
      '出港前先让我查查船体。点「一键全修」连待命舰也能一起修好。',
      '打算添一艘僚舰？打开「编队与购舰」，就能查到还缺多少舰型零件。');
    case 'arena':return lesson('竞技场',
      '这里是旗舰单挑，正好试试配装。点对手能看他的火力和防护，选好驾驶模式再开打。',
      '常规赛开场就收门票。打满 90 秒还没分胜负，就比剩余船体比例，护盾不算。');
    case 'arenaAfter':return lesson('模拟赛复盘',
      '模拟战里的损伤已经清除了。点「查看战斗统计」，我们能看出哪门炮打得准，哪门一直在等电。');
    case 'map':return lesson('规划航线',
      '点一个目的地，我会标出最短航线。先看沿途风险，再点「启程前往」或「自动航行」。',
      '每航行一格需要一周。途中想停下，就点「取消航行」，我们会飞完当前这一段。');
    case 'station':return lesson('进入星港',
      '我们到了港外。点当前位置旁的「进入星港」，才能维修、升级和调整出战名单。进出港不消耗航行时间。');
    case 'salvage':return lesson('打捞残骸',
      '放大镜表示一次性调查，金色矿晶表示可重复采集的资源。抵达后点「调查」或「采集」，路过不会自动打捞。',
      '打捞不消耗航行时间。先给货仓留几个空格，省得好东西带不走。');
    case 'anomaly':return lesson('异常信号',
      '信标可能是圈套。调查或采集之前，先检查武器和护盾。遇到选项时，记得先看代价。');
    case 'combat':return lesson('敌对巡逻区',
      '敌对巡逻舰队会主动拦截。打完留意放大镜和金色矿晶，别错过调查或采集的机会。');
    case 'gate':return lesson('星门跃迁',
      '不用清完本区就能跃迁。看清星门通往哪个星区，再手动跃迁，单程需要一周。');
    case 'battleBefore':return lesson('首次迎战',
      '先看敌方防护，点「调整配装」换武器。关掉舱室就回到这里，选好自动或手动驾驶再迎战。',
      `手动时拖动战场或用方向键躲开金色菱形重炮弹。点能力按钮或按空格，就能发动「${HULL_TYPES[officer.hullType].abilityName}」。`);
    case 'battleAfter':return context.victory
      ?lesson('战后清点',
        '我们赢了。点「查看战斗统计」，能看到每门武器打出的实际伤害和耗电。',
        state.pendingLoot?.length?'信用点已经到账。接下来要把想带走的战利品装入货仓。':'本次没有待入仓的物品。出发前先看看船体，受损严重就回港维修。')
      :lesson('救援返航',
        '舰长，装备还在。救援后船体只恢复到 55%，下次交战前尽量先入港维修。',
        '打开「查看战斗统计」，找出伤我们最重的攻击，再决定补装甲、护盾还是防空。');
    case 'retreat':return lesson('脱离战斗',
      '我们脱离了战斗，这一仗没有战利品。出发前先看船体，伤得重就找一座开放的星港维修。');
    case 'invasion':{
      const pressure=getCampaignPressureInfo(state);
      if(!pressure.enabled)return null;
      return lesson('边境通信中断',officer.lines.warning,
        `红色叹号表示下周就会失守，黄色叹号是预警。淡红区域已有 ${pressure.difficulty} 级守军，后续会升到 10 级。`,
        `${state.campaign.config.mode==='single'?'敌军正从起点向外扩散':'敌军会从入口向出口推进'}，${pressure.intervalSteps===1?'每周':`每 ${pressure.intervalSteps} 周`}推进一批。${pressure.restSteps?`每三批休整 ${pressure.restSteps} 周，趁那时绕路补给。`:'先看清航线上的失守倒计时。'}`);
    }
    case 'occupation':return lesson('突破封锁',
      '占领军封锁了航路。留意炮阵横向移动的缺口，穿过去，集中火力击沉指挥舰。',
      `打赢后可以使用当地服务，还能让入侵暂停 ${REPULSE_STEPS} 周。这期间穿过沦陷区也不会被拦截。撤离没有这个机会。`);
    case 'trade':return lesson('确认交易',
      '点击或拖动物品放进交换区，再点一次就能撤回。想卖已装的装备，先把它卸入货仓。',
      '买卖可以一起结算，只付差价。确认前看一眼双方的余额和货仓空间。');
    case 'hangar':return lesson('装配舰船',
      '货仓里的装备只是备用。把它拖到主格仓并启用，才能发挥作用。放不下就试试旋转按钮或按 R。',
      '遇到相邻加成，把受益的装备贴边摆好，再看属性变化。');
    case 'fleet':return lesson('安排护航',
      '入港后，可以把待命舰拖到九宫格的空位，最多带两艘僚舰。上方朝敌，拖动出战舰就能换位。',
      '想让护卫舰替我们挡弹，就把它放在前排，选「前卫掩护」。它会照应后方同列和相邻列的舰船。');
    case 'upgrade':return lesson('舰体升级',
      '入港后先选好船。用信用点和本型零件加固结构，或升级导航来提高逃离概率。扩容只花信用点。',
      '把战斗和调查中攒下的运行日志交给这艘船的 AI，她就能学会更好地使用自己的舰型能力。每艘船要单独训练。');
    case 'refit':return lesson('装备改造',
      '从货仓里挑一件带词条的装备。重铸只重抽选中词条的数值，可能变低，品质会保留。',
      '不打算用的装备可以拆成材料。拆解无法撤销，先确认选中的是哪一件。');
    case 'gateBounty':return lesson('星门悬赏',
      '悬赏首领的难度固定。先接单，星图上就会标记目标。击破后回到发布星门领赏，未接单击破无法补领。');
    case 'contracts':return lesson('港口委托',
      '可以同时接多单，点顶栏「航行日志」查看任务。个人声望越高，港口就越常发布高难度、高报酬的委托。',
      '护送勘测员时，到指定地点要点「开始勘测」，普通「调查」不算。');
    case 'loot':return lesson('整理暂存区',
      '点「全部自动放入」，原料和零件会进入专用收纳，其他物品放入普通货仓。也可逐件选择去处。装不下的会留在暂存区。',
      '确认丢弃后，暂存区里剩下的物品就找不回来了。想保留的记得先装进货仓。');
    case 'sectors':
      if(getCampaignRules(state).difficulty==='local')return lesson('星区总览',state.campaign.config.mode==='single'
        ?'这趟航程只有一个星区。敌军强度由当地部队决定，出发前可以先查看航线情报。'
        :'各星区由星门双向连接。点选星区能查看相邻航路，舰船会留在原地。找到星门后，记得手动跃迁。');
      return lesson('星区总览',state.campaign.config.mode==='single'
      ?'这趟航程只有一个星区，离起点越远，敌人越强。我建议先在附近收集装备，再向远处探索。'
      :'点选星区可以比较难度和收益，舰船会留在原地。要去相邻星区，先抵达本区的星门，再手动跃迁。');
    default:return null;
  }
}
