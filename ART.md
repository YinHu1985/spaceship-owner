# 旗舰 AI 副官

点击新航程或编队中的副官头像，可以听她自我介绍。选择询问舰型能力时，会在立绘旁展示对应的舰船插画。航行地图顶栏的头像用于接通当前旗舰。八位副官都能参与主线警报、最终决战和 16 种调查事件，同一件事会从不同角度向舰长报告。

| 副官 | 舰型 | 职务与性格 |
| --- | --- | --- |
| [![沈宁](src/assets/officers/thumbs/spinal.webp)](src/assets/officers/spinal.webp) | [主炮舰](src/assets/ships/spinal.webp) | **沈宁** · 火控官。沉着，习惯用黄铜瞄具亲眼确认目标。 |
| [![罗茜](src/assets/officers/thumbs/assault.webp)](src/assets/officers/assault.webp) | [突击舰](src/assets/ships/assault.webp) | **罗茜** · 突击官。喜欢打赌，手里拎着上次冲锋赢来的头盔。 |
| [![小满](src/assets/officers/thumbs/interceptor.webp)](src/assets/officers/interceptor.webp) | [截击舰](src/assets/ships/interceptor.webp) | **小满** · 领航员。闲不下来，折张纸飞机也要试试能穿过多窄的缝。 |
| [![伊莎](src/assets/officers/thumbs/guardian.webp)](src/assets/officers/guardian.webp) | [护卫舰](src/assets/ships/guardian.webp) | **伊莎** · 防御官。最先留意救生舱信号，总能让怀里的猫安稳睡着。 |
| [![陈岚](src/assets/officers/thumbs/carrier.webp)](src/assets/officers/carrier.webp) | [舰载机母舰](src/assets/ships/carrier.webp) | **陈岚** · 航空长。喝茶时也在调度机群，记得每一架飞机返航的时间。 |
| [![顾瑾](src/assets/officers/thumbs/arsenal.webp)](src/assets/officers/arsenal.webp) | [武库舰](src/assets/ships/arsenal.webp) | **顾瑾** · 军械官。嘴上不饶人，账本里记着每发炮弹的去向。 |
| [![弥生](src/assets/officers/thumbs/phase.webp)](src/assets/officers/phase.webp) | [相位舰](src/assets/ships/phase.webp) | **弥生** · 相位观测员。喜欢读书，书里飞出来的纸蝴蝶常跟在手边。 |
| [![安可](src/assets/officers/thumbs/energy.webp)](src/assets/officers/energy.webp) | [能源舰](src/assets/ships/energy.webp) | **安可** · 轮机长。看到什么都想拆开研究，刚给怀表装上了反应堆。 |

## 美术与数据

- 副官按照旗舰的舰型读取，无需保存人物编号。同舰型共用一位副官，换涂装和编入僚舰不会改变人选。港口商人与旅客保留原有头像及对话。
- 舰型档案使用固定涂装的概念插画。登记、编队和实战模型继续显示玩家的实时涂装。
- [人物设定与对白](src/officers.js) · [通讯与事件配图](src/ui/views/officer.js) · [剧情对话画面](src/ui/views/story.js) · [插画生成提示词](ART-PROMPTS.md)

## 三维舰体与物品贴图

- [玩家舰型与无人机](src/ui/views/ship-models.js) 和 [敌舰、炮塔与挂件](src/ui/views/hostile-models.js) 共用 [网格构造](src/ui/views/space-mesh.js) 及 [光照和深度渲染](src/ui/views/fleet-raster.js)。六种指挥舰沿用玩家舰型。大型首领单独建模。
- [太空生物](src/ui/views/beast-models.js)和[晶核](src/ui/views/crystal-models.js)在图鉴中使用静止姿态，战斗中根据移动与蓄力调整网格。[敌方弹体](src/ui/views/projectile-models.js)沿弹道旋转，密集弹幕按颜色共享投影。
- 修改舰体、涂装或材质后，在项目根目录运行 `npm run art:fleet`。它会重绘 `src/assets/fleet/` 中的透明 PNG。敌机底图、炮塔、旋臂和可破坏部件分层，战前预览会按本次遭遇的挂载组合。
- 装备、改造材料与跑商货物共用 [物品图集](src/assets/industrial-parts.webp)。图集中的位置由 [图块表](src/ui/views/industrial-metal.js) 指定。修改 [物品模型](scripts/item-art/) 后，安装 ImageMagick 7 的开发机可执行 `npm run art:items` 重新生成。生成时会逐件检查装备是否越界或伸进异形空格。无人机发射架和自主控制挂件另外共用同一张无人机 PNG。
- 贴图随源码提供。本地启动、测试和静态构建均可直接使用现成文件。
