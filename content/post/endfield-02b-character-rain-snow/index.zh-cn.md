---
title: 【技术分享】还原《终末地》（二）（下）：角色湿身、积雪效果
description: 拆解角色淋雨湿身与积雪渲染：按孔隙度分化响应、单层网格湿身丝织透肉、Bind-Pose 程序化水珠与蛇形水流、朝上粉雪与双层错相地面涟漪。
date: 2026-12-18T10:08:00+08:00
slug: endfield-02b-character-rain-snow
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文是《还原〈终末地〉》角色渲染的下篇，聚焦角色淋雨与积雪。

---

## 一、先看实机效果

<video playsinline preload="metadata" src="/media/endfield/10_character_rain_snow/character_rain_snow_showcase.mp4" controls style="width:100%;border-radius:6px;"></video>

| 晴天基准                                                         | 淋雨湿身                                                        | 积雪                                                            |
|:----------------------------------------------------------------:|:---------------------------------------------------------------:|:---------------------------------------------------------------:|
| ![祀晴天基准](/media/endfield/10_character_rain_snow/hero_si_clear.jpg)  | ![祀淋雨效果](/media/endfield/10_character_rain_snow/hero_si_rain.jpg)  | ![祀积雪效果](/media/endfield/10_character_rain_snow/hero_si_snow.jpg)  |
| ![决晴天基准](/media/endfield/10_character_rain_snow/hero_jue_clear.jpg) | ![决淋雨效果](/media/endfield/10_character_rain_snow/hero_jue_rain.jpg) | ![决积雪效果](/media/endfield/10_character_rain_snow/hero_jue_snow.jpg) |

---

## 二、整体架构与原始贴图

整套雨雪系统由四张线性贴图与程序化水珠层共同驱动，在主光照前按材质类别统一修正表面参数：

```mermaid
flowchart LR
    A["静止 Bind-Pose 坐标<br/>（动作与转身不漂移）"] --> B["四张公共天气贴图 + 程序化滑落水珠<br/>水渍 / 水痕 / 粉雪 / 涟漪"]
    B --> C["按材质分化响应<br/>丝织透肉 · 皮革金属凸透镜水珠 · 皮肤细水丝 · 朝上积雪"]
    C --> D["角色主光照 "]
```

### 1. 按孔隙度分化材质响应

- **多孔布料**：水分渗入纤维导致光线多次吸收，反照率按水渍斑块最高压暗 `46%`；
- **光滑皮革与金属**：底色几乎不吸水发黑，加入程序化生成的水渍与滑落的水珠；
- **头发**：发色压深，高光带宽收紧。

| 金属表面水珠高光                                                                                                  |
|:-----------------------------------------------------------------------------------------------------------------:|
| <img src="/media/endfield/10_character_rain_snow/real_ref_drops_metal.jpg" title="" alt="金属表面水珠高光" width="268" /> |

<img title="" src="/media/endfield/10_character_rain_snow/closeup_jue_rain.jpg" alt="皮衣与金属饰件水痕水珠近景" width="294" />

### 2. 四张原始贴图通道

| 图① 微水珠与浸湿斑块图（`T_actor_common_rain_01_M`）                            | 图② 竖向蛇形水痕图（`T_actor_common_rain_02_M`）                            |
|:-------------------------------------------------------------------------------:|:---------------------------------------------------------------------------:|
| ![微水珠与浸湿斑块通道](/media/endfield/10_character_rain_snow/tex_rain01_channels.jpg) | ![竖向蛇形水痕通道](/media/endfield/10_character_rain_snow/tex_rain02_channels.jpg) |

| 图③ 团状粉雪贴图（`T_actor_common_snow_01_M`）                          | 图④ 地面 4×4 扩散涟漪序列帧（`T_rainripple_01_M`）                   |
|:-----------------------------------------------------------------------:|:--------------------------------------------------------------------:|
| ![团状粉雪通道](/media/endfield/10_character_rain_snow/tex_snow01_channels.jpg) | ![4x4 涟漪序列帧](/media/endfield/10_character_rain_snow/tex_ripple_4x4.jpg) |

---

## 三、湿身织物

| 干燥状态                                                                   | 淋雨湿身                                                                   |
|:--------------------------------------------------------------------------:|:--------------------------------------------------------------------------:|
| ![别礼胸前黑丝干燥](/media/endfield/10_character_rain_snow/lastrite_dry_chest.jpg) | ![别礼胸前黑丝湿身](/media/endfield/10_character_rain_snow/lastrite_wet_chest.jpg) |

双层半透明网格容易穿模和排序出错，这里只用**单层不透明网格**配合两步光学近似完成：

![干燥与湿身丝织物透肉光路原理](/media/endfield/10_character_rain_snow/diag_wet_silk_sheer.png)

1. **视角厚度透肉**：按 `1 - N·V` 模拟视线穿过纤维的光程，前文已提到。
2. **有机湿斑贴肤变透与丝光收紧**：干燥纤维间的空气（`n = 1.0`）会产生强漫散射；浸水后水膜（`n = 1.33`）填满缝隙，用**图①** `A` 通道驱动做出湿润区域，在湿透区域压低正面丝袜覆盖权重 `blend`（贴肉透出更暖的底层肤色）、同时把粗糙度压低并保留各向异性高光。

```hlsl
// 按图① A 通道压低正面覆盖率：湿透区贴肤透肉
float stockWet = saturate(wetMask * 0.92 + rainWet * 0.18);
float wetBlend = s.stockingBlend * lerp(1.0, 0.36, stockWet * (1.0 - s.stockingBlend * 0.48));
half3 wetSkin  = s.preStockingAlbedo * lerp(_StockingDryColor.rgb, _StockingWetColor.rgb, stockWet) * lerp(1.0, 0.84, stockWet);
half3 wetEdge  = _StockingColor.rgb * lerp(1.0, 0.52, stockWet);
s.albedo       = lerp(s.preStockingAlbedo, lerp(wetSkin, wetEdge, wetBlend), _StockingStrength);

// 湿润处粗糙度收紧，保留适度各向异性湿润丝光
s.roughness    = lerp(lerp(s.roughness, min(s.roughness, 0.15), stockWet * 0.85), 0.03, waterMask);
lobe += clamp(stockingAniso, 0.0, 20.0) * lerp(_StockingSpecular, max(_StockingWetSpecular, min(_StockingSpecular * 0.38, 1.15)), stockWet) * _StockingStrength;
```

---

## 四、皮肤水珠与水流

| 决 · 干燥皮肤                                                  | 决 · 淋雨湿身                                                      |
|:--------------------------------------------------------------:|:------------------------------------------------------------------:|
| ![决侧身干燥](/media/endfield/10_character_rain_snow/jue_side_dry.jpg) | ![决侧身湿身水珠](/media/endfield/10_character_rain_snow/jue_side_wet.jpg) |

| 图① 微水珠与浸湿斑块图（`T_actor_common_rain_01_M`）                            | 图② 竖向蛇形水痕图（`T_actor_common_rain_02_M`）                            |
|:-------------------------------------------------------------------------------:|:---------------------------------------------------------------------------:|
| ![微水珠与浸湿斑块通道](/media/endfield/10_character_rain_snow/tex_rain01_channels.jpg) | ![竖向蛇形水痕通道](/media/endfield/10_character_rain_snow/tex_rain02_channels.jpg) |

做出贴合曲面、动静分明的立体水珠与水流，核心链路分四步：

```mermaid
flowchart LR
    A["静止 Bind-Pose 3D 坐标<br/>pow3 斑块 · pow10 锐利水珠"] --> B["两层程序化不对称水滴<br/>+ 滑落水珠"]
    A --> C["图② T_actor_common_rain_02_M<br/>静止 RG/B 水道 × 滚动 A 流罩"]
    B --> D["法线相加 · 遮罩取 max"]
    C --> D
    D --> E["仅写入 specularNormalWS<br/>面部 SDF 洁净保护"]
```

1. **投影**：用角色未蒙皮的 Bind-Pose 坐标采样。

2. **水珠**：两层程序化的原位出现与蒸发的静止水珠，再叠加一层竖向滑落水珠。

3. **水流效果**：对**图②（`T_actor_common_rain_02_M`）**采样两次——静止 UV 取 `RG / B` 得到弯曲水道，向上滚动 UV 取 `A` 通道驱动水道法线鼓起，做出真实的水流效果。

   <video playsinline preload="metadata" src="/media/endfield/10_character_rain_snow/rain_flow_closeup.mp4" controls loop muted style="max-width:312px;width:100%;border-radius:6px;"></video>

4. **法线合并**：水珠与水道在采样阶段互不依赖，最后直接把两者的法线偏移相加、遮罩取 `max` 合成。

5. **皮肤**：身体皮肤仅基础粗糙度轻降至 `0.27`；面部（Face SDF）直接屏蔽水滴，保持干净通透。

| 实拍参考 · 凸面水珠高光与折射                                                 | 实拍参考 · 竖直水滴与水痕                                                       |
|:-----------------------------------------------------------------------------:|:-------------------------------------------------------------------------------:|
| ![织物凸面水珠实拍](/media/endfield/10_character_rain_snow/real_ref_drops_fabric.jpg) | ![竖直水滴与水痕实拍](/media/endfield/10_character_rain_snow/real_ref_rain_streaks.jpg) |

```hlsl
// 1. 物理米制滑落水珠：所有距离按真实米计算，杜绝窄高格子拉伸变形
float localXM  = gv.x * cellSizeM.x - wiggleM;
float localYM  = (gv.y - dropYCell) * cellSizeM.y;
float2 headP   = float2(localXM * 1.08, localYM * (localYM < 0.0 ? 1.12 : 0.72));
float headMask = smoothstep(1.0, 0.72, length(headP) / headRadM) * cellFade;

// 2. 图② 蛇形水道：纯滚动流罩驱动法线鼓起，与水珠法线相加、遮罩取 max
float4 streakStatic = SampleSidePlane(_CharacterRainStreakTex, sideUV);
float  flowMask     = smoothstep(0.08, 0.65, SampleSidePlane(_CharacterRainStreakTex, sideUV + float2(0, scrollY)).a);
float2 waterNXY     = beadDomeXY + (streakStatic.rg * 2.0 - 1.0) * (0.10 + 1.55 * flowMask) * rivuletIntensity;
float  waterMask    = saturate(max(dropMask, streakMask));

// 3. 身体皮肤微影 + 高光法线（面部 SDF 跳过水滴）
float lowerEdgeRing = smoothstep(0.42, 0.05, beadHeight) * dropMask * saturate(-beadDomeXY.y * 0.65 + 0.45);
s.albedo           *= (1.0 - lowerEdgeRing * 0.14);
s.roughness         = lerp(skinWetRough, 0.032, waterMask);
s.specularNormalWS  = SafeNormalize(lerp(s.specularNormalWS, BuildWaterNormalWS(waterNXY), waterMask));
```

---

## 五、积雪

| 图③ 团状粉雪贴图（`T_actor_common_snow_01_M`）                          | 图④ 地面 4×4 扩散涟漪序列帧（`T_rainripple_01_M`）                   |
|:-----------------------------------------------------------------------:|:--------------------------------------------------------------------:|
| ![团状粉雪通道](/media/endfield/10_character_rain_snow/tex_snow01_channels.jpg) | ![4x4 涟漪序列帧](/media/endfield/10_character_rain_snow/tex_ripple_4x4.jpg) |

在角色身上做出立体积雪，同样按通道一步步合成：

```mermaid
flowchart LR
    A["角色静止 3D 坐标<br/>三平面采样图③粉雪图"] --> B["图③ B 通道（团块高度）<br/>+ 朝上法线 N.y + 靴口抬升"]
    B --> C["smoothstep 截断<br/>得到肩领 / 发冠 / 靴口积雪遮罩"]
    A --> D["图③ RG 通道：扰动切线空间法线<br/>图③ A 通道：未积雪部分压暗"]
    C --> E["混入冷白粉雪 · 金属度归零<br/>粗糙度拉至 0.88 + 雪晶微闪"]
    D --> E
```

1. **高度图叠加朝上法线，算出积雪范围**：把表面朝上分量 `restN.y` 与 `B` 通道相加，再给脚底 `0.3 m` 内的靴口补一层踩雪抬升，最后用 `smoothstep` 按当前积雪强度截断。
2. **用图③ `RG` 与 `A` 通道改造材质质感**：在积雪遮罩内，用**图③**的 `RG` 通道沿网格切线空间扰动表面法线做出积雪起伏，同时把反照率混向冷白、金属度清零、粗糙度拉高到 `0.88` 抹掉原金属/皮衣反光；未积雪的周边布料则用**图③**的 `A` 通道轻微压暗，做出寒霜效果。

| 实拍参考 · 朝上面自然积雪                                                      |
|:------------------------------------------------------------------------------:|
| ![雕像朝上面自然积雪](/media/endfield/10_character_rain_snow/real_ref_snow_upward.jpg) |

```hlsl
// 1. 三平面采样 图③ T_actor_common_snow_01_M（RG=颗粒法线, B=团块高度, A=寒霜遮罩）
float4 snowTex    = SampleTriplanar(_CharacterSnowEffectTex, restPos * snowTile, triW);

// 2. 朝上法线 + 团块高度 + 靴口踩雪抬升，截断得到自然团状积雪遮罩
float  hemKickup  = smoothstep(0.32, 0.08, restPos.y) * snowCov * 0.42;
float  snowHeight = (restN.y * 0.65 + 0.35) + snowTex.b;
float  snowMask   = smoothstep(thresh, thresh + 0.35, snowHeight);

// 3. 扰动粉雪法线，压暗周边寒霜，积雪区转为高粗糙度哑光粉雪
float3 snowNWS     = PerturbTangentNormal(s.normalWS, snowTex.rg * 2.0 - 1.0, snowMask);
s.normalWS         = SafeNormalize(lerp(s.normalWS, snowNWS, snowMask * 0.85));
s.albedo           = lerp(s.albedo * (1.0 - 0.14 * snowCov * snowTex.a), half3(0.92, 0.95, 0.99), snowMask);
s.metallic         = lerp(s.metallic, 0.0, snowMask);
s.roughness        = lerp(s.roughness, 0.88, saturate(snowMask * 3.0));
```

## 地面

雪天地面直接平铺**图③**生成起伏雪面；雨天地面则对**图④**的 4×4 涟漪序列帧做**双层错相插值**：

- **帧间插值**：同时采样当前帧与下一帧并按小数进度线性混合，让 16 帧扩散动画连续平滑；
- **双层错相**：在同一块地面叠加采样两次，错开平铺大小、位置偏移、播放速度与初始相位，消除单层序列帧齐刷刷重复出现的周期感。

```hlsl
// 两层错开大小、偏移、速度与初始相位，再叠加法线
float2 n1 = SampleRippleFlipbook4x4(xz * 0.52,                     timeSec * 0.85);
float2 n2 = SampleRippleFlipbook4x4(xz * 0.79 + float2(0.37, 0.61), timeSec * 1.05 + 0.43);
float2 rippleN = n1 + n2 * 0.85;
```

| 实拍参考 · 雨滴水洼涟漪                                                     | 雨天地面                                                                     | 雪天地面                                                                             |
|:---------------------------------------------------------------------------:|:----------------------------------------------------------------------------:|:------------------------------------------------------------------------------------:|
| ![真实雨滴水洼同心涟漪](/media/endfield/10_character_rain_snow/real_ref_puddle.jpg) | ![雨天摄影棚地面涟漪](/media/endfield/10_character_rain_snow/floor_rain_ripples.jpg) | ![雪天摄影棚粉雪地面与靴口积雪](/media/endfield/10_character_rain_snow/floor_snow_drift.jpg) |

---

## 六、参考资料

- 实拍参考图来源（Wikimedia Commons）：
  - 多孔表面干湿对比：[Wet sand and drier sand](https://commons.wikimedia.org/wiki/File:Wet_sand_and_drier_sand_-_geograph.org.uk_-_5491569.jpg)（CC BY-SA 2.0）
  - 金属表面水珠：[Water drops on metal](https://commons.wikimedia.org/wiki/File:Water_drops_on_metal.jpg)（Public domain）
  - 织物凸面水珠：[Water droplet lying on a damask](https://commons.wikimedia.org/wiki/File:Water_droplet_lying_on_a_damask.jpg)（CC BY-SA 4.0）
  - 竖直水滴与水痕：[Raindrops on a window](https://commons.wikimedia.org/wiki/File:Raindrops_on_a_window.jpg)（CC BY-SA 4.0）
  - 朝上面自然积雪：[Snow-covered Christopher Columbus statue in Belgrave Square](https://commons.wikimedia.org/wiki/File:Snow-covered_Christopher_Columbus_statue_in_Belgrave_Square.jpg)（CC BY-SA 2.0，经裁切）
  - 雨滴水洼涟漪：[Rain on a puddle in Tuntorp 2](https://commons.wikimedia.org/wiki/File:Rain_on_a_puddle_in_Tuntorp_2.jpg)（CC BY-SA 4.0）

> **素材声明**：本文涉及的《明日方舟：终末地》角色模型、动作与贴图资产仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
