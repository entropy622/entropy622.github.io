---
title: 【技术分享】还原《终末地》（三）：场景全局光照、环境光遮蔽与阴影
description: 拆解《终末地》大世界光照三尺度管线：双层 3D 体素 IrradianceVolume、单 Pass 64 样本软阴影、屏幕空间接触阴影、XeGTAO 与 10 段骨骼胶囊遮蔽。
date: 2026-12-18T10:07:00+08:00
slug: endfield-03-scene-gi-ao-shadows
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》大世界场景的间接光照、太阳软阴影与近景遮蔽。

---

## 一、先看实机

<video playsinline preload="metadata" src="/media/endfield/03_scene_gi_ao_shadows/01_openworld_gi_ao_shadow_layers.mp4" controls style="width:100%;border-radius:6px;"></video>

| 官方实机                                                                  | URP 还原                                                                   |
|:-------------------------------------------------------------------------:|:--------------------------------------------------------------------------:|
| ![武陵城建筑与连廊官方](/media/endfield/03_scene_gi_ao_shadows/spot_1818_ref.jpg) | ![武陵城建筑与连廊还原](/media/endfield/03_scene_gi_ao_shadows/spot_1818_ours.jpg) |
| ![武陵城花树街道官方](/media/endfield/03_scene_gi_ao_shadows/spot_1821_ref.jpg)   | ![武陵城花树街道还原](/media/endfield/03_scene_gi_ao_shadows/spot_1821_ours.jpg)   |
| ![景玉谷官方](/media/endfield/03_scene_gi_ao_shadows/spot_1820_ref.jpg)           | ![景玉谷还原](/media/endfield/03_scene_gi_ao_shadows/spot_1820_ours.jpg)           |

---

## 二、整体管线总览

我们在 Unity URP 14 中以 **Forward+** 拆出 5 个阶段：先在屏幕空间算出环境遮蔽与太阳接触阴影，主 Pass 同步叠加分级软阴影、3D 间接光与骨骼胶囊遮蔽，最后进入后处理成片：

```mermaid
flowchart LR
    A["1. 深度与法线预通道<br/>输出屏幕深度与世界法线"] --> B["2. 屏幕空间遮蔽<br/>XeGTAO 环境遮蔽 + 太阳接触阴影"]
    C["3. 太阳分级阴影<br/>4096 三段分级软阴影"] --> D["4. 场景主光照（Forward+）<br/>3D 体素间接光 + 角色胶囊投影"]
    B --> D
    D --> E["5. 后处理<br/>自动曝光 + 色调映射 + 辉光"]
```

整套光照按画面尺度分成三层：

- **大尺度（建筑群与室内外）**：3D 体素网格提供间接反弹光与天空可见度，区分露天、深廊与封闭室内；
- **中尺度（太阳投影）**：三段分级阴影与单 Pass 软阴影负责主光投影，做到近地锐利、高空树影柔和；
- **小尺度（墙角与脚底）**：接触阴影、XeGTAO 与骨骼胶囊补齐贴地白缝、墙角暗部和树荫下的落地感。

---

## 三、全局光照（GI）：3D 体素探针

### 1. 用 3D 体素存储间接光

将整张地图划分为 `256 × 64 × 256` 的三维网格（**3D IrradianceVolume**，共 `48 MB`），离线光追烘焙出每个格子的间接反弹光，存入两张 3D 贴图。运行时建筑、地形、植被与角色统一按 `worldPos` 直接采样。

在武陵城高度（`Y ≈ +89 m`）切出的原始数据：

| 间接反弹色（`L0 RGB`）                                             | 天空可见度（`L0.A`）                                                       | 光照主方向（`L1 RGB`）                                             |
|:------------------------------------------------------------------:|:--------------------------------------------------------------------------:|:------------------------------------------------------------------:|
| ![L0 RGB 切片](/media/endfield/03_scene_gi_ao_shadows/iv_slice_l0_rgb.jpg) | ![L0.A skyVis 切片](/media/endfield/03_scene_gi_ao_shadows/iv_slice_l0_skyvis.jpg) | ![L1 方向切片](/media/endfield/03_scene_gi_ao_shadows/iv_slice_l1_dir.jpg) |

| 贴图        | 格式与体积          | 通道内容                                                | 画面作用                                           |
|:----------- |:------------------- |:------------------------------------------------------- |:-------------------------------------------------- |
| `iv_l0_occ` | `RGBAHalf`（32 MB） | `RGB` = 间接漫反射平均颜色<br>`A` = 天空可见度 `skyVis` | 区分露天、深廊与室内明暗，提供建筑与地面的彩色反弹 |
| `iv_l1_dir` | `RGBA32`（16 MB）   | `RGB` = 间接光主方向（解码 `raw × 4 - 2`）              | 保留背光墙面的受光朝向变化，避免阴影面发平         |

| 关闭 3D 间接光                                           | 开启 3D 间接光                                          |
|:--------------------------------------------------------:|:-------------------------------------------------------:|
| ![关闭 IV](/media/endfield/03_scene_gi_ao_shadows/iv_01_off.jpg) | ![开启 IV](/media/endfield/03_scene_gi_ao_shadows/iv_02_on.jpg) |

### 2. 防漏黑偏移与 1 m 精细层

全图粗体素单格宽约 `7 m`、高约 `4 m`，远大于几十厘米厚的建筑墙体。网格跨越内外墙时，GPU 硬件三线性插值会把室内暗格混到室外表面，导致阳面外墙发黑。

![粗细两层 3D IrradianceVolume 与偏移采样示意](/media/endfield/03_scene_gi_ao_shadows/diag_iv_dual_cascade.png)

1. **法线外推 + 帧间微抖动**：采样点沿表面法线外推 `0.25 m`（`P + N * 0.25`）跳出跨墙插值带，再叠加每帧 `±0.2 m` 的随机抖动，由 TAA 多帧平均抹平大格接缝；
2. **建筑密集区叠加 `1 m` 精细层**：走廊、屋檐等窄结构额外加载一块 `1 m` 精细 3D 贴图（R/G/B 通道存独立方向，Alpha 存有效权重 `w`），距盒边界 `1 m` 内将 `w` 线性归零，平滑退回粗网格。

```hlsl
// 1. 法线外推 0.25m + 帧间 ±0.2m 随机抖动，交由 TAA 平滑大格边界
float  jitter    = (InterleavedGradientNoise(floor(pixel), temporalPhase) * 2.0 - 1.0) * 0.2;
float3 samplePos = worldPos + normalWS * 0.25 + jitter;

// 2. 落在 1m 精细盒内时混合精细间接光，距边界 1m 线性淡出回 7m 粗网格
float3 fuv = (samplePos - _FineIVBoundsMin) * _FineIVInvSize;
if (all(fuv >= 0.0) && all(fuv <= 1.0))
{
    half4 fine = SAMPLE_TEXTURE3D_LOD(_FineIV_L0Occ, sampler_LinearClamp, fuv, 0);
    half  w    = SampleFineDirAndWeight(fuv, dirR, dirG, dirB);
    float3 distToEdge = min(fuv, 1.0 - fuv) / _FineIVInvSize;
    w *= saturate(min(distToEdge.x, min(distToEdge.y, distToEdge.z)));

    bakedGI = lerp(bakedGI, EvalIrradianceSH(fine.rgb / max(w, 1e-4h), dirR, dirG, dirB, normalWS), w);
    skyOcc  = lerp(skyOcc, fine.a, w);
}
```

---

## 四、主光阴影：漏光治理与单 Pass 软阴影

主方向光采用 `4096 × 4096` 三段分级阴影（覆盖 `120 m`），重点解决薄屋檐漏光、视野外丢影与高分辨率树影发碎。

### 1. 薄屋檐双面投射与视野外补投

1. **薄屋檐双面投射**：飞檐、挑板多为单面网格，将建筑与道具的阴影 Pass 设为 `Cull Off` 并收紧偏移（`DepthBias = 0.14`、`NormalBias = 0.16`），封住廊下漏光亮缝；
2. **视野外补投树影**：头顶树冠或高建筑移出主相机视野后，仍在 `120 m` 范围内以 `ShadowsOnly` 写入阴影图，平视地面不丢树影。

| 单面剔除 + 只画画面内物体                                                   | 双面投射 + 视野外 `ShadowsOnly` 补投                                       |
|:---------------------------------------------------------------------------:|:--------------------------------------------------------------------------:|
| ![阴影漏光修复前](/media/endfield/03_scene_gi_ao_shadows/shadow_leak_01_before.jpg) | ![阴影漏光修复后](/media/endfield/03_scene_gi_ao_shadows/shadow_leak_02_after.jpg) |

### 2. 单 Pass 64 样本软阴影

`4096` 分辨率下近处单纹素仅几毫米，固定小核 PCF 会把十米高树冠的碎叶硬印在石板上。由于太阳具有有限角直径，由相似三角形可知半影宽度正比于遮挡物离地高度——靴底、石阶影缘锐利，高空树冠影缘柔和：

![有限太阳角直径与相似三角形半影示意](/media/endfield/03_scene_gi_ao_shadows/diag_pcss_penumbra.png)

经典 PCSS 需跑两遍循环（先找遮挡高度，再按高度变半径重采阴影图）。这里将两步合并进**单次 16 步循环**：

1. **16 次 `GatherRed` 取回 64 样本**：每次调用硬件指令 `GatherRed` 一次读回 `2 × 2` 深度，16 点旋转圆盘即覆盖 64 个样本；相邻 `4 × 4` 像素错开旋转角，配合 TAA 消除盘状噪点；
2. **单循环同步统计遮挡率与遮挡高度**：同一轮循环内同时累加被挡样本数（映射为 `x ∈ [-1, 1]`）以及遮挡物与地面的平均深度差 `h ∈ [0, 1]`——近地遮挡 `h → 0`，高空树冠 `h → 1`；
3. **用曲线陡峭度替代第二遍变半径滤波**：大采样盘本身自带较宽的阴影边缘渐变，循环结束后按 `lerp(v³, v, h)` 重映射过渡曲线——`h → 0` 时三次方曲线把宽过渡迅速收紧成硬边，`h → 1` 时保持线性 `v` 释放完整柔和半影，无需第二遍采样。

```hlsl
// 单 Pass 16×GatherRed（64 样本）软阴影
float2 rot      = kShadowDisk[(p.x << 2u) | p.y].xy; // 4×4 像素旋转采样盘
float  depthSum = 0.0, covered = 0.0;

[loop] for (uint j = 0; j < 16; ++j)
{
    float2 d  = kShadowDisk[j].zw;
    float2 uv = clamp(coord.xy + Rotate(d, rot) * radius, tileMin, tileMax);

    // 一次 GatherRed 读回 2×2=4 个深度；Reverse-Z 下 dz > 0 表示被挡住
    float4 dz = _MainLightShadowmapTexture.GatherRed(sampler_LinearClamp, uv) - coord.z;
    depthSum += dot(max(dz, 0.0), 1.0);  // 累计遮挡物与地面的深度差
    covered  += dot(step(0.0, dz), 1.0); // 统计 64 样本中被挡住的个数
}

// x ∈ [-1, 1] 为遮挡占比，h ∈ [0, 1] 为遮挡物相对高度；h→0 走 v³ 出硬边，h→1 走线性 v 出柔影
float x = covered / 32.0 - 1.0, v = 1.0 - abs(x);
float h = saturate(depthSum / (max(covered, 1.0) * coord.z));
return 0.5 - 0.5 * sign(x) * (1.0 - lerp(v * v * v, v, h));
```

| 官方实机参考                                                       | 固定小核滤波（树影发碎）                                            | 单 Pass 64 样本软阴影                                                |
|:------------------------------------------------------------------:|:-------------------------------------------------------------------:|:--------------------------------------------------------------------:|
| ![软阴影官方](/media/endfield/03_scene_gi_ao_shadows/pcss_01_official.jpg) | ![小核碎影](/media/endfield/03_scene_gi_ao_shadows/pcss_02_before_tent.jpg) | ![软阴影效果](/media/endfield/03_scene_gi_ao_shadows/pcss_03_after_pcss.jpg) |

---

## 五、近景遮蔽：接触阴影、XeGTAO 与骨骼胶囊投影

### 1. 屏幕空间接触阴影

直接利用屏幕深度图，从当前像素沿太阳方向 `sunDir` 做短距离步进：

![屏幕空间接触阴影深度步进与切平面抗自交示意](/media/endfield/03_scene_gi_ao_shadows/diag_contact_shadow.png)

```hlsl
// 沿太阳方向短距离步进查深度图 + 切平面防斜坡自交
float3 planeN = normalize(cross(ddx(worldPos), ddy(worldPos)));
float  jitter = IGN(pixelPos) + 0.5;

[loop] for (int s = 0; s < steps; ++s)
{
    float  distAlong = (s + jitter) * rayStep;
    float3 rayWS     = worldPos + sunDir * distAlong;
    float  sceneD    = SampleSceneDepth(suv);

    // 仅在有效厚度窗内判定命中，过滤远景墙体
    float depthDiff = -TransformWorldToView(rayWS).z - LinearEyeDepth(sceneD, _ZBufferParams);
    if (depthDiff <= 0.0 || depthDiff >= thickness) continue;

    // 校验障碍物确实凸出当前斜坡平面
    float3 blockerWS = ComputeWorldSpacePosition(suv, sceneD, UNITY_MATRIX_I_VP);
    if (abs(dot(planeN, blockerWS - worldPos)) <= planeEps) continue;

    occlusion = exp(-distAlong);
    break;
}
```

### 2. XeGTAO

**XeGTAO** 负责米级环境遮蔽：在屏幕空间沿 2 条随机方向各采 4 步（共 16 次），量出左右被障碍物抬高的最大地平线夹角 `h0 / h1`，然后在同一个未遮挡扇区 `[h1, h0]` 上同步解析积分出两项结果：

- **天空可见度（AO）与 Bent Normal 同源积分**：对扇区做余弦加权标量积分直接得到 `AO`，对方向向量做同样加权积分并归一化即得到指向开阔天光中心的 **Bent Normal**；
- **主光照应用**：按遮挡度 `1 - AO` 将表面法线向 `Bent Normal` 偏转，用于计算第三节 3D 体素的间接光方向以及天空半球光照。

```hlsl
// 1. 同一组地平线夹角 (h0, h1) 解析积分：同步产出标量 AO 与方向 Bent Normal
float iarc0 = (cosNorm + 2.0 * h0 * sinN - cos(2.0 * h0 - nAngle)) * 0.25;
float iarc1 = (cosNorm + 2.0 * h1 * sinN - cos(2.0 * h1 - nAngle)) * 0.25;
visibility += projNormalLen * max(iarc0 + iarc1, 0.0);

float t0 = (6.0 * sin(h1 - nAngle) - sin(3.0 * h1 - nAngle)
          + 6.0 * sin(h0 - nAngle) - sin(3.0 * h0 - nAngle)
          + 16.0 * sinN - 3.0 * (sin(h1 + nAngle) + sin(h0 + nAngle))) / 12.0;
float t1 = (-cos(3.0 * h1 - nAngle) - cos(3.0 * h0 - nAngle)
          + 8.0 * cosNorm - 3.0 * (cos(h1 + nAngle) + cos(h0 + nAngle))) / 12.0;
bentNormalVS += (orthoDirVS * t0 + viewVec * t1) * projNormalLen;

// 2. 主光照消费：按 (1 - AO) 偏转法线评估 iv_l1_dir 间接光与天空光，再用 Multi-Bounce AO 保留暗角色彩
half3 bentN = SafeNormalize(lerp(n, bentNormalWS, bentStrength * (1.0h - ao)));
half3 multiBounceAO = max(ao.xxx, ((ao * (2.0404h * albedo - 0.3324h)
                    + (-4.7951h * albedo + 0.6417h)) * ao + (2.7552h * albedo + 0.6903h)) * ao);
```

| XeGTAO 可见度通道（Visibility）                                   | XeGTAO Bent Normal（World RGB）                                       |
|:-----------------------------------------------------------------:|:---------------------------------------------------------------------:|
| ![XeGTAO 遮蔽通道](/media/endfield/03_scene_gi_ao_shadows/xegtao_vis.jpg) | ![XeGTAO Bent Normal](/media/endfield/03_scene_gi_ao_shadows/xegtao_bent.jpg) |

### 3. 树荫下的角色落地感：骨骼胶囊遮蔽

角色走进树荫或屋檐下时，太阳阴影与接触阴影失效，脚底容易发飘。终末地用 **10 根随骨骼运动的胶囊**计算人体对各方向环境光的遮蔽，再直接并入 3D GI：

```hlsl
// 1. 对数空间累加值超限时先折半，查表指数还原后再通过平方乘回
float l1 = length(logTotal.yzw);
int   nSquares = 0;
[loop] while (l1 > 4.6) { l1 *= 0.5; logTotal *= 0.5; ++nSquares; }

// 2. 查 256×1 预计算表，将对数总遮挡还原为一阶 SH 方向可见度（平均遮挡 + 3D 方向）
float2 ab  = SampleCapsuleExpLUT(l1);
float4 vis = exp2(0.406977 * logTotal.x) * float4(3.544908 * ab.x, ab.y * logTotal.yzw);
[loop] for (int j = 0; j < nSquares; ++j)
    vis = 0.282095 * float4(dot(vis, vis), 2.0 * vis.x * vis.yzw);

// 3. 折叠为方向采样参数，直接传给 3D GI 一次采样完成
float4 p   = 0.282095 * vis;
float3 dir = float3(-p.w, -p.y, p.z);
float  dc  = p.x + 1.15470054 * dot(dir, lightingNormal);
return float4(p.x * lightingNormal + 0.86602540 * dir, dc);
```

![白花大道树荫下关闭胶囊、标量近似与 10 段骨骼胶囊可见性 SH 对比](/media/endfield/03_scene_gi_ao_shadows/vis_sh_shoes_comparison.jpg)

---

## 六、参考资料

- **球谐光照、探针全局光照与胶囊可见性**
  - Ravi Ramamoorthi & Pat Hanrahan (SIGGRAPH 2001), *An Efficient Representation for Irradiance Environment Maps*
  - Peter-Pike Sloan, Jan Kautz & John Snyder (SIGGRAPH 2002), *Precomputed Radiance Transfer for Real-Time Rendering in Dynamic, Low-Frequency Lighting Environments*
  - Zhong Ren et al. (SIGGRAPH 2006), *Real-Time Soft Shadows in Dynamic Scenes using Spherical Harmonic Exponentiation*
  - Zander Majercik et al. (JCGT 2019), *Dynamic Diffuse Global Illumination with Ray-Traced Irradiance Fields*
- **XeGTAO、Bent Normal、多弹射 AO 与反射归一**
  - Jorge Jimenez et al. (Activision, SIGGRAPH 2016), [Practical Realtime Strategies for Accurate Indirect Occlusion](https://www.activision.com/cdn/research/Practical_Real_Time_Strategies_for_Accurate_Indirect_Occlusion_NEW%20VERSION_COLOR.pdf)
  - [Intel XeGTAO 官方开源实现 — GitHub](https://github.com/GameTechDev/XeGTAO)
  - Sébastien Lagarde & Charles de Rousiers (SIGGRAPH 2014), [Moving Frostbite to Physically Based Rendering](https://seblagarde.wordpress.com/wp-content/uploads/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf)
- **分级阴影与软阴影**
  - Randima Fernando (NVIDIA, SIGGRAPH 2005 Sketch), *Percentage-Closer Soft Shadows*
  - Fan Zhang et al. (VRCIA 2006), *Parallel-Split Shadow Maps for Large-Scale Virtual Environments*
  - Inigo Quilez, [Sphere Ambient Occlusion](https://iquilezles.org/articles/sphereao/)

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产与环境参数仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
