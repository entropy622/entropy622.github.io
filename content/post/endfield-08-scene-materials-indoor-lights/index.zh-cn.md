---
title: 【技术分享】还原《终末地》（八）：场景材质、金属反射、室内光照、局部灯与贴花
description: 拆解开放世界建筑 NRO 打包与 sRGB 踩坑、金属反射按 3D GI 亮度归一化去偏色、室内大厅四件套、有符号衰减指数局部灯池与万级背面盒投影贴花。
date: 2026-12-18T10:02:00+08:00
slug: endfield-08-scene-materials-indoor-lights
image: cover.png
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》开放世界的建筑贴图打包、金属阴影去偏色、室内大厅光照、可控衰减局部灯与万级投影贴花。

---

## 一、起点：原始贴图与 `sRGB` 踩坑

武陵城建筑与石板地面围绕三张贴图展开：

| 建筑模块底色图（Albedo）                                              | 配套 NRO 数据图（法线 + 粗糙度 + AO）                            | 落花/落叶投影贴花底色图                                                    |
|:---------------------------------------------------------------------:|:----------------------------------------------------------------:|:--------------------------------------------------------------------------:|
| ![建筑底色](/media/endfield/08_scene_materials_indoor_lights/tex_arch_albedo.jpg) | ![建筑 NRO](/media/endfield/08_scene_materials_indoor_lights/tex_arch_nro.jpg) | ![落叶贴花](/media/endfield/08_scene_materials_indoor_lights/tex_decal_leaves.jpg) |

- **NRO 通道打包**：`RG` 存切线空间法线、`B` 存粗糙度、`A` 存环境光遮蔽（带灯条的建筑直接复用 `A` 通道作为自发光遮罩）；
- **叠层顺序**：先将高频微细节（混凝土毛孔、木纹）合到底材，再叠大面积脏迹与分色遮罩，避免石纹跨砖缝穿帮；
- **NRO 必须关闭 `sRGB`**：法线贴图中 `0.5` 代表平坦表面；若误开 `sRGB`，GPU 采样时会做一次伽马解码（$0.5^{2.2} \approx 0.218$），导致整城墙面法线集体偏斜、清水混凝土发亮成塑料。

![武陵城大坝清水混凝土实拍](/media/endfield/07_materials_concrete/after_concrete_wall.png)

---

## 二、金属反射去偏色

金属几乎没有漫反射，表面颜色完全来自环境球反射（IBL）。屋檐或廊下的钢柱、黄铜一旦未被局部反射探针覆盖，退回采样亮蓝天空盒就会发蓝偏色。这里用两步修正：

1. **按本地 3D GI 亮度归一化反射强度**：将第三篇算出的当前点间接光亮度 $L_{\text{local}}$ 与反射探针平均亮度 $L_{\text{probe}}$ 做比值压暗，使阴影下的金属恢复中性深钢色：

   $$r = \min\!\left(\frac{L_{\text{local}}}{L_{\text{probe}}},\ 1\right), \qquad \text{specNorm} = \frac{2r + L_{\text{local}}}{L_{\text{probe}} + 2}$$

   | 未做环境亮度归一化（屋檐金属发蓝）                                      | 加入环境亮度归一化（中性深钢）                                          |
   |:-----------------------------------------------------------------------:|:-----------------------------------------------------------------------:|
   | ![金属偏蓝](/media/endfield/07_metallic_ibl_and_tone/01_before_house_corner.png) | ![金属中性](/media/endfield/07_metallic_ibl_and_tone/02_after_house_corner.png) |

2. **优先保住相机所在探针 + 暗底天空兜底**：16 槽局部反射探针池优先保留覆盖相机当前位置的探针；无探针覆盖区退回下半球压暗的区域天空球，避免地面反射带出青绿杂色。

---

## 三、室内大厅光照

玩家从室外广场走进封闭大厅无需切换场景，无缝过渡靠四项配合：

1. **天空可见度 `skyVis` 挡住室外天光**：3D 体素里的 `skyVis` 在广场接近 `1`、进入大厅深处降至 `0`，室外天光自动被门廊隔断；
2. **复用通道驱动灯带自发光**：灯条构件直接复用 NRO 的 Alpha 通道作自发光遮罩，不额外增加贴图采样；
3. **盒投影反射球（Box Projection）**：大厅反射探针附带房间包围盒尺寸，反射射线先与顶棚/墙面求交，大理石地面随视角移动准确倒映梁柱与玉绿灯带；
4. **进厅平滑拉低 Bloom 阈值**：进入室内范围后将辉光阈值从 `1.80` 平滑降至 `1.25`，走出大厅自动恢复。

| 核心大厅全景                                                    | 室内局部金属与石材反射                                                  |
|:---------------------------------------------------------------:|:-----------------------------------------------------------------------:|
| ![核心大厅全景](/media/endfield/06_indoor_lighting/after_core_hall.png) | ![核心大厅近景](/media/endfield/06_indoor_lighting/after_core_hall_closeup.png) |

---

## 四、局部灯调度与可控衰减

全图上千盏局部灯通过 **16 盏动态灯光池** 实时复用：每帧按视野可见性与权重 $\sqrt{\text{intensity}\cdot\text{range}} / (\text{dist} + 6)$ 排序，将贡献最高的 16 盏分配给真实光源。

物理平方反比衰减（$1 / d^2$）在近处极亮、几米外迅速归零，适合路灯但无法做几十米宽的山谷氛围补光。终末地为每盏灯附带一个**有符号衰减指数 $n$**：

- **$n < 0$（真实小灯具）**：走物理平方反比，近处聚光利落；
- **$n \ge 0$（大范围氛围补光）**：切为平滑幂次衰减 $(1 - d^2 / R^2)^n$，从灯心到半径 $R$ 缓降，远距石阶与水岸均匀受光。

![物理平方反比与可控幂次衰减曲线对比](/media/endfield/08_scene_materials_indoor_lights/diag_light_falloff.png)

```hlsl
// 按每盏灯的有符号指数 n，切换物理平方反比或平滑幂次衰减
float2 p  = _LocalLightParams[slot].xy; // x = 1 / range^2, y = 有符号指数 n
float  d2 = dot(lightPosWS - positionWS, lightPosWS - positionWS);
float  t  = d2 * p.x;                   // 归一化距离平方 (d / R)^2

float radial = (p.y < 0.0)
    ? (saturate(1.0 - t * t) * saturate(1.0 - t * t)) / (1.0 + d2) // n < 0：物理平方反比
    : (t < 1.0 ? pow(1.0 - t, p.y) : 0.0);                         // n >= 0：平滑幂次衰减

light.distanceAttenuation = radial * AngleAttenuation(spotDir, light.direction, spotAtten);
```

| 幽谷：物理平方反比（长距灯照不到石阶）                                       | 幽谷：平滑幂次衰减（石阶与近岸柔和受光）                                       |
|:----------------------------------------------------------------------------:|:------------------------------------------------------------------------------:|
| ![URP 衰减](/media/endfield/08_scene_materials_indoor_lights/local_light_01_urp.jpg) | ![可控幂次衰减](/media/endfield/08_scene_materials_indoor_lights/local_light_02_authored.jpg) |

| 商业街：关闭局部灯光池                                                           | 商业街：开启 16 盏动态灯光池                                                   |
|:--------------------------------------------------------------------------------:|:------------------------------------------------------------------------------:|
| ![商业街关灯](/media/endfield/04_level_details/06_wuling_shangyejie_lights_before.png) | ![商业街开灯](/media/endfield/04_level_details/06_wuling_shangyejie_lights_after.png) |

---

## 五、万级投影贴花

全图 `1.26 万` 处台阶落叶、墙脚青苔与庭院积水采用 **屏幕空间背面盒投影贴花（Screen-Space Box Decal）**，按 `64 m` 空间格裁剪并以 GPU Instancing 合批（单视野仅 `4~11` 个 Draw Call）：

![背面盒投影贴花与法线夹角淡出防拉丝](/media/endfield/08_scene_materials_indoor_lights/diag_decal_projection.png)

1. **只画投影盒背面（`Cull Front` + `ZTest Greater`）**：放在不透明之后、水面之前渲染（`Queue = Transparent - 20`），相机钻入盒子内部时贴花不会裁切消失；
2. **深度反推局部坐标**：读取屏幕深度还原 `worldPos`，转入投影盒局部空间并裁掉 `[-0.5, +0.5]³` 之外的像素，直接以 `localPos.xz + 0.5` 作为贴图 UV 严丝合缝贴合台阶与坡面；
3. **法线夹角淡出防踢面拉丝**：读取全分辨率场景法线与投影轴 `projY` 求点乘，夹角过大的竖直台阶踢面平滑淡出；
4. **显式梯度消除台阶边缘黑线**：台阶棱边深度跳变会导致自动 Mipmap 错选最糊层级并留下黑边，改用 `SAMPLE_TEXTURE2D_GRAD` 传入 `ddx/ddy(localPos.xz)` 彻底消除。

```hlsl
// 1. 读深度反推世界坐标并转回投影盒局部空间，裁剪 [-0.5, +0.5]^3 外部
float3 worldPos = ComputeWorldSpacePosition(screenUV, SampleSceneDepth(screenUV), UNITY_MATRIX_I_VP);
float3 localPos = mul(GetWorldToObjectMatrix(), float4(worldPos, 1.0)).xyz;
clip(0.5 - abs(localPos));

// 2. 按场景法线与投影轴夹角淡出竖直踢面，避免侧面拉丝
float3 surfN     = SafeNormalize(SampleSceneNormals(screenUV));
float  angleFade = saturate((abs(dot(surfN, projY)) - 0.28) / max(0.18, 0.42 / max(_AngleFalloff, 0.25)));
float  yFade     = 1.0 - smoothstep(0.35, 0.50, abs(localPos.y));

// 3. 显式梯度采样，防止台阶深度跳变导致 Mipmap 溢出黑边
float2 uv    = saturate(localPos.xz + 0.5) * uvST.xy + uvST.zw;
half4  decal = SAMPLE_TEXTURE2D_GRAD(_BaseColorMap, sampler_BaseColorMap, uv, ddx(localPos.xz) * uvST.xy, ddy(localPos.xz) * uvST.xy);
```

| 石阶落叶贴花（关）                                                              | 石阶落叶贴花（开）                                                             |
|:-------------------------------------------------------------------------------:|:------------------------------------------------------------------------------:|
| ![石阶落叶关](/media/endfield/04_level_details/01_wuling_stairs_leaves_before.png)     | ![石阶落叶开](/media/endfield/04_level_details/01_wuling_stairs_leaves_after.png)     |

| 庭院积水贴花（关）                                                              | 庭院积水贴花（开）                                                             |
|:-------------------------------------------------------------------------------:|:------------------------------------------------------------------------------:|
| ![庭院积水关](/media/endfield/04_level_details/03_wuling_courtyard_puddle_before.png) | ![庭院积水开](/media/endfield/04_level_details/03_wuling_courtyard_puddle_after.png) |

---

## 六、参考资料

- Sébastien Lagarde & Charles de Rousiers (EA Frostbite, SIGGRAPH 2014), [Moving Frostbite to Physically Based Rendering](https://seblagarde.wordpress.com/wp-content/uploads/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf)（Specular IBL 归一化与盒投影探针）
- Brian Karis (Epic Games, SIGGRAPH 2013), [Real Shading in Unreal Engine 4](https://blog.selfshadow.com/publications/s2013-shading-course/karis/s2013_pbs_epic_notes_v2.pdf)（窗口化局部光衰减）
- Kim Pope (Relic Entertainment, GDC 2012), *Screen Space Decals in Warhammer 40,000: Space Marine*（深度投影贴花）
- Christian Schüler (2009), *Followup: Normal Mapping Without Precomputed Tangents*（切线空间与屏幕空间法线重建）

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产、材质、灯光与探针数据仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
