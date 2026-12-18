---
title: 【技术分享】还原《终末地》（六）：场景植被渲染——草木着色、风动交互与落花落叶
description: 拆解开放世界植被渲染：通道打包与顶点支点权重、草丛地表法线融合与树冠逆光透射、三级归一化保长风动、GPU Instancing 合批与落花落叶。
date: 2026-12-18T10:04:00+08:00
slug: endfield-06-scene-foliage
image: cover.png
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》开放世界植被的差异化受光、分级风动、GPU Instancing 批量绘制与落花落叶。

---

## 一、先看实机

<video playsinline preload="metadata" src="/media/endfield/wuling_foliage_motion/meadow_walk.mp4" controls style="width:100%;border-radius:6px;"></video>

| 官方实机                                                                     | URP 还原                                                                 |
|:----------------------------------------------------------------------------:|:------------------------------------------------------------------------:|
| ![白花大道官方](/media/endfield/render_suite_refs/ow_04_blossom_avenue_ref.jpg)      | ![白花大道还原](/media/endfield/03_scene_gi_ao_shadows/spot_1821_ours.jpg)       |
| ![景玉谷油菜花田官方](/media/endfield/render_suite_refs/ow_02_jingyu_canola_ref.jpg) | ![景玉谷油菜花田还原](/media/endfield/03_scene_gi_ao_shadows/spot_1820_ours.jpg) |

---

## 二、起点：贴图与顶点数据

植被由**镂空面片 + 通道打包贴图 + 顶点控制权重**共同驱动。核心资产包含四张贴图：

| 枝叶底色与镂空                                            | 法线、粗糙度与厚度打包图                                    | 花草底色与镂空                                             | 4×2 落花与落叶图集                                             |
|:---------------------------------------------------------:|:-----------------------------------------------------------:|:----------------------------------------------------------:|:--------------------------------------------------------------:|
| ![枝叶底色](/media/endfield/06_scene_foliage/tex_leaf_albedo.jpg) | ![枝叶打包图](/media/endfield/06_scene_foliage/tex_leaf_packed.jpg) | ![花草底色](/media/endfield/06_scene_foliage/tex_grass_flower.jpg) | ![落花落叶图集](/media/endfield/06_scene_foliage/tex_petals_atlas.jpg) |

- **打包贴图通道**：`RG` 存叶片凹凸法线、`B` 存粗糙度、`A` 存叶片厚度（`1 - A` 作为逆光透光率）；
- **顶点色 `RGBA`（风动权重）**：`A` 控制主干、`B` 控制树枝、`G` 控制草尖与细叶；
- **额外 UV 通道（旋转支点）**：存储每根枝条或每株草的根部坐标，风吹时绕真实根部弯曲而非整块平移。

---

## 三、草丛与树冠的差异化受光

1. **树干与树枝**：实心硬表面，直接走标准不透明 PBR 材质；
2. **草丛（融进地面）**：将草叶法线整体朝地表法线方向掰平，统一草与脚下泥土的受光夹角，再按高度轻微压暗草根做出贴地厚度；
3. **树冠（球面法线 + 逆光透射）**：离线把整团树冠的顶点法线改为从树冠中心向外辐射，拉出完整柔和的向阳面与背阴面；迎着太阳观察时，用 `1 - packed.a` 作为透光率，并提取叶片纯色相 `chroma` 叠加上前向散射相函数，保持薄叶透光质感且不发白过曝。

```hlsl
// 1. 树冠背面自阴影 + 透光率 (1 - packed.a)
half thickness     = saturate(1.0h - packed.a);
half backDot       = saturate(dot(nMapped, -sun.direction) * 0.5h + 0.5h);
half canopyShadow  = sun.shadowAttenuation * saturate(1.0h - pow(backDot, _FakeShadowPow) * _FakeShadowStrength);

// 2. 提取纯色相 chroma，按视角与太阳迎光夹角计算前向透射强度 phase
half  signedNoL    = dot(nMapped, sun.direction);
half3 chroma       = color / max(0.01h, max(color.r, max(color.g, color.b)));
half  VdotNegL     = saturate(dot(-viewDir, sun.direction));
half  phaseDenom   = 1.0h - 0.64h * VdotNegL * VdotNegL;
half  phase        = 0.36h / (phaseDenom * phaseDenom);

half3 sssRadiance  = (color * (saturate(signedNoL + sssStr) - saturate(signedNoL))
                   + chroma * (thickness * _Transmission * saturate(0.5h - signedNoL) * phase))
                   * sun.color * canopyShadow;
```

---

## 四、分级风动系统

<video playsinline preload="metadata" src="/media/endfield/06_scene_foliage/tree_wind_clean.mp4" controls style="width:100%;border-radius:6px;"></video>

- **`A` 通道（主干）**：驱动整棵主干绕树根缓慢晃动；
- **`B` 通道（树枝）**：驱动每根枝条绕自身支点叠加 4 档不同频率正弦波（打破节拍器式齐步晃动），沿风向偏移后再归一化拉回原始枝长 `length(span)`，只弯不拉长；
- **`G` 通道（细叶与草尖）**：采样滚动风噪贴图做高频轻颤与草浪起伏。

```hlsl
// 枝条绕支点叠加 4 档谐波弯曲，并归一化严格保持原枝长不变
float  noise     = SAMPLE_TEXTURE2D_LOD(_PlantNoise, sampler_PlantNoise, uvB, 0).g;
float  phaseB    = windClock * _BranchFreq + noise * 25.132742;
float  harmonics = dot(sin(phaseB * float4(1, 0.5, 0.25, 0.125)), branchWeights);
float  amount    = 0.5 * scaleX * branchWeight * _BranchAmp * (steady * _BranchSteady + ease * harmonics);

float3 span      = worldPos - branchPivot;
delta += SafeNormalize(span + float3(windDir.x, 0, windDir.y) * amount) * length(span) - span;
```

---

## 五、GPU Instancing 批量构建与落花

### 1. GPU Instancing 合批绘制

全图 185 万棵植被由 **216 种单株原型网格 + `Matrix4x4` 摆放表** 运行时实例化拼出：

![单株原型网格与矩阵批渲染出一片树林](/media/endfield/06_scene_foliage/diag_gpu_instancing.png)

- **1 份原型网格**：每种树仅存 1 份模型，通常拆成两个子网格（`SubMesh 0` 不透明树干、`SubMesh 1` 镂空树冠）；
- **单实例 64 字节**：每棵树或草丛只存一个 `Matrix4x4`，按 `48 m` 空间格分桶并按树种连续排列，每凑满 `1,023` 个实例合批提交一次 Draw Call；
- **阴影分级**：草丛与灌木不投阴影，仅 `32 m` 内高大乔木与竹林开投影，画面外 `95 m` 内树冠保持 `ShadowsOnly` 补投。

```csharp
// 每攒满最多 1,023 棵同树种矩阵，按子网格（树干 / 叶簇）一次性提交 GPU Instancing
for (int sub = 0; sub < treeMesh.subMeshCount; sub++)
{
    Graphics.DrawMeshInstanced(
        treeMesh, sub, materials[sub],
        batchMatrices, batchCount,
        null, shadowMode, true, layer, cam);
}
```

### 2. 空中飘花与地面落花

- **空中落花与落叶**：加载植被数据时顺手按树种缓存树冠世界坐标，运行时仅从相机 `46 m` 内真实树冠下方生成 4 × 2 图集花瓣（白樱白瓣、桃树粉瓣、绿树绿叶，进室内自动关闭）；
- **地面落花**：铺在路面的静态镂空薄片，关闭自身投影、开启接收阴影。

| 空中落花                                                                     | 地面静态花瓣                                                  |
|:----------------------------------------------------------------------------:|:-------------------------------------------------------------:|
| ![空中白樱落花](/media/endfield/04_foliage_tyndall/after_blossom_falling_petals.png) | ![地面落花](/media/endfield/06_scene_foliage/ground_petals_03_on.jpg) |

---

## 六、参考资料

- Tiago Sousa (Crytek, *GPU Gems 3*, Chapter 16, 2007), [Vegetation Procedural Animation and Shading in Crysis](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis)（主干/枝条/叶片三级风动与草木着色）
- Colin Barré-Brisebois & Marc Bouchard (EA DICE, GDC 2011), *Approximating Translucency for a Fast, Cheap and Convincing Subsurface Scattering Look*（植被背光透射）
- Michael Toksvig (2005), *Mipmapping Normal Maps*, Journal of Graphics Tools（高光法线方差抗锯齿）

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产、植被模型与环境参数仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
