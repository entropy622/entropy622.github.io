---
title: 【技术分享】还原《终末地》（五）：场景水体渲染——光照、波纹、水花与水流
description: 拆解《终末地》场景水体渲染：屏幕折射与 Beer-Lambert 水深吸色、交错焦散、平面反射、FlowMap 河道平流、2D 涉水波纹与 Motion Vector 瀑布水帘。
date: 2026-12-18T10:05:00+08:00
slug: endfield-05-scene-water
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》场景水体的折射焦散、反射、FlowMap 水流、涉水波纹与瀑布水帘。

---

## 一、先看实机

<video playsinline preload="metadata" src="/media/endfield/wuling_water_bed_optics/profile_water_motion.mp4" controls style="width:100%;border-radius:6px;"></video>

<video playsinline preload="metadata" src="/media/endfield/wuling_city_dam_dynamic_water/plaza_fountain_motion.mp4" controls style="width:100%;border-radius:6px;"></video>

---

## 二、起点：原始贴图

大世界无法对整条水体做实时流体模拟，终末地采用纯着色器材质配合预烘流场贴图的方案。水面本身只是一层网格，波浪、流向、水底光斑与白沫都由四张原始贴图驱动：

| 波浪法线图                                                 | 水流方向图（FlowMap）                                       | 水底焦散图                                                  | 蜂窝泡沫遮罩图                                                  |
|:----------------------------------------------------------:|:-----------------------------------------------------------:|:-----------------------------------------------------------:|:---------------------------------------------------------------:|
| ![波浪法线图](/media/endfield/05_scene_water/tex_water_normal.jpg) | ![水流方向图](/media/endfield/05_scene_water/tex_water_flowmap.jpg) | ![水底焦散图](/media/endfield/05_scene_water/tex_water_caustic.jpg) | ![蜂窝泡沫遮罩](/media/endfield/05_scene_water/tex_water_foam_mask.jpg) |

- **波浪法线图**：记录水面凹凸起伏（Alpha 存波峰高度，用于急流翻沫）；
- **水流方向图（FlowMap）**：`RG` 通道记录每个位置的水流方向与快慢，`B` 通道标出急流弯道的白沫区；
- **水底焦散图**：无缝明暗光网，用于投影到水底模拟波面聚光；
- **泡沫遮罩图**：用于落水白沫与涉水尾迹。

```mermaid
flowchart LR
    A["波浪法线 + FlowMap 速度场"] --> C["水面合成<br/>折射/吸色/焦散 + 反射/菲涅尔"]
    B["脚下交互波纹高度图"] --> C
    C --> D["贴合河面的泡沫贴花"]
    D --> E["竖直瀑布水帘与飞溅水花"]
```

---

## 三、折射、水色与焦散

### 1. 折射与水深吸色

折射顺着水面法线水平分量偏移屏幕 UV 采样水底画面；若偏移后误采到水面之前的前景物体，直接丢弃并退回原视线。随后按视线穿过水体的真实路程 `path` 做 **Beer-Lambert 指数吸收**（$T = e^{-\text{path} \cdot \sigma_t}$，红光吸收最快、青绿光穿透更深），再叠加水柱内部的环境光与阳光散射，浅滩清澈见底、深潭自然泛青绿。

| 隐藏水面                                                   | 开启折射                                                 |
|:----------------------------------------------------------:|:--------------------------------------------------------:|
| ![无水渠缝](/media/endfield/05_scene_water/refract_01_nowater.jpg) | ![折射渠缝](/media/endfield/05_scene_water/refract_03_after.jpg) |

```hlsl
// 1. 顺水面法线水平分量偏移采样点（最多 0.5m），命中水面之后才生效防前景穿帮
float2 offset   = -refractN.xz * ((1.0 - edgeFlatten) * min(straightDepth, 0.5));
float2 warpedUV = saturate(WorldToScreenUV(waterWS + float3(offset.x, 0, offset.y)));
float3 warpedWS = WaterOpaquePosition(warpedUV, SampleSceneDepth(warpedUV));

if (dot(warpedWS - waterWS, toCamera) <= 0.0) {
    bedUV = warpedUV; bedWS = warpedWS; path = distance(waterWS, warpedWS);
}

// 2. 按水下光程 path 做 Beer-Lambert 指数吸收，并叠加水体散射光
half3 transmittance = exp(-path * (sigmaA + sigmaS));
half3 bodyRadiance  = underwaterCol * transmittance + waterInScatter;
```

### 2. 焦散

现实中水波像凸透镜一样把阳光汇聚到水底。实时渲染里按水底世界坐标 `bedWS.xz` 投影两路反向错位、受水面法线扰动的焦散图，并用乘积项 `100 · a · b` 提亮光网交点，最后乘上实时太阳阴影（桥洞与树荫下自动熄灭）：

![水波聚光原理与水底投影阴影遮挡](/media/endfield/05_scene_water/diag_caustics_principle.png)

| 单层采样 `a`                                         | 翻转错位采样 `b`                                     | 叠加 `max(a, b) + 100·a·b`（亮线交点提亮）                  |
|:----------------------------------------------------:|:----------------------------------------------------:|:-----------------------------------------------------------:|
| ![单层焦散](/media/endfield/05_scene_water/caustic_01_a.jpg) | ![错位焦散](/media/endfield/05_scene_water/caustic_02_b.jpg) | ![焦散叠加](/media/endfield/05_scene_water/caustic_03_combined.jpg) |

```hlsl
// 按水底世界坐标采样两路交错焦散，乘积项突出光网亮斑
float2 bed   = bedWS.xz * tile;
float2 bend  = waterNormal.xz * bendScale;
half3  a     = SAMPLE_TEXTURE2D(_CausticTex, sampler_CausticTex, bed + bend + drift).rgb;
half3  b     = SAMPLE_TEXTURE2D(_CausticTex, sampler_CausticTex, bed * float2(1, -1) - bend + drift).rgb;
half3  caustic = (max(a, b) + 100.0 * a * b) * opacity * depthAndDistFade;

underwaterCol *= (1.0 + caustic * sunRadiance * sunShadow);
```

---

## 四、反射与菲涅尔效应

水面反射采用实时平面反射配合局部环境球探针兜底，再由菲涅尔项按观察夹角混合水下透射与水面倒影——俯视清澈透底，掠射角映出对岸建筑与天空：

| ① 隐藏水面（纯池底）                                     | ② 只加环境球反射（无对岸屋檐）                             | ③ 完整池面（叠加实时平面反射）                       |
|:--------------------------------------------------------:|:----------------------------------------------------------:|:----------------------------------------------------:|
| ![露出池底](/media/endfield/05_scene_water/refl_03_bed_only.jpg) | ![仅环境球](/media/endfield/05_scene_water/refl_02_probe_only.jpg) | ![完整池面](/media/endfield/05_scene_water/refl_01_full.jpg) |

---

## 五、水流效果

### 1. FlowMap 驱动水流

1. **烘焙河道速度场**：离线将河道每个点的水流方向与快慢写入俯视贴图的 `RG` 通道（`0.5` 为静止，解码 `rg * 2 - 1` 得到水平速度向量 `flow`），`B` 通道额外标记急流与弯道处的白沫区；
2. **沿速度场逆推波浪 UV**：采样波浪法线时，按当前点的流速把采样坐标往上游回推 `worldXZ - flow * speed * phase`；

<video playsinline preload="metadata" src="/media/endfield/05_scene_water/flow_dual_phase_demo.mp4" controls style="width:100%;border-radius:6px;"></video>

```hlsl
// 1. 解码当前世界坐标下的河道速度向量 flow（RG -> [-1, 1]）
float4 sector = SAMPLE_TEXTURE2D(_FlowMap, sampler_FlowMap, flowUV);
float2 flow   = (sector.rg * 2.0 - 1.0) * float2(1.0, -1.0);

// 2. 沿 flow 逆推波浪 UV（两路错半拍交替重置，防止流速差把法线拉成条纹）
float  p0 = frac(clock), p1 = frac(clock + 0.5);
float4 wave = lerp(SampleWave((worldXZ - flow * speed * p1) * tile + 0.5),
                   SampleWave((worldXZ - flow * speed * p0) * tile),
                   1.0 - abs(2.0 * p0 - 1.0));

// 3. 大小双波经 RNM 合成水面法线，急流白沫取波峰 Alpha 乘流图 B 通道
float3 nWater = normalize(BlendRNM(smallWaveN, largeWaveN));
float  foam   = saturate(smallWave.a - _FoamThreshold) * sector.b * _FoamOpacity;
```

### 2. 脚下波纹与涉水交互

角色涉水时围绕脚底维护一张随人滚动的 `512 × 512` 高度图（覆盖 `64 m × 64 m`，按纹素对齐平移避免采样模糊）：

```hlsl
// 2D 波动方程：四邻域拉普拉斯算子推动波纹向外扩散，边界径向衰减防反射
float h   = Height(uv);
float lap = Height(uv + float2(e, 0)) + Height(uv - float2(e, 0))
          + Height(uv + float2(0, e)) + Height(uv - float2(0, e)) - 4.0 * h;
float nextH = edgeFade * (2.0 * alpha * lap + damp * (2.0 * h - prevH));

// 高度差分转切线法线，叠入主水面法线
float2 slope = float2(Height(uv + float2(texel, 0)), Height(uv + float2(0, texel))) - nextH;
float3 rippleN = normalize(float3(slope * strength, 1.0));
```

| ![步行涉水](/media/endfield/05_scene_water/wading_gait_01_walk.jpg) | <img src="/media/endfield/05_scene_water/wading_closeup_back.jpg" title="" alt="近景涉水实拍" width="618" /> |
|:-----------------------------------------------------------:|:----------------------------------------------------------------------------------------------------:|

---

## 六、瀑布水帘：把静态序列帧变成丝滑水流

大型水帘使用离线流体模拟烘焙的 **8 × 4 序列帧**，搭配一张**运动矢量图（Motion Vector）**：

| 8×4 瀑布流体序列帧                                         | 配套运动矢量图（Motion Vector）                           |
|:----------------------------------------------------------:|:---------------------------------------------------------:|
| ![瀑布序列帧](/media/endfield/05_scene_water/tex_wf_seq_color.jpg) | ![瀑布运动矢量](/media/endfield/05_scene_water/tex_wf_seq_mv.jpg) |

1. **切格定位相邻两帧**：8 列 × 4 行共 32 帧循环，按时间算出当前帧 `k`、下一帧 `k+1` 与过渡进度 `blend ∈ [0, 1)`，将模型 UV 映射到对应小格；

   ![8×4 序列帧切格定位相邻帧 k 与 k+1](/media/endfield/05_scene_water/wf_atlas_grid_callout.jpg)

2. **用 Motion Vector 双向对齐消除重影**：直接硬切会跳帧，直接 `lerp(帧 k, 帧 k+1)` 则会因水团位置错开出现重影。Motion Vector 的 `RG` 通道记录了像素从第 `k` 帧到 `k+1` 帧的运动方向——采样时将第 `k` 帧顺流前推、第 `k+1` 帧逆流回拉，让同一团水重合后再混合；

   ![直接 lerp 产生重影 vs Motion Vector 双向对齐零重影](/media/endfield/05_scene_water/diag_wf_mv_warp.png)

```hlsl
// 1. 模型 [0,1] UV 映射到 8×4 图集中的第 frame 格，并算出相邻两帧与过渡进度
float  phase = (_Time.y + seed) * _PlaybackSpeed;
float  k     = floor(phase), blend = frac(phase);
float2 uvA   = Atlas(k, grid, uv), uvB = Atlas(k + 1, grid, uv);

// 2. 读 Motion Vector（RG -> [-1,1]）：第 k 帧顺流前推，第 k+1 帧逆流回拉对齐
uvA -= (SAMPLE_TEXTURE2D(_SequenceMV, sampler_SequenceMV, uvA).rg * 2 - 1) * (mvStrength * blend);
uvB += (SAMPLE_TEXTURE2D(_SequenceMV, sampler_SequenceMV, uvB).rg * 2 - 1) * (mvStrength * (1 - blend));

// 3. 对齐后混合颜色（流体法线图复用同一对 uvA / uvB）
half4 color = lerp(SAMPLE_TEXTURE2D(_SequenceColor, sampler_SequenceColor, uvA),
                   SAMPLE_TEXTURE2D(_SequenceColor, sampler_SequenceColor, uvB), blend);
```

![实机瀑布水帘效果](/media/endfield/05_scene_water/sluice_lit_after.jpg)

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产、水体参数与特效素材仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
