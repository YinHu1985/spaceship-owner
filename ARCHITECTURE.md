# 架构与移植边界

游戏规则可以在没有网页、Canvas、声音或浏览器存储的环境中运行。状态用普通对象表达，模块按业务职责划分；浏览器负责输入、显示、计时和持久化。当前保留原生 ES modules，不增加框架或运行时依赖。

本文描述当前实现。AI 入侵模式的适配情况、开放世界规则和分阶段验收场景见[开放世界与共享航程规则](docs/OPEN-WORLD.md)。

```mermaid
flowchart TD
  Entry[main.js / browser-entry] --> Host[UI 组合根 application.js]
  Host --> Controllers[页面控制器 / 用户动作]
  Controllers --> Domain[航程 / 装配 / NPC / 交易 / 改造]
  Host --> Views[只读页面 / 弹窗视图]
  Controllers --> Views
  Views --> Domain
  Host --> Storage[存储适配器]
  Storage --> Validation[存档验证与归一化]
  Host --> Adapter[战斗浏览器适配器]
  Adapter --> Simulation[固定步长战斗模拟]
  Adapter --> Render[Canvas 绘制 / 音效]
  Simulation --> Rules[装备属性 / 伤害 / AI / 场景数据]
  Domain --> Rules
  Validation --> Domain
```

箭头表示依赖方向。规则层不能反向导入界面、绘图、音频、平台存储或兼容入口；视图只能读取输入和领域查询，不依赖控制器、应用状态所有者或浏览器适配器。`tests/architecture.test.js` 检查传递依赖、循环依赖，以及 UI 模块导入时不得访问浏览器或启动监听/计时的边界。

## 模块职责

型号、基础属性和价格见[装备目录](EQUIPMENT.md)。[装备设计](docs/EQUIPMENT-DESIGN.md)记录词条上限、弹道和装配取舍。[敌方舰装与难度](docs/ENEMIES.md)记录敌舰预设、部件回收和竞技场平衡样本。

| 层次 | 模块 | 所负责的规则或能力 |
| --- | --- | --- |
| 定义 | `catalog`、`weapon-models`、`system-models`、`refit-data`、`weapon-profiles` | 型号与占格、基础弹道、词条池、挂件兼容性与强化参数 |
| 实例 | `affixes`、`neighbor-affixes`、`equipment`、`item-instances`、`equipment-migration` | 词条抽取与校验、邻接支援、实例属性和品质、物品 ID 分配、旧档型号迁移 |
| 舱室 | `cargo`、`ship-layout`、`ship-stats`、`inventory` | 形状与空间计算、装配属性、放置/领取/暂存/运行模式命令 |
| 单舰整备 | `ship-management` | 按舰船 ID 查询装配和提交命令，协调指定舰船主仓与共享货仓的物品归属 |
| 舰队 | `ship-config`、`ship-identity`、`shipyard`、`fleet`、`fleet-rules`、`fleet-formation`、`fleet-save` | 舱格、身份、编队、阵型战术、回收、维修、单舰升级与存档校验 |
| 贸易 | `npcs`、`commerce` | 全局 NPC 生命周期、补货、库存、价格与交易结算 |
| 改造 | `refit` | 词条重铸、提升品质、超限改装的预览与扣费、拆解回收 |
| 航程 | `campaign`、`world-clock`、`voyage` | 规则集、世界周次、航行、遭遇与战斗收益 |
| 地图 | `world`、`world-links`、`celestial-data` | 星图生成、跨区连接、位置解析与天体分类 |
| 难度 | `difficulty`、`encounter-state` | 计算敌方强度和奖励等级，创建遭遇并在读档时复核 |
| 阵营与部队 | `factions`、`troops`、`contacts` | 声望与控制权、部队名册和刷新、抵达预报与拦截 |
| 委托与悬赏 | `contracts`、`reputation`、`fixed-targets` | 个人声望、难度匹配、固定首领、期限和结算历史 |
| 城市事件 | `events`、`visit-events`、`event-catalog` | 事件筛选、阵营声望变化和任务邀请 |
| 临时星区 | `instances`、`instance-layouts`、`world-links` | 主题与航路、存续、时钟、返航点和存档校验 |
| 情报与休息 | `intel`、`inn` | 可见性、NPC 限时传闻、星港休息与风险预警 |
| 主线压力 | `campaign-pressure`、`campaign-operations` | 纯函数计算侵攻时刻与服务权限，命令处理占领遭遇、单次停靠许可、撤离和安全救援 |
| 地点与奖励 | `location-profiles`、`loot-rules` | 站型供需、商品用途、野外产出倾向，以及独立种子驱动的统一奖励抽取 |
| 战斗规则 | `combat-simulation`、`combat-power`、`combat-point-defense`、`combat-damage`、`autopilot`、`enemy-types`、`battle-environment-data`、`combat-world` | 固定步长模拟、供电与耗能、逐炮拦截、独立伤害、AI、敌舰/地表、世界尺寸 |
| 开火与弹道 | `weapon-modifiers`、`combat-attachments`、`combat-volley`、`combat-ballistics`、`combat-ripple`、`combat-pulses` | 共边挂件、整轮发射、预热与连发、扫掠碰撞、脉冲持续区 |
| 敌舰 | `enemy-loadouts`、`boss-parts`、`combat-bosses`、`combat-survival` | 军用配装、部件绑定与独立回收表、首领行动与生存战 |
| 竞技场 | `arena`、`arena-roster`、`arena-combat` | 真实配装名册、一次性门票与奖金结算、双方在各自坐标系下同步运行同一套舰船战斗规则 |
| 存档 | `save-state`、`platform/save-storage` | 平台无关验证，以及宿主提供的存储接口 |
| 页面视图 | `ui/views/*`、`ui/view-helpers`、`ui/map-display` | 显式接收数据，生成页面、弹窗、地图与通用控件 HTML |
| 展示组件 | `*-ui`、`*-art`、`item-presentation`、`slot-grid` 等 | 共用图形、中文展示标签、格仓与物品名称 |
| 界面控制 | `ui/controllers/*`、`ui/actions/*`、`ui/action-router` | 各功能交互、页面局部刷新、领域命令调用与动作分发 |
| 界面状态 | `ui/session`、`ui/model` | 当前航程所有权、收入快照与持久化；独立的临时 UI 状态 |
| 界面宿主 | `ui/services/*`、`ui/lifecycle` | 弹窗焦点/禁用区域、通知与事件订阅的生命周期 |
| 应用集成 | `ui/application`、`ui/browser-entry`、`main` | 依赖组合、挂载/销毁、浏览器服务创建及启动 |
| 浏览器能力 | `platform/browser-files`、`combat`、`combat-renderer`、`audio` 等 | 文件导入/下载、画质偏好、战斗输入/帧循环、画面与声音 |

表中省略 `.js`。`domain.js` 提供航程与舰船操作的公共导出；改造、NPC 查询和战斗各自有独立模块入口。`game.js` 仅保留旧 API 的兼容导出，包括旧浏览器存档函数；新客户端应直接使用领域模块及自己的平台适配器。领域模块之间直接引用具体模块，不经过这些聚合入口。

## 界面数据流与生命周期

`main.js` 只启动应用。`ui/browser-entry.js` 获取浏览器存储并创建文件、音频、地图偏好等服务，再注入 `createGameApplication(...)`。`ui/application.js` 是组合根，连接各模块并负责页面装配，不保存拖拽、地图相机或战斗运行时的内部细节。

- `session` 持有当前 `GameState`，提供 `getState`、`replace`、`accept` 和 `persist`。成功操作的收入记录与保存统一经过这一层。它只依赖注入的存储接口，不读取 DOM 或全局存储。
- `model` 创建临时 UI 状态，如当前页面、选中物品、交易待选项、地图视图和弹窗。控制器通过 `getState` / `getUI` 获取当前对象，导入或新建航程后不会继续引用旧航程。
- `views` 以 `{state, ui, stats, ...}` 等显式参数渲染，不查询 DOM，也不修改领域或 UI 输入。地图偏好传普通值，飞行模式传布尔值，不把服务或整个应用上下文传给视图。SVG 渐变 ID 可以在渲染间变化，以避免同页冲突。
- `controllers` 各自拥有库存拖拽、地图导航、战斗 HUD、菜单、图鉴或弹窗流程。`actions` 按功能登记 `data-action` 的处理函数；共享输入控制器将点击、键盘和设置事件送至对应功能。
- 控制器调用领域命令后，通过注入的 `act` / `persist`、`render`、`notify` 或弹窗宿主表达结果。收入、遭遇和待入仓物品的显示顺序由应用和弹窗控制器维护，视图不擅自消费待处理数据。

页面壳、页面内容和弹窗正文是独立视图。`ui/views/pages.js` 管理页面渲染登记；新增页面应登记渲染函数及需要的控制器/动作，不再向入口文件追加分支。`ui/services/modal-host.js` 只管理弹窗 DOM、焦点回退和背景 `inert`，不决定“领取、放弃、迎战”等游戏流程。

### 剧情对话

`app.playStory(script, onEnd)` 可以在任意场景播放对话。控制器使用独立的 `#story-root` 原生对话框进入浏览器顶层，保留底层页面和已有弹窗。播放时停止自动航行，暂时暂停正在进行的战斗。若已有剧情正在播放，调用返回 `false`。结束时回调收到 `{skipped, choices}`，其中每条选择记录为 `{line, choice}`，索引均从 0 开始。

- 剧本包含 `lines` 数组，可指定 `title`、`source` 与默认 `speaker`。说话人使用 `{id, name, role, color, portrait}`。每句提供纯文本 `text`，可覆盖 `speaker` 或设为 `null` 表示旁白。
- 单句的 `portrait` 可以换立绘，`expression` 和 `pose` 会写到画面数据属性，`illustration` 可附加独立插图。当前副官沿用已有立绘。
- 默认按顺序播放，`next` 可指定行号，`null` 表示结束。`choices` 中每项为 `{label, next}`。选项默认必须回答，设置行级 `optional: true` 后才允许跳过，跳过时沿该行的 `next` 继续。副官通讯脚本见 `ui/views/officer.js`。

副官教程由 `ui/controllers/tutorial-controller.js` 调度，`ui/views/tutorial.js` 按当前旗舰生成台词。每段使用 `campaign.storyFlags` 中的 `tutorial:<主题>` 记录首次播放，随航程存档。浏览器单独保存 `frontier-tutorials` 开关。首次进入页面或弹窗时，等同一轮界面更新完成再检查当前场景，避免覆盖事件选择、把途中经过的节点当成停靠，或把结算前短暂出现的待收取物品当成最终界面。

开局和星港教程共用一次播放，单句的 `source` 和 `title` 可切换章节。首次入侵启用教程时直接播放副官警报，播放结束或跳过后继续处理遭遇。战后由实际结算结果触发教程，重开战报不触发。

### 航程规则与世界时间

`getCampaignRules(state)` 从航程配置解析玩法、星区连接、基础难度、剧情目标和危机启动方式。`mode` 只表示单区或多区。省略 `ruleset` 时使用 `invasion`，关闭推进仍保留静默中枢。开放世界使用 `ruleset: 'open'`，末区没有中枢。所有开放世界开局方案默认使用 `pressure.preset: 'off'`，玩家主动唤醒入侵的入口也保持关闭。底层测试可显式设置其他推进预设，通过 `activateInvasion(state)` 验证剧情时钟从触发当周开始。该接口无法启动已关闭的时钟，也无法重置已启动的时钟。

`OPEN_WORLD_LAYOUT` 预设四个环形互联星区。第一星区使用 `sectorSize`（可选规模由 `OPEN_CHART_SIZES` 定义，默认 80，最大 200），其余使用 `smallSectorSize`（默认 30）。通过 `getSectorSize(sector,source)` 读取当前星区的规模。旧配置显式指定了 `sectorCount` 且没有 `smallSectorSize` 时，继续按统一大小生成尚未进入的星区，已生成的地图沿用存档。

`getChartShape(sector,source)` 按星区的实际规模读取 `chartShape`。小于 50 个地点时固定为 `disk`。大星区共用本航程在 `CHART_SHAPES` 中选定的形状，默认圆盘。保留紧凑图的起步航路，其余星区由 `chart-layout.js` 生成坐标和双向航路。圆环预置闭环，悬臂在中心汇合，每道间隙再连一条捷径。臂编号只用于生成航路和星门绕行路线。实际形状随星图保存，供扫描、领地与入侵边界渲染使用。区际星门仍由 `world-links.js` 决定。

`generateWorld` 在星门和剧情目标就位后，统一使用 `system-names.js` 为两种玩法的普通星系分配中文星座名和字母。星门连接由 `targetSector` 表示，只有起始港和最终目标保留专名。名称按航程种子、星区规模和地点编号确定，独立于生成顺序。紧凑图为额外返程门预留一个编号，大小星区按各自规模累计偏移。

`state.day` 是唯一递增的世界周次，从 1 开始。航行、跃迁和救援各推进一周，统一由 `advanceWorldTime` 处理。每周更新补货和停靠许可，救援按新周次选择开放港口。交易、调查、备战和战斗本身不推进时钟。界面与入侵推演使用 `worldSteps(state)` 查询已过周数，预报参数 `steps` 是预计抵达时的累计值。失守期限以 `startedAt` 加上宽限、批次间隔、休整和已获延缓计算。

原 NPC 存档版本 1 中的 `npcs.steps` 不含历史救援。读档时将 `day - 1 - npcs.steps` 存为固定偏移 `campaign.legacyRescueWeeks`，移除旧计数并升级到 NPC 版本 2。新档的偏移为零。这样保留原有活动日期、商人库存、委托周期和入侵期限，之后各项计时一起前进。

`world-links.js` 从同一连接表生成星门、星区总览、任务下一跳和救援距离。位置用 `{mapId, nodeId}` 表示。常驻图标识形如 `sector:2`，`resolveLocation` 只查已存在的星图。`setCurrentLocation` 在常驻星区维护当前图与 `sectorMaps[sector]` 的共享引用，进入副本时只切换当前图。旧撤回点、停靠许可和商人驻地在读档时补齐地图标识。

`getLocationInfo` 提供地区基础等级和经济倍率，`getBattleDifficulty` 分别计算敌军和奖励等级。难度规则可以指定固定或随机基数、参与计算的因子及权重、上下限。AI 入侵的常规战使用地区等级，封锁战使用前线进度。遭遇锁定战斗与奖励依据，读档按地图、时钟和来源复核，战斗结算使用该次遭遇的倍率。

### 阵营与驻留部队

`factions.js` 分开记录玩家对各阵营的声望、阵营之间的预设关系、地点的原始归属 `ownerId` 和常驻控制方 `controllerId`。封锁期间，`getArrivalInfo(state,node).territory` 将控制方显示为失控 AI。通行许可只改变拦截和服务权限，解除封锁后自动恢复原有控制。外交命令为 `changeFactionStanding(state,id,delta)` 和 `setTerritoryControl(state,node,id)`，交战中不能变更。NPC 个人关系单独保存。

`isLocationServiceAvailable(state,service)` 先检查遭遇、封锁与通行，再检查当前地点可选的 `closedServices`。可单独关闭 `repair`、`trade`、`yard`、`contracts` 和 `gate`。默认均开放，摆脱普通巡逻后能使用城市服务。各命令仍检查停靠位置、待领取物品等原有条件。

没有 `node.troops` 的地点按原有 `patrolMode`、`cleared` 和 `lastActivityDay` 投影一支普通巡逻。空数组表示明确无驻军。在新地图生成或剧情部署时可调用 `configureTroops(node,definitions,state)` 替换名册。以下示例包含继承控制方的巡逻、限次海盗和剧情守卫。

```js
configureTroops(node, [
  {id:'local', factionId:'controller', priority:10, respawn:5},
  {id:'raiders', factionId:'pirates', template:'pirates', initialChance:0.25,
    respawn:[8,12], limit:3, difficultyRule:{enemy:{base:2,weights:{weeks:1/24},max:6}}},
  {id:'vault', factionId:'ai', template:'guard', trigger:'story', requiresFlag:'story:vault',
    respawn:null, difficultyRule:{enemy:{base:9},reward:{base:6}}},
], state);
```

部署和战胜时确定 `spawnedDay`，初次未出现的周期部队经过一个间隔再出现，一次性部队则缺席。已耗尽的部队没有下一次出场日期。每支部队分别保存击败次数和上次击败日期。实力、剧情阶段、胜场等会变化的难度因子按需保存在 `contactInputs`，逃离、战败、换装和读档沿用首次接触时的值。部队被击败后才清除该记录。实力仅取旗舰火力和防护，剧情阶段计入以 `story:` 开头的已达成标记。

`getArrivalInfo(state,node,{day,sector})` 给出该周的控制方、驻军、占领、首个拦截者和途中恢复预警。星图、自动航行和抵达共用此查询。星门出口由 `getGateArrivalInfo(state,gate,hops)` 再加一周，未访问地图只作预览。优先处理最终目标或封锁，普通部队按优先级从高到低逐支拦截，同优先级沿用配置顺序。剧情专属敌军只能由 `triggerStoryEncounter(state,troopId)` 触发。

遭遇保存 `source`、`troopId`、`factionId` 和 `template`。来源包括 `patrol`、`occupation`、`investigation`、`story`、`final`。读档按地点、在场部队、敌对关系及已有封锁状态复核，旧档补全身份。连战时将航线终点移交下一场备战，已得物品留在暂存区，结束后统一整理。逃离普通巡逻可留在当地，逃离封锁会撤回上一地点，二者都不消耗驻军。

### 委托、声望与航行日志

两种模式共用 `reputation.js` 和港口委托。`campaign.reputation` 独立保存 0～100 点个人声望，新航程和缺少该字段的旧档取 10 点。`getReputation` 从 1 级开始每 10 点升一级，最高 10 级。`assignmentLevel` 为普通委托分配同级或相邻难度。接单时保存匹配等级 `rank`、难度 `difficulty` 和报酬，后续声望改变不重算已接任务。缺少等级的旧单沿用原有路线和计费规则。

`contracts.js` 使用星区、发布地点、周期和类型标识每份普通委托。`state.contracts` 版本 2 分别记录当期已接编号 `taken`、进行中的 `active` 和已结算的 `history`。换单只更新 `taken`。运输按 `parcelId` 管理实体，急购在交付时重新选择可用的自有物品。基地勘探 `mission` 和巢穴清剿 `hunt` 分别通过 `instanceId` 定位独立副本。

`CONTRACT_TERMS` 配置期限与发布方声望。`reputationTerms` 独立计算个人声望，普通单按难度相对 `rank` 的高低奖励 2、3 或 4 点，失败扣 5 点。每周先处理副本关闭，再用 `checkContractFailures` 检查任务，世界周超过截止周才算超时。`failHunt` 只处理对应副本指定目标的战败。交付、放弃和失败均由 `settle` 结算一次，历史分开记录阵营变化 `delta` 和个人变化 `reputationDelta`。航线预报通过 `projectContractStandings` 预测超时导致的阵营拦截，保持真实进度不变。

两种模式共用 `event-catalog.js` 的阵营事件。进店或对话时按设施、控制方、发布方和阵营声望筛选，选择时复核成本、声望上下限和委托。勘探邀请经 `acceptContract` 接取同一份委托，直接的阵营声望选项经 `changeFactionStanding` 结算。

`ui/views/voyage-log.js` 和 `ui/views/contracts.js` 绘制日志和任务详情。「航行日志」→「行情」复用 `ui/views/market-report.js` 的商路报价。交易时优先展示已选货物，星港的当地供需面板仍直接显示本港价格。`ui/actions/contract-actions.js` 集中处理日志切页、目标定位、交付、勘测和放弃。只读查询不承担任务结算。任务历史独立于 30 条近期记录，交易页面打开日志不清空待选物品。

### 开放世界的固定首领

`fixed-targets.js` 的 `placeGateTargets` 只在生成开放世界常驻图时运行，按可绕行性选取战斗地点。星门用 `wardenId` 指向本图内的一支一次性驻军 `warden`。默认主区两名、小区各一名，难度依次为 6～10 级。`validateGateTargets` 校验关联、阵营、难度和刷新限制，加载旧图不补放目标。10 级归零者使用关底模型和战斗流程，遭遇来源仍为普通驻军，不设置 `finalBoss`，不触发主线通关。

星门悬赏 `bounty` 使用固定周期 0 和接单序号 `attempt`。接取后才给目标设置 `alwaysVisible`，结算或放弃时移除。目标存活时，放弃后可重新接取，旧序号随即失效。战败和逃离不结束悬赏。击破后只有仍持有该单的玩家能回发布星门领取一次赏金、7 点个人声望和 8 点阵营声望。放弃不扣声望。未接单击破或放弃后未重接就击破，均不能补领。战斗掉落独立结算。

### 临时星区的生命周期

`state.instances.records` 按全局递增的 `instance:编号` 保存地图。实例保留常驻入口、返航坐标、关联任务、生成种子、轮次、地图、时钟和期限。当前在副本内时 `state.sector` 保留所属常驻区编号，`state.map` 引用实例地图。读档时 `validateInstances` 复核入口、地图拓扑与时钟，并恢复共享引用。常驻商人、占领战、星门和主线目标不在临时图生成。

- `INSTANCE_KINDS` 设置 `clock`、`reentrant`、`duration`、`refresh`，单次创建可覆盖。仅开放世界的新常驻区由 `seedEntrances` 放置自然遗迹与虫洞，避开固定首领。两种模式均可通过接单创建 `kind: 'mission'` 的副本，以 `hunt` 区分清剿与勘探，守军采用委托难度。
- `instance-layouts.js` 为遗迹、虫洞、任务副本各提供三个主题，定义节点、航路、守军和战利品。生成时按种子与轮次选布局，`n0` 为撤离点，任务地图的 `n5` 为勘测点或清剿目标。版本 2 实例读取已保存的 `map.layoutId`，校验对应拓扑。版本 1 的七点地图保持原貌，直到按计划刷新才升级。
- `advanceWorldTime` 在实例内累计 `localWeeks`。本地时钟不修改世界周、商人、任务和其他实例。世界时钟逐周结算，`tickInstances` 优先处理关闭。刷新默认重建整张临时地图，探索中暂缓，到撤离时合并错过的周期。
- 外部剧情通过领域接口 `closeInstance` 关闭入口并检查任务。人在图内时先标记关闭，结束当前航段，仍可处理战斗和战利品。`leaveInstance` 或战败救援调用 `detachInstance` 返回常驻图后再释放或刷新地图。进出地图清除旧导航选择。

### 开放世界的情报与战斗

`assignMarketLevels` 为开放世界大星区的各港口分别指定 `marketLevel`，用于店主等级和来访商人的抽取权重。高等级港口分散在各区，补货时不会随战力增长。省略该字段时沿用区域难度。

`intel.js` 统一星图、市场、委托和日志的可见性。两种模式的常驻地图公开星体、星名与航路。`publicLandmark` 标出星港和星门，星门可按航向定位。`getChartRules` 分别读取全探索和战争迷雾。前者决定 `isKnownLocation` 是否跳过到访要求，后者决定 `isLiveLocation` 是否检查地图和扫描跳数。两者都满足才能展示完整地点详情。`getIntelSource` 返回的 `scan` 不代表到访。副本提供完整局部地图。

航路传闻仅在开放世界生成。玩家选择「聊聊近况」时，`openNpcDialogue` 优先处理对话事件，再由 `hearRumor` 检查当前联系人。每周按航程种子、星图和港口确定一名消息来源，最多记录一条传闻。传闻沿用 `campaign.rumors` 存档字段，保留 `RUMOR_WEEKS` 周，不会解锁地点详情。

`template` 决定作战种类，`factionId` 决定敌友。机械单位沿用原有舰装，`combat-wildlife.js` 负责掠影鳐、潮脊巨兽、游离晶簇和虹裂晶核的移动与攻击。`flight-stage` 根据战斗时间和蓄力阶段投影生物与晶体模型，`wildlife-art.js` 叠加攻击提示和破碎效果。预警、自动驾驶与伤害判定共用战斗状态。具体规则见[敌人与战斗](docs/ENEMIES.md)。

### 入港、航行与页面返回

`state.docked` 随航程存档。新航程和安全港救援默认入港，航行、跃迁和港外应急避难保持出港状态。旧存档缺少该字段时，`validateState` 仅在当前空间站可进入时补为 `true`。`location-access.js` 的 `isDocked` 同时检查入港标记和服务可用性，`setDocked` 处理进出港。星图抵达空间站后仍需入港才能变更编队、购舰、维修和升级。

星港全图中的商店街、自由集市、船坞和竞技场是地点入口。操作按钮依次为「休息」「委托」「出港」。两种模式都可用滑块选择休息 1～12 周。`getInnPreview` 预报醒来周次和已知风险，确认后由 `restAtInn` 逐周推进世界时间，港口封锁时提前中止。

`depart-port` 负责出港并进入航行地图。「星图」悬浮按钮始终打开只读窗口，即使当前已经在航行地图上。两个界面共用本区星图、星区总览和地图控制器。`ui/chart-mode.js` 的 `isReadonlyChart(state, ui)` 同时考虑入港状态和星图是否有返回来源。地图视图、地点情报、联系人、启程、跃迁和航段结算共用这一判断。只读窗口把航线详情嵌在目的地菜单中，航行地图保留多跳航线的独立详情窗口。

「星图」「舰船」「编队」「装备改造」各有独立的悬浮按钮。打开任一窗口后，窗口在顶部仪表下方展开并隐藏这四个入口。`ui.serviceOrigin` 记录原页面及滚动位置。窗口内的快捷操作沿用最初的来源，例如从编队进入舱室后，点 × 或按 `Esc` 直接回到打开编队前的页面。图鉴仍从顶部打开，关闭后恢复先前的界面。

`ui/views/shell.js` 根据当前设施、入港状态和所在星区绘制全屏背景，功能窗口沿用此背景。`ui/services/scene-motion.js` 同步替换界面，仅在地点切换时保留旧背景用于淡出。窗口开关和地图层级切换只过渡前景。同页刷新、选中物品和拖放不会重播切换动画。系统偏好减少动态效果或浏览器缺少动画接口时，直接显示新界面。

进入交易会结束对话。首次交易时，`ui.tradeInspection.origin` 记录设施或航行地图及滚动位置，切换商人沿用此来源。`leave-trade` 通过 × 或 `Esc` 直接恢复该视图，不重复触发地点事件。

航行地图保留原来的星图层级、所选目标和菜单状态。设施、竞技场对手和交易对象在切换期间保留。恢复交易时，按现有货仓和商家库存过滤已失效的待选项。

委托定位和货物报价共用 `ui.departureTarget`。预览时点选其他节点不会覆盖该标记。出港时展开目标菜单，等待玩家确认启程。该目标只保留在当前会话。

### 编队和单舰整备

`fleet-formation.js` 按舰船 ID 将站位、战术和僚舰能力默认模式保存到 `state.fleet.orders`。缺省时全员自由作战、能力自动。出战顺序为旗舰、僚舰 1、僚舰 2。编队页的名册、阵型和舰船详情共享 `ui.shipId`。选船只更新界面，修改阵型和策略即时保存，`deployEscortAt` 同时处理待命舰入列和落位。战前窗口复用阵型和战术控件，仅在确认保存时提交草稿，不能更改名单。`guardTargets` 同时用于预览和战斗，保护对象由后方行和列距确定。

`combat-tactics.js` 为每场野外战斗复制指令，按存活情况、真实位置与来弹决定掩护对象和移动目标。预判已被挡住的弹仅从后排本次规划中过滤。实际开火、移动耗能、命中和伤害仍在模拟器处理。战斗中的 `activateEscortAbility` 和 `setEscortAbilityMode` 使用从 0 开始的僚舰下标，`covering` 和 `guardTargets` 使用含旗舰的全队下标。竞技场忽略阵型。

`state.fleet.manualEscortPolicy` 保存手动驾驶时的全队僚舰策略，缺省为 `follow`。切换手自动或使用本场 `setManualEscortPolicy` 时，模拟根据原战术和当前策略重新规划。独立执行只参考僚舰及其原阵位，自由作战临时解除任务。切换不改变原始指令、技能模式、充能或武器状态。

「舰船」窗口下设舱室和舰体。两者由 `renderShipWindow` 共用选船器、属性与返回来源，按标签分别保存滚动位置。「装备改造」独立打开。「编队」负责设置旗舰、调整护航席位、购舰和维修，也能打开目标船的舱室或舰体。星港船坞的「舰体升级」和「编队与购舰」分别打开舰体页和编队页。

舱室、装备改造和舰体页的「选择舰船」在 `ui.shipId` 中记录整备对象。`ui/ship-context.js` 限定候选舰船和使用该选择的页面。星图、遭遇简报和竞技场使用旗舰的数据。当前旗舰由 `state.ship.id` 标识，僚舰名单由 `state.fleet.wingIds` 决定。查看、配装或升级其他舰船都不会调用更换旗舰的命令。

交易页把共享货仓与主仓放在同一个滚动区域。`ui.tradeInspection.shipId` 独立记录对照舰船，默认选中旗舰。切换舰船时清除原舰的对照锁定，保留交换区。主仓布局和单件对照读取所选舰船的 `getShipLoadout`，买卖报价和结算始终使用航程中的共享货仓。交易和改造共用 `unload-equipped`，校验所选舰船和已装实例后，通过 `runShipCommand` 卸入货仓。

- `getShipLoadout(state, shipId)` 返回目标舰船的只读视图，供属性、放置与升级查询使用。视图包含该舰的主仓实例和全舰队共用的未安装物品。这些实例与航程共享引用，视图层不得直接写入。未知 ID 返回 `null`。
- `runShipCommand(state, shipId, command, ...args)` 调用允许的装卸、整理、模式、快捷键和升级命令。操作其他舰船时，按实例 ID 在该舰与共享货仓之间转移物品，并同步该舰耐久、快捷键及航程资源。卸载使快捷键暂时停用，跨舰安装时清除原舰的绑定。拖动与点选替换共用 `dropEquipment`。`replacementPlan` 在主仓试放时忽略移动件和被替换件的原占格。主仓内拖动先将移动件投影到目标位置，再按旧件当前朝向及其余三个朝向依次试放到起点，全部失败才查找货仓空位。若移动件来自货仓，旧件可复用其货仓占格。预览和提交共用旧件的最终坐标与朝向。两边都能放下才改写实例。点选替换后，界面按返回的 `replacedId` 选中退回货仓的旧件。仅主动点选货仓模块和连续换装时设置 `clickSwapId`，自动选中已卸装模块不会触发替换。
- 战前只允许整备旗舰和出战僚舰。开战后其他舰船停止接受整备命令，旗舰的运行模式和快捷键由战斗控制器同步到模拟。装备改造直接操作共享货仓。编队调整、购舰、维修和升级仍受空间站服务、遭遇与待收取物品限制。

### 挂载和事件清理

`createGameApplication(...)` 返回 `mount()` 和 `destroy()`。未销毁实例重复挂载不会重复绑定，重复销毁也不会重复释放资源；已经销毁的实例不能再次挂载，应创建新实例。`mountBrowserGame` 在同一文档重新启动前会销毁旧应用，避免重复输入处理。

事件通过 `createEventScope()` 注册，由所属控制器清理。替换页面 DOM 前先释放旧地图视口、格仓交互目标和图鉴监听，再渲染、恢复滚动位置并绑定新页面。应用销毁时同时停止航行/战斗、解除输入监听、清理提示和弹窗、销毁音频与文件服务。仅导入模块不会自动挂载监听器或启动计时器。

多跳航行遇敌时，地图控制器在存档前将终点记入 `encounter.routeDestination`。获胜或逃离时，`returnFromEncounter` 在同一星区内恢复有效的未抵达目标，等待玩家重新启程。

两种模式的常驻星图通过 `getChartActivity` 区分一次性调查和重复采集。逐步探索且有迷雾时，`rememberInvestigationSignals` 在开局、读档、移动和扫描范围变更时写入一次性信号的 `investigationDiscovered`，已到访的旧地点也视为已发现。`lastInvestigationDay` 记录完成周次，重复采集在视野外只按这个周次推算，不查询实时封锁。临时入口只要求 `isKnownLocation` 且入口仍有效。五个图例开关由 `CHART_LAYERS` 统一管理。两种玩法的常驻星图共用 `local` 偏好，星区总览和临时星区使用 `sectors` 和 `instance`。显示设置保存在浏览器中。

默认 AI 地图用 `patrolMode` 和 `investigationMode` 分别控制巡逻与调查。各自可选 `none`、`once` 或 `repeat`，旧档缺失字段时沿用原来的地点规则。`contacts.js` 和 `investigation.js` 分别提供拦截与调查状态，`ui/views/chart-signals.js` 按状态组合星图标记。

在特殊地点设 `node.alwaysShowEnemies = true` 可标记当前在场的敌军。只需追踪单支目标时，在 `configureTroops` 的对应部队上设 `alwaysVisible: true`。两项均可省略，默认关闭。`getMarkedEnemies(state,node)` 只返回当前敌对目标的编号、名称和阵营。星图、地点卡、航线和日志可以展示这些目标，扫描范围、到访记录、实际拦截和刷新规则保持独立。

地图也遵循此边界：`ui/views/star-chart.js` 生成星图，`star-map.js` 负责浏览器居中和航行动画；`ui/map-display.js` 提供地图显示值与控件，`map-view.js` 负责偏好存储和 DOM 视口。原有导出仍保留，供既有调用方兼容使用。

扩展 UI 时应保持：视图只读、控制器私有运行状态、明确的依赖参数、订阅有清理路径；不能从视图调用命令或从模块顶层创建浏览器服务。测试以冻结输入渲染、动作和生命周期行为为主，不依赖全局应用单例。

## 状态与操作契约

### 数据所有权

- `GameState` 是可序列化对象，包含舰船、物品实例、地图/星区、NPC/商店、资源、当前遭遇与待收取物品。玩家、NPC 和待收取物品均保留各自的实例 ID。
- `material-stacks.js` 为收取、整理与交易规划同类可收纳物品的合并。在目录上为单格资源设置 `storageGroup` 即可加入对应收纳行，组名和顺序由目录决定。`special-storage.js` 管理转入、取出与计量。每类资源可堆叠至 10¹²，旧实例缺省数量为 1。普通货仓每堆占一格，专用收纳中的实物堆独立存入 `storedMaterials` 并参与全局 ID 校验。从货仓移回暂存区时保留实例和武器绑定。只有战利品整理的确认窗口可调用 `discardPendingLoot` 清除暂存区物品和相应绑定，不能直接丢弃货仓物品或舰上装备。
- 型号定义由 `CATALOG[type]` 提供。实例保存位置、模式、保护标志、当前词条 `affixes` 和可选改造记录 `refit`。兼容字段 `enhancements`、`upgradeLevel`、`statBonuses` 保留旧档收益。创建和转移实例使用统一工厂，源实例的定制字段按值复制。
- 领域命令就地更新传入状态，返回 `{ok, message, ...结果数据}`。宿主持有状态并决定何时刷新界面、弹出收入窗口和保存。规则内部不打开窗口、不写磁盘、不播放声音。
- `state-events.js` 只提供状态内的日志与待收取队列操作，不是全局事件总线。

### 装备与奖励

1. `affixes.js` 定义词条上限和受益字段。每个普通型号的 `affixPool` 至少有五种不同候选。实例用 `{power:0.7,rate:0.6,efficiency:0.3}` 这样的对象保存各项达到上限的比例，空对象表示无词条。新生成时按 `AFFIX_STEP`（0.05）分配整数档，每项 0.05～1.00，最多四项，初始总分最多 2.50。旧档数值在重铸对应条目之前原样保留。
2. `resolveItem()` 读取模板和实例，应用当前词条、旧强化和改造记录，派生品质、价格、最终单件属性和弹道。有改造记录时按初始品质与升品标志决定显示品质，按初始分数标价。固定红色、货物和材料沿用定义的品质。视图应读取具体实例的 `itemRarity()` 或解析后的属性。
3. `computeStats()` 处理启用状态、共边、挂件、舰载计算机与防护权重。`neighbor-affixes.js` 对每个目标按词条选择最强的启用邻居。支援强度从来源的单件属性读取，增量只作用于本次布局的副本。`weapon-modifiers.js` 对兼容挂件按种类去重，按坐标从上到下、同一排从左到右选择。联动火控需要同组至少两门启用武器，其中至少一门自动。
4. `commerce.js` 用 NPC、刷新时的已过周数和库存编号派生稳定的型号与词条。交易预览和读档不重抽。战利品用 `loot-rules.js` 挑选品种，创建归玩家所有的实体时再按来源与难度抽取词条。商店、战利品和战斗 AI 分别使用自己的随机序列。
5. `equipment-migration.js` 处理旧分级型号、固定品质设备和改为独立武器的原挂件。迁移保留原物品编号。新形状依次尝试原位、邻近空位和旋转，装不下的物品交给暂存区。已迁移存档带有 `equipmentVersion`，再次读取不重做转换。

### 运行日志与商人额外货位

运行日志沿用 `state.scrap` 和 `income.scrap` 存储全舰队余额和收入，航行记录单独保存在 `state.log`。入港后，`shipyard.upgrade(state,'ability')` 复核余额并扣费，只增加所选船的 `ship.upgrades.ability`。其他舰船经 `runShipCommand` 把扣费同步回共享余额。旧档缺少训练等级时补 0，显式越界值拒绝导入。

`hull-abilities.js` 提供每级费用、数值和关键等级效果。舰体页的预览、战斗规则及帮助使用同一份定义。确认时校验目标舰船编号和报价等级，成功后按舰型与新等级播放副官致谢。`computeStats` 输出的 `abilityLevel` 与装备提供的 `aiLevel` 各自独立。每名驾驶员开战时读取本舰能力，战中换装保留等级、冷却和储备。竞技场预设可单独指定对手的 `ship.ability`，默认 0。

`commerce.js` 的 `EXTRA_STOCK_RATES` 控制装备商与冒险者的额外货位。材料和舰型零件各自使用独立的随机序列，保留原装备的编号与词条。原料购买按堆结算，出售按选中数量结算，部分出售拆分新 ID。随机备货时通过 `isRefitCore()` 排除两种晶核。玩家卖出的晶核可留在装备商、货物商和冒险者的库存中，按正常的资金、容量和补货周期处理，允许在下一次补货前回购。

带有 `hullPart` 的型号可进入暂存区和普通货仓。专用收纳沿用 `fleet.parts`，取回普通货仓时生成物品或合并同类堆。舰船服务合计两处库存，先消耗专用收纳。购买时直接进入专用收纳，不可出售。

### 装备改造

`refit-data.js` 维护 `REFIT_COSTS` 和各系列主辅材。升品配方以目标品质为键。`refit.js` 在命令执行时重新检查货仓实例、可用选项和全部资源，校验通过后才扣费。首次改造保存 `refit = {baseRarity, baseScore, rollCount, promoted, overlimit}`。买卖、转舰和存档保留这份记录。

- 拆解按 `resolveItem()` 返回的当前品质计算全部材料。白、绿、蓝装不产出晶核。紫装有 35% 概率回收 1 枚稳态晶核（`refit_core`），橙装有 35% 概率回收 1 枚奇点晶核（`refit_singularity`）。红色特装只回收普通材料。升品后按新品质回收。随机战利品、事件和商人补货都不会新增晶核。
- `rerollAffix` 按当前品质扣费。升品后立即使用新费率，重铸使强度下降不改变费率。用航程种子、物品编号、已重铸次数和词条键派生独立随机序列。上限为当前品质额度扣除其他词条后与 1.00 的较小值，向下取整到 0.05 档。只能重抽已有词条，每档等概率。只有扣费重铸才递增 `rollCount`。
- `promoteItem` 只改变 `promoted`。每件最多升一档，现有条数必须足以让可用额度实际增加。
- `overlimitCosts(rarity)` 按装备当前品质选择晶核。蓝装用 4 枚稳态晶核，紫装和橙装用 4 枚奇点晶核。绿装总分上限不足 1.00，无法满变。
- `overlimitAffix` 把已满 1.00 的一项改为 1.20，将词条键写入 `overlimit` 并禁止后续三种改造。`validAffixes` 校验时把该项还原为 1.00 核对品质上限。

### 查询与命令

`computeStats`、`resolveItem`、`getRefitInfo`、`getTradeView`、`quoteTrade` 等查询不会写入传入的游戏状态。交易的 `readShop` 返回独立库存投影，缺失库存也能确定性预览。`getTradeView.own` 和部分预览中的原始实例仍为引用，调用者必须按只读使用；它们不是冻结对象或完整深拷贝。

`getShop` 是有写入行为的兼容操作：它准备和归一化实际库存。初始化/航行使用 `initializeNpcCommerce`，交易提交使用 `transact`；显示界面不应调用 `getShop`。

交易、改造、购舰与更换旗舰在通过资金、材料、空间等检查后提交。拒绝这些操作应保持原状态。不要把这一点推广成所有 `ok:false` 都无副作用：例如逃离失败是有效游戏结果，会记录逃离尝试并锁定遭遇。

`validateState` 是**就地验证与归一化**，也可能在返回 `false` 前修改输入。导入时应先解析为独立对象，验证成功才替换当前航程；`createSaveRepository().load()` 已遵循这个流程。

### 战斗接口

```js
import { computeStats, completeBattle } from './src/domain.js';
import { createCombatSimulation } from './src/combat-simulation.js';

const battle = createCombatSimulation({
  stats: computeStats(state),
  hull: state.hull,
  encounter: state.encounter,
  onComplete: result => completeBattle(state, result),
  onEvent: event => hostEffects.push(event),
});
battle.setControls({ moveX: 1, moveY: 0, target: null });
battle.activateAbility(); // 与 HUD 能力按钮、空格键相同的命令。
battle.step(60); // 60 个固定模拟步；不是 60 毫秒。
const hud = battle.snapshot();
const scene = battle.frame(); // 实体画面数据；绘图端不持有可变的模拟实体。
```

核心按 `COMBAT_STEP = 1 / 60` 秒推进，只接受数字方向、世界坐标和显式命令。暂停、模式、手动开火、装配属性更新均通过模拟 API 操作。`snapshot()` 用于 HUD/检查，`frame()` 用于绘制；它们不是恢复中途战斗的存档协议。

当前旗舰使用 `ship`、`hull`、`weaponBindings` 与 `items` 的已安装子集。`fleet.ships` 仅保存其余各舰与各自主仓内的实例。更换旗舰时对调单舰记录。若新旗舰原为僚舰，原旗舰同时接替它的出战席位。共享货仓由 `state.cargo` 记录实际行数，初始 8×8，可逐排扩至 8×16。未安装物品始终保存在 `state.items` 中，所有物品使用同一编号序列。`ship-config.js` 将舰型轮廓、旧档已购等级和 `ship.expandedCells` 中单独购买的格子合并为有效主仓。

`combat-fleet.js` 准备僚舰快照与战场密度参数。编队共享一个固定步长时钟、一个遭遇流程和同一批敌人与弹体，只有旗舰推进遭遇及结算。僚舰按舰船编号区分武器事件。结算按舰船编号写回耐久，战损僚舰撤编。战斗回收的零件使用独立种子抽取，胜利后按舰型建立物品堆进入暂存区。

`hull-types.js` 定义舰型，`combat-hulls.js` 为每艘参战舰管理能力、储备与冷却。自动驾驶和玩家通过同一命令触发能力。战时启停模块会更新属性，保留当前能力状态。竞技场为双方各建立一份独立模拟。

`ship-stats.js` 将满速推进和护盾维持的每秒耗能相加得到 `systemEnergyPerSecond`，再加所有启用武器的 `weaponEnergyPerSecond` 得到 `totalEnergyPerSecond`。自动模式用 `fireEnergyPerSecond` 代替全武器耗能。回盾单价 `shieldEnergyPerPoint` 按有效盾容加权。已启用近防炮的实战属性保存在 `pointDefenses`。面板用 `interceptDps` 汇总各炮射速乘威力，`interceptRange` 取最大半径，`interceptEnergyCost` 是按射速加权的展示均价。

`combat-power.js` 按参战舰分别管理供电权限。暂停时可调整本场旗舰的预留策略，切换优先级和重新装配都不转移电量。防御优先预留一秒维盾、最多一秒所缺护盾的回充和每门已启用近防炮各开一发的总电量。战斗按移动距离、维盾时间、回盾点数和各炮实际开火逐项扣电。`combat-telemetry.js` 记录分项耗能，并按近防炮实例记录开火、击落、实际削减的耐久和耗能。缺电限制推进、回盾、拦截与开火，保留现有护盾、舰体基础移动和已启用的被动效果。

`combat-guidance.js` 的 `missileBody()` 在发射时从武器取得 `missileClass` 和 `missileHp`，每枚导弹独立保存 `hp` 与 `maxHp`。火力倍率与耐久分开计算。玩家、僚舰与竞技场对手的制导弹按实装弹速确定末段直飞距离，取 `max(64, speed × 0.2)`。集束母弹再加上分裂距离，分裂时沿弹体方向散射，避免在引信触发时再次瞄准。战役巡逻和地面导弹由 `guideHostileMissile()` 单独计算横向修正，仍在 64 距离停止转向。首领可以从挂载武器取得属性，同时用独立的飞行与分裂规则。`combat-effects.js` 按弹种绘制轮廓和尾焰，受损后再绘制耐久条。

`combat-point-defense.js` 为每艘参战舰按炮位实例 ID 保存独立冷却，重新装配时保留计时。只在各炮的 `interceptRange` 内按预计命中或分裂时间选敌，时间相近时优先重弹。能一击击落时选威力足够的最小一门，否则先用最强的一门，扣能成功后立即扣除目标耐久，剩余炮位可继续集火。普通命中发出 `intercept-hit`，归零时才发出 `intercept` 并销毁弹体。受损导弹的伤害不变，集束母弹分裂后按实弹处理。舰队各舰共享同一批来弹，竞技场镜像防守方坐标，保留发射方坐标系中的弹体与剩余耐久。敌舰外露炮位从各自的实体位置开火，内置炮位以舰体中心为原点。阵列被击毁时只移除相应的炮位，其他炮位保持原冷却。

`combat-volley.js` 按整轮处理射角、扣能与冷却，`combat-attachments.js` 处理联动和摆动等动态行为。`combat-ballistics.js` 在扳机触发时保存预热、连发和回扫参数，按射程裁剪最后一步移动，再检测命中。光束按穿透保留率衰减。波动对接触的舰体去重，按射程终止，不设命中数上限。实弹可命中引爆、近炸或布雷。`combat-pulses.js` 按型号分别处理消弹、减速、压制和定点爆破。

`ship-stats.js` 以装甲耐久分别加权 `armorReduction`、`armorBeamReduction`，以盾容分别加权 `shieldReduction`、`shieldKineticReduction`，近防按射速 `antiAir` 加权 `antiAirReduction`。`combat-damage.js` 逐发结算。先以命中前盾量判定能否叠加护盾的两类减伤，再按弹种合并减伤、应用破防、扣盾和扣船体。破防的常规上限为 55%，`pierceOverflow` 仅记录武器和挂件穿甲词条超出 1.00 的贡献，`pierceLimit()` 将这部分计入上限。破盾溢出只结算一次。

`enemy-loadouts.js` 为巡逻、地面和全部九种首领生成真实格仓与固定词条，战前情报与实战共用生成规则。可拆部件按实例编号关联系统，停机后重算邻接，保留其余武器的冷却。战役按敌方行为表决定瞄准、预警和攻击时机。竞技场通过 `arena-roster.js` 生成对手，`arena-combat.js` 在两个坐标系间同步双方射击、场效果和命中，结算仅处理门票与奖金。

`boss-parts.js` 的 `recoverPart()` 只依据标记部件的种类及存活状态返回回收型号或材料编号。`result.recoveredDrops` 仅包含品种编号。`voyage.completeBattle()` 在胜利时过滤无效、红色和退役品种，以独立种子生成玩家实例。敌舰的装备编号和预设词条不会写入玩家库存。首次完成最终目标时另发 `beam_red`。

`combat-formations.js` 负责种子编队计划，`combat-maneuvers.js` 负责进场、攻击与撤离阶段的纯数学航迹；绘图端只消费位置和朝向。`combat-telemetry.js` 按武器实例累计战斗事实，随 `snapshot().report` 与最终 `result.report` 输出脱离内部可变状态的报告。统计不影响随机流、伤害结算或战斗时钟。UI 的 `lastBattleReport` 只保留本次会话的最近结果，不属于存档。

`computeStats().synergies` 同时供数值汇总与邻接可视化使用：每条关系保留 `ids`，并明确 `sourceId`、`targetId` 及效果字段。`synergy-view.js` 仅投影已生效关系，不在视图重复判定加成规则；共享格仓的标记层不接收指针事件，保持不规则物品空洞和拖拽锚点行为。

`combat.js` 的 `startCombat(canvas, options)` 保持原浏览器调用方式，负责 RAF、倍速累计、键鼠/触摸、焦点和生命周期。`combat-renderer.js` 负责 Canvas、视口及装饰效果。声音/爆炸等效果经 `onEvent` 输出，画面质量和粒子随机不能参与伤害、掉落或 AI 计算。

战斗模拟只提供平面坐标和固定步长的时钟。视图层的 `flight-attitude` 估算局部速度和姿态，`flight-stage` 通过 `fleet-raster` 将带材质的三角网格按正交相机投影到透明小画布。相近姿态共享缓存，每场战斗最多保留 180 张图和约 300 万像素，结束时由渲染器释放。警示线、命中和碰撞沿用原先的平面坐标。图鉴与列表加载预渲染贴图，单舰查看器由 `hull-inspector` 在打开时创建，拖动或切换视角才重绘。素材生成命令见 [ART.md](ART.md)。

### 存储端口

浏览器入口使用 `createSaveLibrary(storage)`。每个存档是 `starhold-slot:<id>` 下的独立记录，包含保存时间、名称与航程状态。列表按时间倒序，继续游戏跳过无法通过 `validateState` 的存档。历史单档 `starhold-save-v1` 保留在原位置，不兼容的原文只在玩家确认删除后移除。

`ui/session.js` 保存当前自动档的标识和读入时的 `savedAt`。新航程、导入及从手动档或旧档恢复后的首次保存都会创建新自动档。手动保存和覆盖由 `ui/controllers/save-slots.js` 管理。旧单槽适配器仍可单独用于其他宿主。

`platform/browser-saves.js` 在支持 Web Locks 的浏览器中为当前自动档请求独占写入权。等待锁时暂缓写入，得到结果后重试最新状态。存储层还会核对预期版本并在写入前复查原文。检测到冲突时生成带 `forked` 标记的新自动档，读写失败保留原档标识供重试。`ui/services/save-status.js` 单独管理保存提示和离页保护，普通操作通知不会替换它。

```js
import { createSaveRepository } from './src/platform/save-storage.js';

const repository = createSaveRepository({
  getItem: key => hostStorage.readText(key),
  setItem: (key, text) => hostStorage.writeText(key, text),
});
repository.save(state); // boolean
const restored = repository.load(); // GameState 或 null
```

`repository.loadWithStatus()` 区分读取成功、无存档、存档无效和存储不可用。`load()` 仍返回航程状态或 `null`。当前端口是同步字符串键值存储。浏览器的 `localStorage` 只在该适配器的兼容包装中获取。异步宿主可另建适配器，复用状态格式和验证器。

## 确定性、移植与验证

航程、库存和改造使用共享 `random.js`；战斗拥有独立的规则随机序列。重放必须固定种子、命令顺序和每条命令发生的模拟 tick。`createGame` / `generateWorld` 的省略种子默认值使用当前时间；随机舰名允许注入随机函数。测试和新宿主应显式传入这些输入。

换语言时可按上述职责一对一迁移，不需要复制 HTML、DOM 事件或 Canvas 调用。需要对应保留：状态字段与实例身份、无符号 32 位随机运算、随机调用次序、固定 60 Hz 时间步、浮点计算/取整顺序、交易与改造的提交边界。确定性测试可作为移植后的行为标准。

UI 已按状态、视图、控制器、动作与宿主服务分离，但 HTML、CSS、DOM 焦点/指针和 Canvas 仍属于网页实现。更换客户端时可对应复用或移植状态与动作流程，再替换视图和宿主能力；更换语言时仍需按数据契约重写相应模块。当前没有引入通用 ECS、插件系统或网络同步协议。

运行 `npm test` 检查领域规则、内存存储、无浏览器战斗、只读视图、交互生命周期和浏览器适配器。运行 `node scripts/verify-enemies.mjs` 重放首领样本并检查竞技场配装、供电与对静止靶的伤害。`npm run check` 检查源码语法，`npm run build` 生成本地静态文件。
