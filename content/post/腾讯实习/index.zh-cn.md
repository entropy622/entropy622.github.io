---
title: 腾讯游戏客户端实习
description: 在腾讯参与 2D 动态立绘工具 Picmotion、Asset Clinic 的 Maya 合规插件与资产生产流水线开发的一段实习记录。
date: 2026-12-09
slug: tencent-internship
hidden: true
comments: false
_build:
    list: never
    render: always
---

2026 年 9 月到 12 月，我在腾讯做**游戏客户端实习**。岗位名字挂着客户端，实际落地的几乎都是图形与美术生产工具链。这段实习的核心投入在 **Picmotion**（2D 动态立绘工具链），同时也负责了 **Asset Clinic** 的 Maya 合规减面插件与 Web 端资产生产流水线。

## Picmotion

一套完整的 Agent 制作 Spine 动画的流水线，涵盖从拆图，Mesh，绑骨，动画的全流程。

![Picmotion 桌面编辑器主界面](picmotion-workspace.png)

### 编辑与计算分离的架构

桌面端基于 **Electron、React 和 TypeScript**，核心边界是把唯一的作者状态、领域命令和统一撤销历史收拢在 TypeScript 的编辑核心里。Python 侧只负责固定输入下的烘焙、算法计算、格式编解码和原子文件事务，不持有撤销栈。

- **同步交互与无阻塞保存**。
- **人机共用同一套内核**。CLI、Python Workspace 和 MCP 通过连接或拉起隐藏的 Electron 宿主进入同一套路由，修改请求带 `request_id` 保证幂等。

### 拆件补图、轮廓网格与交互绑定

在编辑器内，我把立绘准备、网格生成和绑定拆成了彼此独立、可随时撤销的步骤。

- **内置 AI 拆图与补图**。接入远端图像拆分、补画和图生视频能力，整张原画或单个 PSD 粗图层都能拆成带透明边缘的部件（单次最多 30 张，含底图）。
- **透明轮廓网格与权重绘制**。围绕透明部件的 Alpha 轮廓自动生成带边缘环带的三角网格，支持在面板调节边界间距、内部密度和顶点预算。

![Picmotion 轮廓网格生成与 UV 编辑器](picmotion-mesh.png)

<img src="picmotion-weights.png" title="" alt="Picmotion 实时权重绘制与骨骼层级" width="584" />

### 参考视频拟合、物理与多版本导出

- **光流轨迹与点云动作拟合**。支持从参考视频提取逐帧点轨迹，将二维运动聚合成骨骼或局部控制点的普通关键帧，并可导出聚类光流轨迹图来直观排查各部件的运动方向。拟合产物以普通关键帧落盘，后续可以继续手修曲线和精简关键帧。

![从参考视频跟踪轨迹到点云运动控制点拟合](picmotion-pointcloud.png)

## Asset Clinic

Asset Clinic 是一套面向 3D 美术资产的体检与优化平台，我主要负责 **Maya 合规减面插件**的研发，以及 Web 端**资产生产流水线**的改造。

<video controls playsinline preload="metadata" style="width:100%;border-radius:6px;" src="/media/tencent-internship/assetclinic-agent.mp4"></video>

### Maya 合规与减面插件

插件面向 Windows 平台的 **Maya 2022（Python 3）和 Maya 2024**，采用自带运行时环境的独立打包方案，美术机器解压即可使用。

- **规范体检与工程预检**。按统一规则检查角色和特效资产的面数预算、命名、贴图连接、导出结构和相机规范，支持修复预览和一键回滚。
- **可控减面与重要性热图减面**。整合了 **meshoptimizer**、Maya 原生和 **QEM** 三套减面引擎，支持标记保护区或局部处理区并做侧边对比预览。针对角色脸部、手部等关键区域，支持生成或导入重要性热图，在视口微调顶点权重后，通过独立 `mayapy` 进程异步执行加权减面。

![基于 UV 采样的 3D 表面重要性热图](assetclinic-importance.png)

![原始模型与按权重减面后的 LOD 拓扑对比](assetclinic-lod-comparison.png)

- **内嵌 Agent 与 Maya MCP**。在插件面板中嵌入Agent面板并暴露完整的 Maya MCP 工具，用于自动检索规范文档和排查资产问题。

### 资产生产流水线

在 Web 诊断平台上，我补齐了资产从周期跟踪、增量扫描、AI 辅助修复报告到缺陷单提单的整套流程。

![Asset Clinic 资产生产双轨流水线（已脱敏）](assetclinic-pipeline.png)

![Asset Clinic 单皮肤静态违规与白名单管理（已脱敏）](assetclinic-static-scan.png)

详情页重构成了类 CI 风格的双轨并行流水线，把单皮肤静态违规检查和特效巡检接通直连快路径，并打通可编辑的缺陷单草稿预览与提单接口。针对多页面切换的卡顿，补了前后端请求缓存与去重、空闲时段串行预加载和列表悬停预热，切换标签页时基本能直接命中缓存。
