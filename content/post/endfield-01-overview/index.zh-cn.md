---
title: 【技术分享】还原《终末地》（一）：展示与总览
description: 在 Unity 2022 / URP 14 中还原《明日方舟：终末地》人物与场景材质、全局光照、大世界地编、水体、植被、雾气与 3C 的系列展示与总览。
date: 2026-12-18T10:10:00+08:00
slug: endfield-01-overview
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

## 展示

<video playsinline preload="metadata" src="/media/endfield/01_wuling_showcase_1080p60.mp4" controls style="width:100%;border-radius:6px;"></video>

### 官方实机 vs URP 还原效果对照

| 官方实机                                                                          | URP 还原                                                                                 |
|:---------------------------------------------------------------------------------:|:----------------------------------------------------------------------------------------:|
| ![武陵城建筑与连廊官方](/media/endfield/03_scene_gi_ao_shadows/spot_1818_ref.jpg)         | ![武陵城建筑与连廊还原](/media/endfield/03_scene_gi_ao_shadows/spot_1818_ours.jpg)               |
| ![武陵城花树街道官方](/media/endfield/03_scene_gi_ao_shadows/spot_1821_ref.jpg)           | ![武陵城花树街道还原](/media/endfield/03_scene_gi_ao_shadows/spot_1821_ours.jpg)                 |
| ![景玉谷油菜花田官方](/media/endfield/03_scene_gi_ao_shadows/spot_1820_ref.jpg)           | ![景玉谷油菜花田还原](/media/endfield/03_scene_gi_ao_shadows/spot_1820_ours.jpg)                 |
| ![武陵城龙雕商业广场官方](/media/endfield/render_suite_refs/ow_05_dragon_plaza_ref.jpg)   | ![武陵城龙雕商业广场还原](/media/endfield/03_scene_gi_ao_shadows/shadow_leak_02_after.jpg)       |
| ![武陵城石碑林荫道官方](/media/endfield/render_suite_refs/inscribed_stone_retail_ref.jpg) | ![武陵城石碑林荫道还原](/media/endfield/01_overview_comparisons/inscribed_stone_retail_ours.jpg) |
| ![武陵城龙雕水池官方](/media/endfield/render_suite_refs/dragon_pool_ref.jpg)              | ![武陵城龙雕水池还原](/media/endfield/01_overview_comparisons/dragon_pool_ours.jpg)              |
| ![武陵城中轴运河水闸官方](/media/endfield/render_suite_refs/canal_outlets_ref.jpg)        | ![武陵城中轴运河水闸还原](/media/endfield/01_overview_comparisons/canal_outlets_ours.jpg)        |

### 人物渲染展示

<video playsinline preload="metadata" src="/media/endfield/characters.mp4" controls style="width:100%;border-radius:6px;"></video>

![多角色实时渲染效果展示](/media/endfield/character_rendering_breakdown/showcase_extra_characters.png)

### 场景渲染展示

<video playsinline preload="metadata" src="/media/endfield/03_scene_gi_ao_shadows/01_openworld_gi_ao_shadow_layers.mp4" controls style="width:100%;border-radius:6px;"></video>

### 地编层次展示

<video playsinline preload="metadata" src="/media/endfield/04_world_building_lod/01_canola_world_building_layers.mp4" controls style="width:100%;border-radius:6px;"></video>

## 制作流程

### 技术栈

Unity 2022，URP 14，HLSL

### 工具

使用 Unity MCP + Antigravity（Gemini Neon）+ Codex（GPT 6.2 Astra）完成，并额外用到了图形分析与 Shader 调试工具。

整个工程是一个非常庞大的工程。在 AI 时代前的工作量是不可想象的。但是在现在，借助前沿大模型的帮助，这变成了可能。

## 技术拆解

涉及方面比较多，拆解部分计划通过一系列专栏来拆解。

- [【技术分享】还原《终末地》（二）：人物渲染](/blog/endfield-02-character-rendering)
- [【技术分享】还原《终末地》（二）（下）：角色湿身、积雪效果](/blog/endfield-02b-character-rain-snow)
- [【技术分享】还原《终末地》（三）：场景全局光照、环境光遮蔽与阴影](/blog/endfield-03-scene-gi-ao-shadows)
- [【技术分享】还原《终末地》（四）：大世界地编、LOD 与百万物件加载](/blog/endfield-04-world-building-lod)
- [【技术分享】还原《终末地》（五）：场景水体渲染——光照、波纹、水花与水流](/blog/endfield-05-scene-water)
- [【技术分享】还原《终末地》（六）：场景植被渲染——草木着色、风动交互、落花落叶与 GPU Instancing](/blog/endfield-06-scene-foliage)
- [【技术分享】还原《终末地》（七）：场景雾气、大气透视与丁达尔效应](/blog/endfield-07-scene-fog-tyndall)
- [【技术分享】还原《终末地》（八）：场景材质、金属反射、室内光照、局部灯与贴花](/blog/endfield-08-scene-materials-indoor-lights)
- [【技术分享】还原《终末地》（九）：人物骨骼动画、布料物理、技能特效与 3C](/blog/endfield-09-character-animation-physics-3c)

## 自荐

作者是香港中文大学（深圳）28 届本科生，目前在司内日常实习，春节后需先回校完成学业，**5 月中旬之后**可以重新到岗。意向 **游戏客户端 / 图形研发 / TA** 方向，如果有团队或项目组愿意在暑期实习捞捞我，非常欢迎联系，或者到时候在人才库里捞一下~

- 微信号：`hskc20060708`
- 邮箱：`1450431082@qq.com`

![](/media/endfield/character_rendering_breakdown/author_contact_card.jpg)

---

> **素材声明**：本文涉及的《明日方舟：终末地》角色模型、场景资产、配乐与环境参数仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
