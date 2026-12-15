# 莱茵生命档案库

移植自 [LBEILC/RhineLabUI](https://github.com/LBEILC/RhineLabUI/tree/6fd4e93)，代码许可见 [MIT](../../public/licenses/RhineLabUI-MIT.txt)，模型、字体、音乐和演示资料的来源见 [资源说明](../../public/rhine/NOTICE.txt)。

- 首页通过同源 iframe 挂载 `/archive?scene=archive`，保留博客短开场和正常滚动。首屏渲染失败时由 `archive-host.ts` 加载 Canvas 版本。用户向下阅读时，三维场景和声音暂停。
- `/archive` 从 `catalog.ts` 获取博客文章与作品，沿用站内检索、文章页和命令行的编号。收藏使用分区与链接作为键，文章重新排序后仍能找回。
- `/archive/rhine` 使用参考工程的五列演示数据，收藏单独存储。两个独立入口都能播放完整开场，附加 `?scene=archive` 可直达阵列。设置面板可切换资料库。
- 方向键左右换列、上下选档。按 Enter 读取，按 Esc 返回。首页按反引号可使用 `select X-001`、`open P-005` 等命令。独立页支持滚轮选档，首页普通滚轮用于浏览网页。

构建时由 Astro 输出两套档案数据，模型、字体和音轨位于 `public/rhine`。直接运行 `node --test src/rhine/archive-loop.test.mjs` 可检查不同列长度、跨列记忆和循环定位。场景与博客共用站点部署，不注册参考工程的离线 Service Worker。
