---
title: 【技术分享】还原《终末地》（四）：大世界地编、LOD 与百万物件加载
description: 拆解如何把 1.8 km × 3.0 km、31.9 万静态实例与 185 万植被装进 Unity URP：二进制流式打包、两级包围球裁剪、免开方静态 LOD 与步长抽稀。
date: 2026-12-18T10:06:00+08:00
slug: endfield-04-world-building-lod
image: cover.jpg
tags:
  - Unity
  - URP
  - Shader
  - 技术美术
  - 终末地
---

> 系列目录：[返回《还原〈终末地〉》展示与总览](/blog/endfield-01-overview)

> 本文聚焦《终末地》大世界的数据打包结构、两级视锥剔除、静态 LOD 与百万植被合批加载——如何把 `1.8 km × 3.0 km`（**31.9 万静态实例** + **185 万棵植被**）装进 Unity URP 实时运行。

---

## 一、先看实机

<video playsinline preload="metadata" src="/media/endfield/04_world_building_lod/01_canola_world_building_layers.mp4" controls style="width:100%;border-radius:6px;"></video>

---

## 二、二进制打包与流式加载结构

为避免在场景里塞入几十万个 `GameObject` 导致 `.unity` 场景膨胀，全图网格、摆放矩阵、多级低模、植被与碰撞数据全部打包为顺序读取的二进制文件，场景内仅保留一个入口节点统一管理加载与合批提交：

| 数据文件（`Local/Data/`）          | 体积      | 内容                                                          |
|:---------------------------------- |:--------- |:------------------------------------------------------------- |
| `meshes_pack.bytes`                | `358 MB`  | 去重后的 **4,512 个模型网格**，单文件顺序读取（约 `0.7 s`）   |
| `static_cells.bytes`               | `20.9 MB` | **319,571 个静态实例**，按空间格存储并按模型 ID 连续排列      |
| `static_lods.bytes`                | `134 MB`  | 静态多级低模网格与原厂屏幕占比切换链，上传显存后释放 CPU 副本 |
| `gpu_foliage.bytes`                | `113 MB`  | **1,853,920 棵 GPU 植被**（216 种，按 `48 m` 空间格分桶）     |
| `walkable_cells.bytes`             | `4.4 MB`  | **97,537 个**可行走与建筑碰撞索引，按 `64 m` 空间格分桶       |
| `terrain_full.bytes`               | `1.5 MB`  | 24 块地形高度场与地表混合权重                                 |
| `official_decals.bytes`            | `1.26 MB` | **12,631 处投影贴花**，按 `64 m` 格裁剪后 GPU 实例化绘制      |
| `official_lights.bytes`            | `0.1 MB`  | **1,549 盏局部灯光**，运行时动态复用 16 盏灯光池              |
| `official_reflection_probes.bytes` | `73.6 MB` | **522 个本地反射探针**，按距离懒加载并自动释放显存            |

```mermaid
flowchart LR
    A["meshes_pack + static_lods<br/>去重网格与低模链"] --> D["顺序加载与按模型分组"]
    B["static_cells<br/>31.9 万静态实例"] --> D
    C["gpu_foliage<br/>185 万 GPU 植被"] --> D
    D --> E["模型级包围球 O(1) 粗剔除"]
    E --> F["空间格视锥 / 阴影射线相交<br/>静态 LOD + 植被步长抽稀"]
    F --> G["DrawMeshInstanced 合批<br/>复用缓冲 · 每批 1,023 实例"]
    D --> H["64 m 空间格动态碰撞箱<br/>玩家周围 108 m 滑窗挂载"]
```

- **按模型 ID 连续排列**：加载时把同一模型的空间格排成连续区间，渲染阶段直接顺着区间把可见实例拼进复用的 `Matrix4x4[1023]` 缓冲，零每帧 GC 分配；
- **滑动窗口碰撞加载**：全图 `97,537` 个碰撞体按 `64 m × 64 m` 分桶，仅在玩家周围 `108 m` 半径内动态挂载 `MeshCollider`，离开后自动卸载。

![64 m 空间格动态碰撞箱流式加载窗口示意](/media/endfield/04_world_building_lod/diag_collider_streaming.png)

---

## 三、两级裁剪、静态 LOD 与远景抽稀

![按物体尺寸分档的视距裁剪与 GPU 植被远景隔点抽稀示意](/media/endfield/04_world_building_lod/diag_distance_lod_thinning.png)

1. **两级包围球剔除 + 分档视距**
   初始化时为每个模型合并一个总包围球，每帧先做 `O(1)` 距离与视锥初筛，直接跳过 **70%+** 画面外或超距模型，再遍历剩余空间格。最远可见距离按网格尺寸与类别分档`；进入室内大厅后自动收紧室外视距。
2. **多级 LOD**
   带多级低模的静态实例按垂直焦距平方比较 `size · m₁₁² < threshold · dist²` 选择当前 LOD。
3. **GPU 植被远景步长抽稀**
   216 种草木不逐一制作低模，而是按距离阶梯隔点跳过实例：比如草地在 `16 m` 内全量，`16~24 m` 抽半，超过 `24 m` 三选一，远看密度接近而顶点数大幅下降。

```csharp
// 1. 模型级包围球 O(1) 粗剔除 + 视野外阴影射线相交判定
bool groupVisible = gDistSq <= gMax * gMax && InsideFrustum(g.groupCenter, g.groupRadius);
bool groupShadow  = g.canCastShadow && ReachesShadowReceivers(g.groupCenter, g.groupRadius);
if (!groupVisible && !groupShadow) continue;

// 2. 免开方屏幕占比选静态 LOD：比较 ref.w * m11² 与 threshold * dist²
int SelectStaticLod(NativeLodPoint pt, Vector3 eye, float projY2)
{
    float distSq    = (eye - (Vector3)pt.reference).sqrMagnitude;
    float projected = pt.reference.w * projY2;
    int   level     = 0;
    while (level < pt.chain.upper.Length && projected < pt.chain.upper[level] * distSq) ++level;
    return level;
}

// 3. GPU 植被按距离阶梯隔点抽稀，凑满 1,023 实例合批提交
int stride = g.isTreeOrFar
    ? (distSq > 145f * 145f ? 3 : (distSq > 85f * 85f ? 2 : 1))
    : (distSq >  24f *  24f ? 3 : (distSq > 16f * 16f ? 2 : 1));

for (int idx = 0; idx < cell.matrices.Length; idx += stride) {
    scratch[count++] = cell.matrices[idx];
    if (count == 1023) FlushInstanced(g.mesh, g.material, scratch, ref count, cam);
}
```

---

## 四、参考资料

- [Unity Manual — `Graphics.DrawMeshInstanced`](https://docs.unity3d.com/ScriptReference/Graphics.DrawMeshInstanced.html)
- [Unity Manual — `Mesh.UploadMeshData`](https://docs.unity3d.com/ScriptReference/Mesh.UploadMeshData.html)

> **素材声明**：本文涉及的《明日方舟：终末地》场景资产与地编数据仅用于个人技术研究、实时渲染管线学习与非商业技术分享，所有美术与知识产权均归鹰角网络（Hypergryph）所有。
