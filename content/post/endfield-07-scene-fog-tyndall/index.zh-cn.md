---
title: 【技术分享】还原《终末地》（七）：场景雾气、大气透视与丁达尔效应
description: 拆解《终末地》近中远三段空气分层：天空一阶球谐近景体积雾、有界高度雾防深谷爆炸、天空盒与远山共用空气传输、世界空间 16 步丁达尔光柱。
date: 2026-12-18T10:03:00+08:00
slug: endfield-07-scene-fog-tyndall
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》开放世界的近景体积雾、有界高度雾、天空地平线融合与穿林丁达尔光柱。

---

## 一、先看实机

<img src="/media/endfield/03_scene_gi_ao_shadows/spot_1820_ours.jpg" title="" alt="景玉谷雾气与大气透视实机" width="342" />

---

## 二、近、中、远三段空气分层

```mermaid
flowchart LR
    A["① 近景体积雾<br/>脚下至 ~200 m · 贴地晨雾与受天光影响"] --> D["统一空气传输合成<br/>场景物体与天空盒共用"]
    B["② 远景高度雾<br/>从近雾终点向后接续 · 拉开山谷层次"] --> D
    C["③ 大气透视<br/>远山偏青灰 + 太阳方向泛暖白光晕"] --> D
    D --> E["半分辨率阴影步进丁达尔光柱<br/>叠加回 HDR 画面"]
```

---

## 三、近景体积雾

### 1. 天空方向光驱动与近密远疏积分

固定灰白色的雾会让背阴崖壁与暗廊前同样泛白发灰。这里分两步计算近景体积雾：

1. **按视线方向采样天空一阶球谐**：用区域天空球谐（平均亮度 + 主方向）沿视线求散射光强——顺着开阔天空方向看偏亮通透，面向背光岩壁自动压深；
2. **视线按 `t²` 近密远疏拆成 4 段**：近处步长更细以保留贴地晨雾层次，逐段计算透射率 `T = exp(-density * ds)` 与雾光散射并一路累乘。

```hlsl
// 1. 按视线方向采样天空一阶球谐，决定雾光亮度
float4 shDir       = float4(rayDir * anisotropyG, 1.0);
float3 skySH       = float3(dot(_SkySH_R, shDir), dot(_SkySH_G, shDir), dot(_SkySH_B, shDir));
float3 skyLighting = max(0.0, skySH * (indirectFactor * skyScatterIntensity * INV_PI));

// 2. 视线按 t² 拆成近密远疏 4 段，逐段累积散射雾光与剩余透射率
[unroll] for (int s = 0; s < 4; s++)
{
    float t0 = s * 0.25, t1 = (s + 1) * 0.25;
    float ds = lengthVF * (t1 * t1 - t0 * t0);
    float density = SampleTwoLayerHeightDensity(y, dy);
    float T       = exp(-density * ds);

    float wLen = (density * ds > 0.001) ? (1.0 - T) / density : ds * (1.0 - 0.5 * density * ds);
    vfScatter += vfTrans * nearFade * (fogEmissive + density * fogAlbedo * skyLighting) * wLen;
    vfTrans   *= lerp(1.0, T, nearFade);
}
```

### 2. 有界高度雾：防止深谷雾密度爆炸

标准指数高度雾 $\rho(y) = \rho_0 e^{-(y - H_0) f}$ 在大高差深谷里存在下界爆炸问题：当玩家下到低于基准海拔 $H_0$ 的深谷瀑布（$y < H_0$）时，指数变为正数，雾密度暴涨几十倍，整座峡谷糊成一片白墙。

解法是对低于基准面 $H_0$ 的高度直接封顶，锁定为常数密度 $\rho_0$：

$$\rho(y) = \rho_0 \cdot e^{-\max(0,\ y - H_0)\cdot f}$$

![高度雾无下界爆炸与分段封顶曲线对比](/media/endfield/07_scene_fog_tyndall/diag_height_fog_clamp.png)

| 无下界指数高度雾（低谷密度爆炸成白墙）                       | 分段有界高度雾（贴池晨雾，对岸清晰）                       |
|:------------------------------------------------------------:|:----------------------------------------------------------:|
| ![无下界白墙](/media/endfield/05_fog/before_deep_basin_whiteout.png) | ![有界解析积分](/media/endfield/05_fog/after_deep_basin_fixed.png) |

---

## 四、天空盒与远山融合

远山蒙上青灰空气雾后，若天空盒绕过雾气计算，山脊与天底之间会出现一条偏深偏硬的断层。只需给天空盒赋予当前区域的等效远距（如武陵城约 `3.3 km`），沿视线构造虚拟世界坐标 `skyPos`，与远山调用同一套 `ApplyAirTransfer` 即可抹平天际线接缝：

```hlsl
// 天空盒与远山共用同一套空气传输函数，抹平地平线断层
float3 skyPos = GetCameraPositionWS() + viewDir * regionalSkyDistance;
return half4(ApplyAirTransfer(SampleSkyAndClouds(viewDir), skyPos), 1.0);
```

| 天空绕过空气传输（山脊后天底发暗断层）                            | 天空与远山共用空气传输（天际线自然融合）                         |
|:-----------------------------------------------------------------:|:----------------------------------------------------------------:|
| ![地平线断层](/media/endfield/07_scene_fog_tyndall/horizon_01_before.jpg) | ![地平线融合](/media/endfield/07_scene_fog_tyndall/horizon_02_after.jpg) |

---

## 五、穿林丁达尔光柱

屏幕空间 2D 径向模糊在太阳转出屏幕后会瞬间失效，这里改为**世界空间 16 步阴影步进**：

![世界空间 16 步阴影步进切割丁达尔光柱](/media/endfield/07_scene_fog_tyndall/diag_godray_march.png)

1. **沿视线 16 步查主光阴影**：每步将空气点 `p` 投影到太阳阴影图（`MainLightRealtimeShadow`），被树冠/屋檐遮挡返回 `0`、叶缝透光返回 `1`，无论太阳是否在屏幕内都稳定切出立体光柱；
2. **Henyey-Greenstein 前向散射**：乘上迎光相函数，视线越贴近太阳方向光柱越明亮通透；
3. **半分辨率抖动 + 深度边缘保护去噪**：在半分辨率下以 IGN 抖动起点消除 16 步分层条带，随后做按深度差加权的边缘保护模糊（避免光柱糊穿前景树干或角色边缘），再叠加回 HDR 画面。

```hlsl
// 半分辨率世界空间 16 步阴影步进
float phase      = HenyeyGreenstein(dot(rayDir, mainLight.direction), anisotropyG);
float stepLength = (endDist - startDist) / 16.0;
float jitter     = InterleavedGradientNoise(pixelPos);
float transmittance = 1.0, sunScatter = 0.0;

[loop] for (int j = 0; j < 16; ++j)
{
    float3 p      = camPos + rayDir * (startDist + (j + jitter) * stepLength);
    float  stepT  = exp(-0.5 * extinctionScale * MeanTwoLayerHeightDensity(y, dy) * stepLength);
    float  sunVis = MainLightRealtimeShadow(TransformWorldToShadowCoord(p)); // 挡住=0，缝隙透光=1

    sunScatter    += transmittance * nearFade * (1.0 - stepT) * sunVis;
    transmittance *= lerp(1.0, stepT, nearFade);
}
return half4(sunScatter * phase * shaftIntensity * mainLight.color * shaftTint, 0);
```

---

## 六、参考资料

- Sébastien Hillaire (Epic Games, EGSR 2020), [A Scalable and Production Ready Sky and Atmosphere Rendering Technique](https://sebh.github.io/publications/egsr2020.pdf)（天空 LUT 与大气透视框架）
- Carsten Wenzel (Crytek, GDC 2007), *Real-Time Atmospheric Effects in Games Revisited*（指数高度雾解析积分）
- Bart Wronski (Ubisoft, SIGGRAPH 2014), *Volumetric Fog: Unified Compute Shader-Based Solution to Atmospheric Scattering*（体积雾与阴影步进）
- Louis G. Henyey & Jesse L. Greenstein (1941), *Diffuse radiation in the Galaxy*, The Astrophysical Journal（前向散射相函数）
- Jorge Jimenez (Activision, SIGGRAPH 2014), *Next Generation Post Processing in Call of Duty: Advanced Warfare*（Interleaved Gradient Noise）

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产、大气与环境体积参数仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
