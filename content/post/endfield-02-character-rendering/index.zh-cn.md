---
title: 【技术分享】还原《终末地》（二）（上）：人物渲染
description: 拆解 Unity URP 14 还原《终末地》角色混合 NPR/PBR 渲染管线：面部 SDF、32³ 皮肤 3D LUT、清漆、丝袜、天使环、眉眼透发与平滑法线描边。
date: 2026-12-18T10:09:00+08:00
slug: endfield-02-character-rendering
image: cover.png
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

在《明日方舟：终末地》里角色渲染表现十分出色。把传统的NPR卡通渲染与PBR材质结合到一起，做出了很好看的效果。

这篇文章基于我在 Unity（URP 14）中对《终末地》官方角色材质的逆向与工程还原，记录这套渲染管线的具体实现。

> 作者在之前在AI时代之前手搓过 《崩铁》/ 《原神》 的角色渲染，所以这篇相比来说是写得比较得心应手的。
>
> [entropy622/Unity-URP-Shader-For-Starrail-Characters: A Unity URP Shader For Starrail Characters](https://github.com/entropy622/Unity-URP-Shader-For-Starrail-Characters)

---

## 一、先看实机：

<video playsinline preload="metadata" src="/media/endfield/03_scene_gi_ao_shadows/01_openworld_gi_ao_shadow_layers.mp4" controls style="width:100%;border-radius:6px;"></video>

实时划变叠加 6 个渲染层：

<video controls autoplay loop muted playsinline style="width:100%;border-radius:6px;" src="/media/endfield/character_rendering_breakdown/01_char_rendering_layers.mp4"></video>

横向对比：

![六层渲染管线逐层叠加对比](/media/endfield/character_rendering_breakdown/board_6layers_progression.jpg)

更多角色的渲染展示：

![](/media/endfield/character_rendering_breakdown/showcase_extra_characters.png)

![四位角色统一着色器影棚实机验证](/media/endfield/character_rendering_breakdown/board_multi_char_unified_shader.jpg)

---

## 二、整体管线总览

在工程实现上，我把角色的布料/金属、皮肤、面部、头发、表情叠加、眼部与透明叠层统一放在同一个多 Pass URP 着色器中，通过材质上的 `_SurfaceMode` 枚举分发到对应的光照模块，再配合两个轻量的 `ScriptableRendererFeature`（`CharacterLightingFeature` 与 `CharacterOutlineFeature`）完成跨 Pass 的深度/模板协作与后处理：

```mermaid
flowchart LR
    A["0. 环境准备<br/>CharacterLightingFeature<br/>注入影棚软箱 Cubemap 与体积参数"] --> B["1. Forward 主 Pass<br/>统一处理 7 种 SurfaceMode<br/>眉毛/虹膜写入 Stencil Bit 16"]
    B --> C["2. 眉眼透发 Pass<br/>CharacterHairOverBrow<br/>Stencil Equal 16 + ZTest Less<br/>视角淡出实现正脸透眉/侧脸变实"]
    C --> D["3. 平滑法线描边 Pass<br/>CharacterOutline<br/>UV2 烘焙平均法线背面挤出<br/>SDFMask.G 排除眼/口内部"]
    D --> E["4. 深度边缘光 Pass<br/>CharacterRim (仅大世界)<br/>采样场景深度差点亮剪影轮廓"]
    E --> F["5. 官方后处理 Pass<br/>EndfieldOfficialPostFeature<br/>LutBuilder2D 色调映射 + 压缩 Lerp Bloom"]
```

---

## 三、Layer 1 & 2：素模法线、PBR 通道打包与固有色层

<table>
<tr>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/layer_01_clay_normal.jpg" alt="Layer 1 素模与法线"/></td>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/layer_02_albedo.jpg" alt="Layer 2 基础固有色"/></td>
</tr>
<tr>
<td align="center"><b>Layer 1：素模与切线空间法线受光</b></td>
<td align="center"><b>Layer 2：纯基础固有色（Unlit Base Albedo）</b></td>
</tr>
</table>

### 1. PBR 综合贴图（`P` 贴图）的 4 通道复用

![服饰原贴图与 PBR 综合贴图（_P）RGBA 四通道拆解](/media/endfield/character_rendering_breakdown/tex_01_cloth_pbr_pack.jpg)

对应实时诊断视图：

![世界空间法线、PBR 通道与纯高光诊断视图](/media/endfield/character_rendering_breakdown/debug_normal_pbr_specular.jpg)

`_P` 贴图（`MetallicGlossMap`）的 RGBA 四通道分工：

- **R**：布料/护甲为**金属度（Metallic）**；头发材质复用为切线流向混合权重；
- **G**：**高光权重（Specular Weight）**，控制非金属反射率 $F_0 = 0.04 \times G$；
- **B**：**环境光遮蔽（AO）**；
- **A**：**光滑度（Smoothness）**，粗糙度 `roughness = 1 - A`。

### 2. 头发的专用驱动贴图：`P.R`、发丝扰动图与高光色阶图

![头发原贴图解析：HN 双法线拆用与 Kajiya-Kay 驱动纹理](/media/endfield/character_rendering_breakdown/tex_02_hair_hn_split.jpg)

1. **`P.R`（切线坐标系开关）**：在头发里不是金属度，而是 `tangent = lerp(cross(normal, axis), surface.tangentWS, P.R)` 的混合权重。**黑色区域**用头部全局轴推算统一发冠切线，保证头顶天使环不断裂；**白色区域**用网格 UV 切线，让长马尾和侧鬓高光顺着发束弯曲。
2. **`_LineMap`（发丝扰动图）**：竖向黑白条纹图，一图两用——低频采样扰动高光偏移 `_HairShift`，把齐平的光带打散成高低错落的锯齿；高频采样叠加 `lineContrast`，在发束之间压出细条暗纹。
3. **`_SpecRampMap`（高光色阶图）**：2D 彩色查找图，横轴按高光强弱、纵轴按视角与天使环上下沿采样，让高光从暖金色过渡到边缘偏冷青的色调，不至于发白。

---

## 四、Layer 3：面部 SDF、32³ 皮肤 3D LUT 与双采样风格化漫反射

![Layer 3 面部 SDF、皮肤 3D LUT 与风格化漫反射](/media/endfield/character_rendering_breakdown/layer_03_diffuse_sdf_lut.jpg)

如果对二次元角色直接套用写实引擎的兰伯特漫反射（$\max(N \cdot L, 0)$），会使得阴影变得很脏。因此，业界最通用的做法就是引入一张面部SDF贴图来手动控制阴影。（原、崩铁、鸣潮都是这么做的）

在拆解算法之前，先看官方用到的 5 张面部核心贴图：

- **Face SDF 光照图（拆出 `(R+G)/2` 与 `B` 通道）**、

- **掩码 `_SDFMask`（G 通道）**、

- **2×2 表情图集 `_EmotionMap`**、

- **`1024×32` 的 32³ 皮肤 3D `ShadowLUT`**，

- **`_DiffRampMap`（RGB 偏色带 + Alpha 阶梯曲线）**：

![面部 SDF、权限掩码、32³ 皮肤 3D LUT 与双通道 DiffRamp 原贴图拆解](/media/endfield/character_rendering_breakdown/tex_03_face_sdf_and_lut.jpg)

### 1. 面部 SDF

**面部 SDF（Signed Distance Field，有向距离场光照图）**的思路很直接：既然 3D 网格法线算出来的鼻影不好看，那就让美术把“**太阳从正面转到侧面再转到背面时，每一度角脸上应该出现的理想阴影形状**”压缩烘焙到一张灰度图里。运行时不再用网格法线点乘光线，而是只看**光线相对头部的水平夹角**，拿它作为阈值去截断这张 SDF 贴图。

直观看面部 SDF 是如何一步步生效的：

- **左图（掩码 `SDFMask.G`）**：区分哪些区域使用 SDF——白色区域走手绘 SDF，黑色区域（眼眶、嘴唇内部）改用常规受光；
- **中图（侧光下的 SDF 明暗遮罩）**：用光线相对头部的水平夹角去截断 SDF 距离场，再经过 `_DiffRampMap` 的 Alpha 曲线控制边界软硬度，算出一张 `0 ~ 1` 的明暗权重图（白 = 受光，黑 = 阴影）；
- **右图（同一侧光下的最终面部效果）**：把中图的明暗遮罩叠加上肤色与 3D LUT 暖影后，就是玩家实机看到的柔和侧光脸：

![侧光下面部 SDF 权限掩码、明暗遮罩与最终实机效果三栏对比](/media/endfield/character_rendering_breakdown/debug_face_sdf_channels.jpg)

```hlsl
// CharacterFace.hlsl - 区间阈值 Face SDF（左右光线自动镜像 UV）
float3 planarLight = SafeNormalize(lightDirection - headUp * dot(lightDirection, headUp));
float frontLight   = dot(planarLight, headForward);
float sideLight    = dot(planarLight, headRight);
float2 uv = surface.controlUV;
if (sideLight < 0) uv = uv * _FaceMirror.xy + _FaceMirror.zw;

float3 encoded       = SAMPLE_TEXTURE2D(_SDFLightmap, sampler_CharacterLinearClamp, uv).rgb;
float shadowThreshold = (encoded.r + encoded.g) * 0.5;   // 主阈值 = (R+G)/2，B 通道独立供侧缘法线使用

float halfFront       = frontLight * 0.5;
float thresholdCenter = clamp(0.5 - halfFront, 0.001, 0.999);
float lower           = max(2 * thresholdCenter - 1, 0);
float upper           = min(2 * thresholdCenter, 1);
float interval        = max(upper - lower, max(_FaceSDFSoftness, fwidth(shadowThreshold)));
float transition      = saturate((shadowThreshold - lower) / interval);
transition            = transition * transition * (3 - 2 * transition);
result.visibility     = saturate(abs(transition + max(halfFront, 0)));
```

### 2. 皮肤 3D LUT：让暗部变暖而不是发灰

直接把肤色乘以小于 1 的系数压暗，暗部会发灰发脏。官方用一张 **`1024 × 32` 展开的 32³ 色彩查找表（Shadow LUT）**，把输入肤色 $(R, G, B)$ 当作三维坐标，直接查出美术指定的暖色暗部（低开销模拟次表面散射 SSS）。

![直接线性压暗与官方皮肤 3D LUT 色卡对比](/media/endfield/character_rendering_breakdown/lut_03_swatch_compare.png)

官方把 $32 \times 32 \times 32$ 色彩立方体按蓝通道 $B$ 切成 32 片，横向平铺成 `1024 × 32` 贴图（高亮框内为常见瓷白肤色落点 Slice 26–27）：

![官方 1024x32 皮肤阴影 3D LUT 展开条带](/media/endfield/character_rendering_breakdown/lut_01_strip.png)

运行时用 `R/G` 走硬件双线性过滤，再对相邻两片 `B` 切片手动做一次 `lerp`，只需 2 次纹理采样，就能复现美术画好的皮肤暗部偏色效果：

![3D LUT 相邻 B 切片二维采样与线性插值示意](/media/endfield/character_rendering_breakdown/lut_02_slice_interp.png)

```hlsl
// CharacterDiffuse.hlsl - 1024x32 sRGB 3D 皮肤阴影查找表（固定 LOD 0 避开切片 Mip 噪点）
float3 SampleCharacterShadowLUT(float3 albedo)
{
    float size = max(_ShadowLutTex_TexelSize.w, 2);
    float3 lattice = saturate(LinearToSRGB(albedo)) * (size - 1);
    float blueSlice = floor(lattice.b);
    float2 uv = (float2(lattice.r + blueSlice * size, lattice.g) + 0.5) * _ShadowLutTex_TexelSize.xy;
    float3 first = SAMPLE_TEXTURE2D_LOD(_ShadowLutTex, sampler_CharacterLinearClamp, uv, 0).rgb;
    uv.x += size * _ShadowLutTex_TexelSize.x;
    float3 second = SAMPLE_TEXTURE2D_LOD(_ShadowLutTex, sampler_CharacterLinearClamp, uv, 0).rgb;
    return lerp(first, second, frac(lattice.b));
}
```

> 有两个坑需要注意:
>
> - 查表前必须 `LinearToSRGB(albedo)`：Shader 内部光照在 Linear 空间计算，但官方 LUT 贴图是按 sRGB 分布烘焙的.
>
> - 不能使用MipMap.

### 3. 双采样 `_DiffRampMap` 与二级深影

布料、金属与头发采用“三层阴影结构”：

1. 按主光方向采样 `_DiffRampMap`，取明暗权重 `alpha` 和偏色 `ramp.rgb`；
2. 再按相机朝向轴采样一次 `_DiffRampMap` 得 `viewAlpha`；
3. 构造更深且更高饱和的二级暗部 `deeper = CharacterSaturation(shadow * 0.65, 1.20)`，用 `saturate(alpha + viewAlpha)` 混合。

这样正对镜头的背光面会停留在干净的一级暗部，侧后方凹槽才会进入二级深影，避免整体过黑；最后再用 `ramp.rgb` 给暗部补色，同时保持原有亮度。

---

## 五、Layer 4：角色 PBR 材质（高光、环境反射、清漆、丝袜与天使环）

![Layer 4 头发各向异性、PBR 高光与影棚软箱 IBL](/media/endfield/character_rendering_breakdown/layer_04_spec_hair_ibl.jpg)

《终末地》角色既保留了二次元的干净通透，又有着写实游戏级别的金属、漆皮、丝缎和透明 PVC 质感。

先看同一套着色器在四位角色上呈现的几类常见材质：

<table>
<tr>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/pbr_01_si_satin_metal.jpg" alt="祀：丝缎与金属扣件"/></td>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/pbr_02_zhuangfy_brushed_metal.jpg" alt="庄方宜：拉丝金属与漆皮手套"/></td>
</tr>
<tr>
<td align="center"><b>祀</b>：白色丝缎、暗金扣件与编织布料</td>
<td align="center"><b>庄方宜</b>：拉丝哑光装甲与漆皮手套</td>
</tr>
<tr>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/pbr_03_yvonne_iridescent_pvc.jpg" alt="伊冯：粉透 PVC 夹克"/></td>
<td width="50%"><img src="/media/endfield/character_rendering_breakdown/pbr_04_lastrite_latex_silver.jpg" alt="别礼：漆皮与银色金属"/></td>
</tr>
<tr>
<td align="center"><b>伊冯</b>：透明虹彩 PVC 夹克</td>
<td align="center"><b>别礼</b>：高光漆皮与银色金属饰带</td>
</tr>
</table>

整体做法比较直接：漫反射继续走上一节的卡通阴影，高光和环境反射走 PBR 计算，两部分按金属度分工，再把清漆、丝袜、头发这类特殊材质作为分支接进去。

### 1. 漫反射与镜面的分工方式

```mermaid
flowchart TD
    A["读取表面参数<br/>Albedo + _P(R=金属度, G=高光权重, B=AO, A=光滑度)"] --> B["漫反射（NPR）<br/>Albedo × 0.96 × (1 - 金属度)<br/>Face SDF / 皮肤 3D LUT / DiffRamp"]
    A --> C["高光与环境反射（PBR）<br/>F0 = lerp(0.04 × P.G, Albedo, P.R)<br/>简化 GGX + 补偿后的环境反射"]
    B --> D["清漆透射衰减<br/>Diffuse × (1 - F_coat)"]
    C --> E["底层衰减 + 清漆 / 丝袜高光叠加"]
    D --> F["主光高光饱和度调整"]
    E --> F
    F --> G["+ 场景点/聚光 + 逆光轮廓光 + 自发光<br/>→ 后处理色调映射"]
```

从 `_P` 贴图读出金属度（`R`）、高光权重（`G`）、环境遮蔽（`B`）和粗糙度（`1 - A`）后，着色分为两条线：

1. **漫反射按金属度衰减**：`litAlbedo = albedo * 0.96 * (1 - metallic)`。
   - **金属区域（`metallic → 1`）**：漫反射归零，画面效果交由金属高光与环境反射控制；
   - **非金属区域（`metallic → 0`）**：漫反射走上一节的 `_DiffRampMap` 或皮肤 3D LUT，保持卡通阴影的干净观感；
   - **头发例外**：头发把 `P.R` 拿去存切线权重了，所以头发计算漫反射时把金属度强制当成 `0`。
2. **基础反射率 $F_0$**：
   $$F_0 = \text{lerp}\big(0.04 \times P_G,\ \text{Albedo},\ P_R\big)$$
   在 PBR 里，$F_0$ 决定材质正对视线时的反光强弱。普通非金属（布料、皮肤）大约在 `0.04` 以内，通过 `P.G` 可以进一步压低哑光布料的反光；金属则直接取固有色 `Albedo` 作为反光颜色。

---

### 2. 高光：简化 GGX、视角偏折半程向量与点光源处理

#### ① 简化 GGX

高光形状用的是官方简化后的 GGX 公式：去掉了 $1/\pi$ 系数，用更轻量的近似替代完整几何遮蔽项，并给结果加上了上限：

```hlsl
// CharacterSpecular.hlsl - 粗糙度过滤与简化 GGX
float FilterCharacterRoughness(float roughness, float3 normal)
{
    float variance = dot(ddx(normal), ddx(normal)) + dot(ddy(normal), ddy(normal));
    return sqrt(saturate(roughness * roughness + min(variance * 0.35, 0.15)));
}

float PresetGGXDistribution(float normalHalf, float alphaSquared)
{
    float denominator = normalHalf * normalHalf * (alphaSquared - 1) + 1;
    denominator *= denominator;
    float distribution = abs(denominator - alphaSquared) <= 1e-5
        ? 1 : alphaSquared / max(denominator, 1e-20);
    return min(distribution, 2048);
}

float PresetGGXLobe(float distribution, float normalView, float alpha)
{
    return clamp(0.5 * distribution / (2 * normalView + alpha + 1e-4) - 6.103515625e-5, 0, 20);
}
```

#### ② 主方向光的视角牵引半角向量（View-Biased Half Vector）

标准 PBR 用 $H = \text{normalize}(V + L)$。但太阳高挂 60°～75° 时，垂直衣领、裙摆、丝袜的法线接近水平，很难命中半角向量，高光会直接消失。

终末地专门改造了主光的半角向量：

```asm
; 官方 HGRP_CharacterNPR 片段（构造视角牵引半角向量 H）
add r15.w, r22.y, l(-0.500000)           ; light.y - 0.5
mad r26.y, r6.w, r15.w, l(0.500000)      ; lift.y = lerp(0.5, light.y, lit)
mov r26.xz, cb0[6].xxzx                  ; lift.xz = 相机后向水平轴 (cb0[6] 指向相机)
dp3 r15.w, r26.xyzx, r26.xyzx
rsq r15.w, r15.w
mul r26.xyz, r15.wwww, r26.xyzx          ; lift = normalize(lift)
add r26.xyz, r26.xyzx, r26.xyzx          ; 2 * lift
mad r22.xyz, r22.xyzx, r6.wwww, r26.xyzx ; lit * L + 2 * lift
add r15.w, r6.w, l(2.000000)             ; 2 + lit
mad r22.xyz, r5.xyzx, r15.wwww, r22.xyzx ; (2 + lit) * V + lit * L + 2 * lift
dp3 r15.w, r22.xyzx, r22.xyzx
rsq r15.w, r15.w
mul r22.xyz, r15.wwww, r22.xyzx          ; H = normalize(...)
```

对应 HLSL：

```hlsl
// CharacterSpecular.hlsl - 官方视角牵引半角向量（PresetBiasedHalfDirection）
float3 PresetBiasedHalfDirection(float3 viewDirection, float3 lightDirection, float lit)
{
    float3 cameraBack = normalize(UNITY_MATRIX_I_V._m02_m12_m22);
    float3 lift       = SafeNormalize(float3(cameraBack.x, lerp(0.5, lightDirection.y, lit), cameraBack.z));
    return SafeNormalize((2 + lit) * viewDirection + lit * lightDirection + 2 * lift);
}
```

![标准 PBR 半角向量与终末地视角牵引半角向量几何对比](/media/endfield/character_rendering_breakdown/diag_01_view_biased_half.png)

无论太阳多高，$(2 + \text{lit}) V$ 与水平朝向相机的 $2 \cdot \text{lift}$ 都会把 $H_{\text{biased}}$ 拉回到视线仰角 $10^\circ\text{–}18^\circ$ 附近，保证服饰与金属扣件时刻有稳定高光。

#### ③ 点光源与聚光灯切回正常半程向量

终末地场景里的点光源和聚光灯（路灯、室内顶灯）没有使用上面的视角偏折，而是直接用标准的 $H = \text{normalize}(V + L)$，同时对过亮的近距离灯光做了一层平滑限幅：

```hlsl
// CharacterLighting.hlsl - 场景点/聚光高光（正常半程向量 + 亮度上限）
float3 rawLight     = light.color * atten;
float  maxC         = max(rawLight.r, max(rawLight.g, rawLight.b));
float  knee         = lerp(0.75, 0.50, saturate(mainShadowVisibility));
float3 clampedLight = rawLight / max(maxC * knee, 1.0);

float3 H    = SafeNormalize(viewDirection + light.direction);
float  D    = PresetGGXDistribution(saturate(dot(N, H)), alpha * alpha);
float  lobe = PresetGGXLobe(D, saturate(dot(N, viewDirection)), alpha);
float3 F0   = lerp((0.04 * surface.specularWeight).xxx, surface.albedo, surface.metallic);
float3 spec = clampedLight * F0 * lobe * (isSkin ? 0.12 : 0.42) * saturate(dot(N, light.direction));
```

这样角色经过路灯或进入室内大厅时，金属和衣服上的高光会跟着真实灯光的方向移动，靠近强灯也不容易过曝。

---

### 3. 清漆与丝袜两个特殊分支

除了常规布料与金属，`EvaluatePresetCloth` 里还内置了**清漆**与**丝袜**两个可选分支，按材质球开关按需启用。

#### ① 双层清漆与虹彩（PVC / 漆皮 / 轻纱）

**适用部位**：主要用于需要“底层布料/底色 + 表层光滑透明涂膜”双层质感的部件

**伊冯的透明虹彩 PVC 外套**、**别礼的高光漆皮饰件**，以及**祀与庄方宜服饰上的光面涂漆、缎带和半透明轻纱**走的都是这个分支。

![双层清漆独立法线与透射光路示意](/media/endfield/character_rendering_breakdown/diag_clearcoat_layers.png)

双层清漆用于模拟“底层是布料或底漆，表面还罩着一层光滑透明涂膜”的结构：

```hlsl
// CharacterSpecular.hlsl - 双层清漆（独立法线 + 底层透射衰减 + 虹彩）
float  coverage = SAMPLE_TEXTURE2D(_ClearCoatMask, sampler_CharacterLinearRepeat, surface.uv).r * _ClearCoatStrength;
float3 coatN    = normalize(lerp(surface.geometricNormalWS, normal, _CoatNormalMode));
float  coatA    = max((1 - _ClearCoatSmoothness) * (1 - _ClearCoatSmoothness), 0.0078125);
float  coatD    = PresetGGXDistribution(dot(coatN, halfDirection), coatA * coatA);
float  coatV    = saturate(dot(coatN, viewDirection));
float  grazing  = pow(1 - saturate(dot(viewDirection, halfDirection)), 5);
float  viewGrz  = pow(1 - coatV, 3.2);

float3 coatIrid = lerp(1.xxx, lerp(1.xxx, ramp * 1.20 + 0.20, saturate(0.20 + viewGrz * 1.10)),
                       _SpecRampIridescent * _UseSpecRamp);
float3 coatF0   = lerp(float3(0.04, 0.04, 0.04), _CoatColor.rgb, _CoatMetallic) * coatIrid;
float3 fresnel  = lerp(coatF0, coatIrid, grazing) * coverage * coatSpecGate;

// 表层反射掉 fresnel 后，底层漫反射与高光对应衰减
float3 coatSpec    = clamp(0.5 * coatD / (2 * coatV + coatA + 1e-4) * fresnel, 0, 20);
diffuseAttenuation = 1 - saturate(fresnel * (1 - premulMask * 0.75));
specular           = specular * (1 - coverage * saturate(fresnel)) + coatSpec;

// 表层清漆单独算一份环境反射
float2 coatBRDF = PresetEnvironmentBRDF(coatA, coatV);
indirect += coatEnvRefl * PresetEnvironmentEnergy(coatF0, coatBRDF) * coverage * coatEnvGate * coatEnergy;
```

#### ② 丝袜：边缘透肤与纵向高光

**佩丽卡的连裤袜**和**别礼胸腹的灰白透肤内衬**走的是这个分支:

![丝袜边缘透肤与纵向高光分布示意](/media/endfield/character_rendering_breakdown/diag_stocking_pbr.png)

丝袜效果分两部分完成：

- **固有色阶段（左图）**：正对视线（`NoV ≈ 1`）时视线只穿过单层网眼，透出底下的肤色；到了腿部轮廓边缘（`NoV → 0`），视线斜着穿过更多纤维，颜色过渡为丝袜本色；
- **高光阶段（右图）**：普通高光在各个方向上宽度相同，而丝袜把粗糙度沿切线和副切线拆成 `widthT` 和 `widthB`，让高光顺着腿部纵向拉长；

```hlsl
// CharacterSpecular.hlsl - 丝袜纵向拉长高光
float  aniso   = lerp(_StockingAnisotropy, 0.5, saturate(surface.alpha * 0.5));
float  widthT  = alpha * (1 + aniso), widthB = alpha * (1 - aniso);
float  product = widthT * widthB;
float3 T       = SafeNormalize(surface.tangentWS - normal * dot(normal, surface.tangentWS));
float3 B       = cross(normal, T) * surface.tangentSign;
float3 Hs      = SafeNormalize(halfDirection + viewDirection * _StockingSpecularValue);
float3 proj    = float3(widthB * dot(T, Hs), widthT * dot(B, Hs), product * dot(normal, Hs));
float  denom   = dot(proj, proj); denom *= denom;
float  num     = product * product * product;
float  anisoD  = abs(denom - num) <= 1e-5 ? 1 : num / max(denom, 1e-20);
lobe += clamp(anisoD, 0, 20) * lerp(_StockingSpecular, _StockingWetSpecular, _TPRainWeather.y) * _StockingStrength;
```

---

### 4. 大世界环境融合

把角色放进大世界时，还需要一些调整来让角色融入环境：

1. **环境光色相限制**：角色会采样大世界的 3D 体素环境光，但直接乘在身上容易让角色在竹林或草地里显得发绿。官方的做法是先把环境光转到 HSV 空间，把偏蓝绿的饱和度压低（上限 `0.35 × V`，暖色放宽到 `0.70 × V`），再用 `2 / (2 - S)` 补回亮度，让角色带一点环境氛围，同时肤色和浅色衣服保持干净。
2. **暗色区域的逆光轮廓光**：大世界逆光时，只对本身较暗的衣服点亮轮廓光，皮肤、浅色头发和白裙不触发，避免轮廓泛白。

---

### 6. 发丝 Kajiya-Kay 天使环：`pow(sin θ, 200)` 与双叶高光

头发由圆柱纤维并排构成，高光垂直于发丝切线 $T$ 拉成弧带（各向异性高光，俗称“天使环”）。

<img src="/media/endfield/character_rendering_breakdown/ref_hair_angel_ring.png" title="" alt="" width="99" />

Kajiya-Kay 模型用 $\sin\theta = \sqrt{1 - (T \cdot H)^2}$ 计算垂直度。

终末地的实现整体由三层组成：

1. **主天使环**：按 `_HairShift` 偏移并叠加 `_LineMap` 扰动，再查 `_SpecRampMap` 着色；
2. **副彩色高光**：更大偏移 `_HairShift2` + 更宽瓣宽，乘 `_HairSecondaryTint`、光滑度与 `(1 - primaryPeak)` 互斥遮罩；
3. **暗部对比与边缘处理**：高光带下方轻微压暗漫反射拉出反差，轮廓边缘用 `edgeFade` 衰减防止锯齿白边。

| ① 主天使环（`_HairShift` + `_LineMap` 扰动）                               | ③ 暗部对比与边缘处理                                                                     | ④ 三层叠加成片                                                                      |
|:--------------------------------------------------------------------------:|:----------------------------------------------------------------------------------------:|:-----------------------------------------------------------------------------------:|
| ![主天使环](/media/endfield/character_rendering_breakdown/hair_layer_01_primary.jpg) | ![暗谷压暗与边缘消隐](/media/endfield/character_rendering_breakdown/hair_layer_03_valley_edge.jpg) | ![头发三层叠加成片](/media/endfield/character_rendering_breakdown/hair_layer_04_combined.jpg) |

```hlsl
// CharacterSpecular.hlsl - Kajiya-Kay 
float CharacterStrandLobe(float3 strand, float3 normal, float3 halfDirection, float shift, float width)
{
    float3 shiftedStrand = SafeNormalize(strand + normal * shift);
    float tangentHalf    = dot(shiftedStrand, halfDirection);
    float originalWidth  = max(width, 0.015);
    float variance       = min(fwidth(tangentHalf), originalWidth * 0.35);
    float filteredWidth  = sqrt(originalWidth * originalWidth + variance * variance);
    float sineSquared    = max(1 - tangentHalf * tangentHalf, 1e-8);
    float exponent       = 0.5 / (filteredWidth * filteredWidth);
    return pow(sineSquared, exponent) * originalWidth / filteredWidth;
}
```

---

## 六、Layer 5：眉眼透发 Stencil、与平滑法线描边

![Layer 5 眉眼透发、虹膜与玉角视差及烘焙平滑法线描边](/media/endfield/character_rendering_breakdown/layer_05_stencil_parallax_outline.jpg)

面部特写：

![祀面部特写：眉眼透发、宝石感虹膜、墨玉角视差与精细描边](/media/endfield/character_rendering_breakdown/closeup_final_portrait.jpg)

### 1. 眉眼透发（HairOverBrow）：Stencil Bit 16 + 侧脸淡出

如果直接把头发做成半透明，深度排序错乱且开销大。官方采用 **Stencil Bit 16 两阶段渲染**：

1. **标记**：眉毛、眼线、虹膜在主 Pass 写入 `Stencil Ref 16 / WriteMask 16 / Pass Replace`；
2. **避让**：头发主 Pass 设 `Comp NotEqual 16`，避开眉眼像素，其余部分正常走不透明渲染；
3. **补绘**：`CharacterHairOverBrow` Pass 紧跟在不透明后，只对 `Comp Equal 16` 且 `ZTest Less`（避免脑后头发穿出）的像素半透明重绘刘海。

同时用 `dot(_HeadForward, viewDirection)` 做视角淡出——正脸半透（`0.50 ~ 0.72`），转到侧脸自动变 `1.0` 不透明，防止透过鬓角看到眉毛穿帮：

```hlsl
// EndfieldHybrid.shader - HairOverBrow Pass（正脸柔透、侧脸全实）
float headFacing = saturate(dot(SafeNormalize(_HeadForward.xyz), viewDirection));
float sideOpaque = 1 - smoothstep(0.24, 0.60, headFacing);
float frontAlpha = lerp(0.50, 0.72, surface.baseTexel.a);
float alpha      = lerp(frontAlpha, 1.0, sideOpaque);
return half4(MixFog(max(color, 0), input.fog), saturate(alpha));
```

开关对比：

![关闭与开启 Stencil Bit 16 眉眼透发对比](/media/endfield/character_rendering_breakdown/compare_hair_over_brow_stencil.jpg)

### 2. 平滑法线描边与描边定宽

采用法线外扩来描边，下面都是一些NPR中通用的描边处理:

1. **UV2 烘焙平滑法线**：离线将硬边重合顶点的法线平均并压成切线空间 `(x, y)` 存进 `TEXCOORD1`，运行时还原 Z 分量后挤出；
2. **裁剪空间定宽**：视图空间归一化后按 `_ScaledScreenParams.xy` 与 `positionCS.w` 缩放，保持屏幕像素宽度稳定；

---

## 七、Layer 6：后处理

![Layer 6 官方色调映射、压缩 Lerp Bloom 与最终成片](/media/endfield/character_rendering_breakdown/layer_06_final_official.jpg)

1. **`LutBuilder2D` 色调映射**：在 AP1 色域下压低过亮的高光，让 Layer 5 偏硬的亮部过渡得更柔和；

2. **Bloom 辉光**：先对高于 `0.30` 的亮部做一次幂函数压缩，再与原图按比例混合：

$$\text{Bloom}_{\text{compressed}}(b) = 1.4938 \cdot b^{0.33} - 0.70 \quad (b > 0.30)$$

抗锯齿采用 **4× MSAA + SMAA High**。

---

## 八、参考资料

- **PBR / GGX / 多重散射 IBL**
  - Bruce Walter et al. (EGSR 2007), *Microfacet Models for Refraction through Rough Surfaces*（GGX 微表面模型）
  - Brian Karis (SIGGRAPH 2013), *Real Shading in Unreal Engine 4*
  - Emmanuel Turquin (SIGGRAPH 2019), *Practical Multiple Scattering Compensation for Microfacet Models*
  - Carmelo J. Fdez-Agüera (JCGT 2019), [A Multiple-Scattering Microfacet Model for Real-Time Image-Based Lighting](https://jcgt.org/published/0008/01/03/)
- **头发、皮肤与布料着色**
  - James T. Kajiya & Timothy L. Kay (SIGGRAPH 1989), *Rendering Fur with Three Dimensional Textures*
  - Thorsten Scheuermann (GDC 2004), *Practical Real-Time Hair Rendering and Shading*
  - Eric Penner & George Borshukov (GPU Pro 2, 2011), *Pre-Integrated Skin Shading*
  - Brent Burley (SIGGRAPH 2012), *Physically-Based Shading at Disney*（Clearcoat 与 Principled BRDF）
  - Alejandro Conty Estevez & Christopher Kulla (SIGGRAPH 2017), *Production Friendly Microfacet Sheen BRDF*（Charlie Sheen）
- **管线与色彩空间**
  - Academy of Motion Picture Arts and Sciences, [ACES (Academy Color Encoding System)](https://acescentral.com/)
  - [Unity 官方文档 —— URP ScriptableRendererFeature](https://docs.unity3d.com/cn/2022.3/Manual/urp/renderer-features/create-custom-renderer-feature.html)

> **素材声明**：本文角色模型、贴图与参数数据源自《明日方舟：终末地》（鹰角网络）客户端公开资源的个人学习与图形学拆解研究，仅用于非商业技术交流，原始资产版权归原版权方所有。

---

## 自荐

作者是香港中文大学（深圳）28 届本科生，目前在司内日常实习，春节后需先回校完成学业，**5 月中旬之后**可以重新到岗。意向 **游戏客户端 / 图形研发 / TA** 方向，如果有团队或项目组愿意在暑期实习捞捞我，非常欢迎联系，或者到时候在人才库里捞一下~

- 微信号：`hskc20060708`
- 邮箱：`1450431082@qq.com`

<img src="/media/endfield/character_rendering_breakdown/ca3abe50-5acd-4f42-83bc-345c4ad80627.gif" title="" alt="" width="174" />
