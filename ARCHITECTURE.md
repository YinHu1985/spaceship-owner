# 架构与移植边界

游戏规则可以在没有网页、Canvas、声音或浏览器存储的环境中运行。状态用普通对象表达，模块按业务职责划分；浏览器负责输入、显示、计时和持久化。当前保留原生 ES modules，不增加框架或运行时依赖。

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

| 层次 | 模块 | 所负责的规则或能力 |
| --- | --- | --- |
| 定义 | `catalog`、`refit-data`、`weapon-profiles` | 装备模板、强化参数、基础武器行为 |
| 实例 | `equipment`、`item-instances` | 解析本件最终属性、复制定制字段、分配独立实例 ID |
| 舱室 | `cargo`、`ship-layout`、`ship-stats`、`inventory` | 形状与空间计算、装配属性、放置/领取/暂存/运行模式命令 |
| 单舰整备 | `ship-management` | 按舰船 ID 查询装配和提交命令，协调指定舰船主仓与共享货仓的物品归属 |
| 舰队 | `ship-config`、`ship-identity`、`shipyard`、`fleet`、`fleet-rules`、`fleet-save` | 舱格、身份、编队、回收、维修、单舰升级与存档校验 |
| 贸易 | `npcs`、`commerce` | 全局 NPC 生命周期与刷新时钟、库存、价格、交易结算 |
| 改造 | `refit` | 配方、强化预览、材料消耗、拆解回收 |
| 航程 | `campaign`、`world`、`celestial-data`、`voyage` | 难度、地图、天体分类、航行、遭遇与战斗收益 |
| 主线压力 | `campaign-pressure`、`campaign-operations` | 纯函数计算侵攻时刻与服务权限，命令处理占领遭遇、单次停靠许可、撤离和安全救援 |
| 地点与奖励 | `location-profiles`、`loot-rules` | 站型供需、商品用途、野外产出倾向，以及独立种子驱动的统一奖励抽取 |
| 战斗规则 | `combat-simulation`、`combat-damage`、`autopilot`、`enemy-types`、`battle-environment-data`、`combat-world` | 固定步长模拟、独立伤害、AI、敌舰/地表、世界尺寸 |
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

### 入港、航行与页面返回

`state.docked` 随航程存档。新航程和安全港救援默认入港，航行、跃迁和港外应急避难保持出港状态。旧存档缺少该字段时，`validateState` 仅在当前空间站可进入时补为 `true`。`location-access.js` 的 `isDocked` 同时检查入港标记和服务可用性，`setDocked` 处理进出港。星图抵达空间站后仍需入港才能变更编队、购舰、维修和升级。

星港全图的 `depart-port` 负责出港并进入航行地图。「星图」悬浮按钮始终打开只读窗口，即使当前已经在航行地图上。两个界面共用本区星图、星区总览和地图控制器。`ui/chart-mode.js` 的 `isReadonlyChart(state, ui)` 同时考虑入港状态和星图是否有返回来源。地图视图、地点情报、联系人、启程、跃迁和航段结算共用这一判断。只读窗口把航线详情嵌在目的地菜单中，航行地图保留多跳航线的独立详情窗口。

「星图」「舰船」「编队」「装备改造」各有独立的悬浮按钮。打开任一窗口后，窗口在顶部仪表下方展开并隐藏这四个入口。`ui.serviceOrigin` 记录原页面及滚动位置。窗口内的快捷操作沿用最初的来源，例如从编队进入舱室后，点 × 或按 `Esc` 直接回到打开编队前的页面。图鉴仍从顶部打开，关闭后恢复先前的界面。

`ui/views/shell.js` 根据当前设施、入港状态和所在星区绘制全屏背景，功能窗口沿用此背景。`ui/services/scene-motion.js` 同步替换界面，仅在地点切换时保留旧背景用于淡出。窗口开关和地图层级切换只过渡前景。同页刷新、选中物品和拖放不会重播切换动画。系统偏好减少动态效果或浏览器缺少动画接口时，直接显示新界面。

进入交易会结束对话。首次交易时，`ui.tradeInspection.origin` 记录设施或航行地图及滚动位置，切换商人沿用此来源。`leave-trade` 通过 × 或 `Esc` 直接恢复该视图，不重复触发地点事件。

航行地图保留原来的星图层级、所选目标和菜单状态。设施、竞技场对手和交易对象在切换期间保留。恢复交易时，按现有货仓和商家库存过滤已失效的待选项。

委托定位和货物报价共用 `ui.departureTarget`。预览时点选其他节点不会覆盖该标记。出港时展开目标菜单，等待玩家确认启程。该目标只保留在当前会话。

### 编队和单舰整备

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

新地图用 `patrolMode` 和 `investigationMode` 分别控制巡逻与调查。各自可选 `none`、`once` 或 `repeat`，旧档缺失字段时沿用原来的地点规则。`investigation.js` 提供活动状态，`ui/views/chart-signals.js` 按状态组合星图标记。

地图也遵循此边界：`ui/views/star-chart.js` 生成星图，`star-map.js` 负责浏览器居中和航行动画；`ui/map-display.js` 提供地图显示值与控件，`map-view.js` 负责偏好存储和 DOM 视口。原有导出仍保留，供既有调用方兼容使用。

扩展 UI 时应保持：视图只读、控制器私有运行状态、明确的依赖参数、订阅有清理路径；不能从视图调用命令或从模块顶层创建浏览器服务。测试以冻结输入渲染、动作和生命周期行为为主，不依赖全局应用单例。

## 状态与操作契约

### 数据所有权

- `GameState` 是可序列化对象，包含舰船、物品实例、地图/星区、NPC/商店、资源、当前遭遇与待收取物品。玩家、NPC 和待收取物品均保留各自的实例 ID。
- `material-stacks.js` 为收取、整理与交易规划同类改造原料的合并。仅原料允许正整数 `quantity`，旧实例缺省为 1。每堆占一格，强化按单位消耗。从货仓移回暂存区时保留实例和武器绑定。只有战利品整理的确认窗口可调用 `discardPendingLoot` 清除暂存区物品和相应绑定，不能直接丢弃货仓物品或舰上装备。
- 模板只描述基础属性；实例保存 `type`、位置、运行模式、保护标记以及 `enhancements` / `statBonuses` 等定制数据。创建和转移实例使用统一工厂，不能把商店价格或源实例的 ID 当作定制属性复制。
- 领域命令就地更新传入状态，返回 `{ok, message, ...结果数据}`。宿主持有状态并决定何时刷新界面、弹出收入窗口和保存。规则内部不打开窗口、不写磁盘、不播放声音。
- `state-events.js` 只提供状态内的日志与待收取队列操作，不是全局事件总线。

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

`combat-fleet.js` 准备僚舰快照与战场密度参数。编队共享一个固定步长时钟、一个遭遇流程和同一批敌人与弹体，只有旗舰推进遭遇及结算。僚舰按舰船编号区分武器事件。结算按舰船编号写回耐久，战损僚舰撤编。回收零件使用独立种子抽取，仅在胜利结算时写入 `fleet.parts`。

`hull-types.js` 定义舰型，`combat-hulls.js` 为每艘参战舰管理能力、储备与冷却。自动驾驶和玩家通过同一命令触发能力。战时启停模块会更新属性，保留当前能力状态。竞技场为双方各建立一份独立模拟。

`enemy-loadouts.js` 根据敌舰型号、难度与部件生成格仓实例，战前情报和野外战斗共用这份生成规则。部件与装备实例按 ID 绑定，受损停机后重新计算邻接关系。`ship-stats.js` 汇总属性，`combat-volley.js` 处理射角、扣能和冷却，`combat-attachments.js` 处理动态挂件。野外敌人的瞄准、攻击时机和难度倍率仍由遭遇逻辑控制，大型首领保留专属阶段。

`combat-formations.js` 负责种子编队计划，`combat-maneuvers.js` 负责进场、攻击与撤离阶段的纯数学航迹；绘图端只消费位置和朝向。`combat-telemetry.js` 按武器实例累计战斗事实，随 `snapshot().report` 与最终 `result.report` 输出脱离内部可变状态的报告。统计不影响随机流、伤害结算或战斗时钟。UI 的 `lastBattleReport` 只保留本次会话的最近结果，不属于存档。

`computeStats().synergies` 同时供数值汇总与邻接可视化使用：每条关系保留 `ids`，并明确 `sourceId`、`targetId` 及效果字段。`synergy-view.js` 仅投影已生效关系，不在视图重复判定加成规则；共享格仓的标记层不接收指针事件，保持不规则物品空洞和拖拽锚点行为。

`combat.js` 的 `startCombat(canvas, options)` 保持原浏览器调用方式，负责 RAF、倍速累计、键鼠/触摸、焦点和生命周期。`combat-renderer.js` 负责 Canvas、视口及装饰效果。声音/爆炸等效果经 `onEvent` 输出，画面质量和粒子随机不能参与伤害、掉落或 AI 计算。

战斗模拟只提供平面坐标和固定步长的时钟。视图层的 `flight-attitude` 估算局部速度和姿态，`flight-stage` 通过 `fleet-raster` 将带材质的三角网格按正交相机投影到透明小画布。相近姿态共享缓存，每场战斗最多保留 180 张图和约 300 万像素，结束时由渲染器释放。警示线、命中和碰撞沿用原先的平面坐标。图鉴与列表加载预渲染贴图，单舰查看器由 `hull-inspector` 在打开时创建，拖动或切换视角才重绘。素材生成命令见 [ART.md](ART.md)。

### 存储端口

```js
import { createSaveRepository } from './src/platform/save-storage.js';

const repository = createSaveRepository({
  getItem: key => hostStorage.readText(key),
  setItem: (key, text) => hostStorage.writeText(key, text),
});
repository.save(state); // boolean
const restored = repository.load(); // GameState 或 null
```

当前端口是同步字符串键值存储；浏览器的 `localStorage` 只在该适配器的兼容包装中获取。异步宿主可另建适配器，复用状态格式和验证器。

## 确定性、移植与验证

航程、库存和改造使用共享 `random.js`；战斗拥有独立的规则随机序列。重放必须固定种子、命令顺序和每条命令发生的模拟 tick。`createGame` / `generateWorld` 的省略种子默认值使用当前时间；随机舰名允许注入随机函数。测试和新宿主应显式传入这些输入。

换语言时可按上述职责一对一迁移，不需要复制 HTML、DOM 事件或 Canvas 调用。需要对应保留：状态字段与实例身份、无符号 32 位随机运算、随机调用次序、固定 60 Hz 时间步、浮点计算/取整顺序、交易与改造的提交边界。确定性测试可作为移植后的行为标准。

UI 已按状态、视图、控制器、动作与宿主服务分离，但 HTML、CSS、DOM 焦点/指针和 Canvas 仍属于网页实现。更换客户端时可对应复用或移植状态与动作流程，再替换视图和宿主能力；更换语言时仍需按数据契约重写相应模块。当前没有引入通用 ECS、插件系统或网络同步协议。

验证入口：`npm test` 覆盖领域规则、内存存储、无浏览器战斗、只读视图、UI 动作/生命周期和浏览器适配器；`npm run check` 检查所有源码语法；`npm run build` 仅生成本地静态文件。
