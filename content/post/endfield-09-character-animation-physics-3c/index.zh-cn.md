---
title: 【技术分享】还原《终末地》（九）：人物骨骼动画、布料物理、技能特效与 3C
description: 拆解《终末地》角色专武三层挂点接力、XPBD 头发与布料防抖三项修正、58° 双曲线非定长探索摇臂镜头与大招 0 帧切层及 13 支分镜灯演出。
date: 2026-12-18T10:01:00+08:00
slug: endfield-09-character-animation-physics-3c
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》角色的专武双挂点切换、XPBD 头发与布料防抖、探索双曲线摇臂镜头及大招两秒切场演出。

---

## 一、先看实机

<video playsinline preload="metadata" src="/media/endfield/idle_secondary_motion/idle_stop_restart.mp4" controls style="width:100%;border-radius:6px;"></video>

<video playsinline preload="metadata" src="/media/endfield/roster_action_frames/si_ultimate_lighting.mp4" controls style="width:100%;border-radius:6px;"></video>

---

## 二、专武双挂点切换

直接改写武器父节点（`SetParent`）会在收放瞬间产生跳变，这里在骨架中布置三层挂点接力：

```mermaid
flowchart LR
    A["手部挂点<br/>左右手掌"] --> D["手部权重平滑插值<br/>起手快速吸附到掌心"]
    B["独立悬浮骨<br/>攻击 / 技能直接走动画轨道"] --> D
    C["脊柱待机锚点<br/>背后悬浮的基准位置"] -. 待机与跑动时<br/>世界空间阻尼跟随 .-> B
    D --> E["武器最终位姿 + 溶解显隐"]
```

- **出招阶段**：大剑、长柄等手持武器按权重平滑吸附至手部挂点；施术单元、飞剑等离手武器直接跟随根骨骼下的独立悬浮骨走动画轨道；
- **待机与移动阶段**：无悬浮骨轨道时，武器在世界空间对脊柱背后锚点做弹性阻尼跟随（急转弯时自然带出惯性滞后），切换角色或进出战斗时配合材质溶解显隐。

| 祀 · 背后悬浮                                                      | 庄方仪 · 右肩施术单元                                              | 别礼 · 寒冰大剑挥斩                                             |
|:------------------------------------------------------------------:|:------------------------------------------------------------------:|:---------------------------------------------------------------:|
| ![祀背后悬浮](/media/endfield/character_weapons/Si_battle_move_back.png)   | ![庄方仪专武](/media/endfield/character_weapons/ZhuangFangyi_attack.png)   | ![别礼专武](/media/endfield/character_weapons/LastRite_attack.png)      |

---

## 三、头发与布料物理防抖

长发、宽袖、裙摆与飘带采用固定步长（`90 / 120 Hz`）**XPBD（基于位置的动力学）**解算：每步先按惯性与重力积分质点位置，再依次施加骨长、最大弯折角与身体胶囊碰撞约束，单角色 CPU 开销控制在 `0.21 ~ 0.66 ms/帧`。

解决角色停步后袖带抽动、互相弹飞的关键在三处修正：

1. **剔除防穿插外推引入的假速度**：XPBD 通过 `当前位置 − 上一帧位置` 反推速度，两条飘带互相推开防穿模时，下一帧会把这段位置修正误当成反弹速度，导致越弹越猛。修正方式是保留推开后的位置防穿模，但在反推速度时扣除沿接触面法线外推的位移分量，并叠加小幅残余衰减；
2. **多子步时按时间插值挂点与碰撞胶囊**：低帧率（如 30 fps）下单帧会连续运行 3 次 90 Hz 子步；若全部喂入帧末位姿，第 1 子步的瞬移会把短挂件直接甩翻。将角色位移、动画目标与身体胶囊按 `1/3`、`2/3`、`3/3` 插值喂给各子步，急停急转依然平稳；
3. **短挂件严格取同一条物理边求朝向**：几厘米长的分叉短穗若父节点取渲染坐标、子节点取解算坐标，毫米级误差即放大为剧烈旋转抖动；两端统一取同一条物理求解边计算朝向即可消除。

| 常规位置求解（停稳后袖带互推甩圈）                                              | 剔除穿插假速度 + 晃动衰减（稳贴袖边）                                           |
|:-------------------------------------------------------------------------------:|:-------------------------------------------------------------------------------:|
| ![袖带防抖前](/media/endfield/09_character_animation_physics_3c/cloth_si_01_before.jpg) | ![袖带防抖后](/media/endfield/09_character_animation_physics_3c/cloth_si_02_after.jpg) |

---

## 四、探索双曲线摇臂镜头

固定长度圆弧摇臂难以兼顾街景宽阔度与角色屏高。探索相机改用 **`58°` 宽视野 + 随俯仰角查表的双曲线摇臂**，将相机偏移拆为水平后拉距离（`backArm`）与竖直抬升高度（`verticalArm`）两条独立曲线：

- **平视逛街**：水平摇臂收近至 `3.17 m`，配合 `58°` 宽视场同时容纳街道建筑，并将角色维持在 `41.1%` 屏高；
- **俯角 `35°` 俯瞰**：摇臂自动拉远至 `4.61 m`，切为宽阔鸟瞰构图。

![固定圆弧摇臂与双曲线非定长摇臂对比](/media/endfield/09_character_animation_physics_3c/diag_camera_arms.png)

```csharp
// 按当前俯仰角反查曲线进度 s，分别读取水平后拉距离与竖直抬升高度
float   s            = LookupPhaseByPitch(pitchDeg);
float   backDist     = backArmCurve.Evaluate(s) * zoom;
float   heightOffset = 0.25f + verticalArmCurve.Evaluate(s) * zoom;
Vector3 desiredEye   = aimPoint - horizontalForward * backDist + Vector3.up * heightOffset;
```

| 常规跟随（`46°` / 定长 `4.40 m`）                                 | 探索跟随（`58°` / 收至 `3.17 m`）                                       | 抬高俯角 `35°`（拉远至 `4.61 m`）                                |
|:-----------------------------------------------------------------:|:-----------------------------------------------------------------------:|:----------------------------------------------------------------:|
| ![常规镜头](/media/endfield/wuling_exploration_camera/legacy.jpg)         | ![探索镜头](/media/endfield/wuling_exploration_camera/exploration.jpg)          | ![高俯角镜头](/media/endfield/wuling_exploration_camera/raised.jpg)      |

---

## 五、技能特效与终结技两秒切场演出

### 1. 多角色技能特效

各角色雷剑阵、星轨飞蝶、冰晶尖刺与爆发特效由动作帧事件精准触发，并通过对象池复用消除高频施法时的 GC 卡顿：

| 庄方仪 · 雷霆剑柱                                                               | 决 · 星轨飞蝶                                                               | 伊冯 · 冰晶尖刺                                                                | 别礼 · 寒冰终结                                                                      |
|:-------------------------------------------------------------------------------:|:---------------------------------------------------------------------------:|:------------------------------------------------------------------------------:|:------------------------------------------------------------------------------------:|
| ![庄方仪终结技](/media/endfield/roster_official_vfx_all/zhuangfy_ultimate_pillar.jpg)   | ![决连携技](/media/endfield/roster_official_vfx_all/jue_combo_butterfly.jpg)        | ![伊冯战技](/media/endfield/roster_official_vfx_all/yvonne_skill_vfxice.jpg)           | ![别礼终结技](/media/endfield/roster_official_vfx_lastrite/lastrite_06_ultimate_zero.jpg)   |

### 2. 终结技两秒切场演出

在大世界任意角落无缝释放水墨大招，需同时屏蔽杂乱街景并保证角色不受树荫背光影响：

1. **0 帧切相机图层，不切场景**：大招启动当帧不卸载地图、不传送角色，仅切换主相机 `Culling Mask`，只渲染专属演出层（水墨天幕山峰、角色本体、354 根骨骼驱动的墨龙与腕部毛笔）；演出结束或闪避打断当帧切回图层即可瞬间返回大世界；
2. **`0.4 s` 快退拉镜**：镜头先贴至 `1.68 m`（窄焦 `24.4°`）拍抬笔手腕与面部特写，随后在 `0.4 s` 内迅速后退至 `14.1 m`（`32.3°`），收进盘旋墨龙与水墨远山；
3. **13 支专属分镜灯 + 锁定曝光**：演出期间跳过室外雾、锁定手动曝光并关闭大世界太阳光，切入专属主光与 13 支局部补光/轮廓光——前半段打亮人脸特写，墨龙入画瞬间切换为龙头顶光与边缘光，确保在地图任意位置成片一致。

| 演出帧点 | 原作参考                                                                     | 沿用城市环境光                                                                   | 切入专属分镜灯                                                                    |
|:---------|:----------------------------------------------------------------------------:|:--------------------------------------------------------------------------------:|:---------------------------------------------------------------------------------:|
| 抬笔特写 | ![特写参考](/media/endfield/09_character_animation_physics_3c/ult_f18_01_ref.jpg)    | ![特写城市光](/media/endfield/09_character_animation_physics_3c/ult_f18_02_world.jpg)    | ![特写分镜灯](/media/endfield/09_character_animation_physics_3c/ult_f18_03_cutin.jpg)     |
| 墨龙入画 | ![墨龙参考](/media/endfield/09_character_animation_physics_3c/ult_f50_01_ref.jpg)    | ![墨龙城市光](/media/endfield/09_character_animation_physics_3c/ult_f50_02_world.jpg)    | ![墨龙分镜灯](/media/endfield/09_character_animation_physics_3c/ult_f50_03_cutin.jpg)     |

---

## 六、参考资料

- Matthias Müller, Bruno Heidelberger, Marcus Hennix & John Ratcliff (2007), *Position Based Dynamics*, Journal of Visual Communication and Image Representation
- Miles Macklin, Matthias Müller & Nuttapong Chentanez (NVIDIA, MIG 2016), *XPBD: Position-Based Simulation of Compliant Constrained Dynamics*
- Unity 官方文档：[Animation Rigging & Generic Avatar](https://docs.unity3d.com/2022.3/Documentation/Manual/GenericAnimations.html)

> **素材声明**：本文涉及的《明日方舟：终末地》角色模型、骨骼动作、武器、特效与镜头配置仅用于个人技术研究、实时渲染与客户端学习及非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
