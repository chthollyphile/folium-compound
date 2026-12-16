# vendor/candy-engine.mjs

`candy-engine.mjs` 不是本模组写的渲染代码，而是 **Zilux2 自己的糖果飞行渲染管线**（`candyWorld` 及 `web/src/ui/candy*.ts`）
打成的单文件 ESM 包：

- 上游：https://github.com/KaFuuChino2006/Zilux2 ，本包按 commit `bd7de60`（v1.3.16，2026-12-15）构建。
- 入口：`build/candyEngineEntry.ts`。它只创建 canvas 和 Three.js 渲染器，把挂载、尺寸、重绘与销毁包成一个对象；
  歌词、设置、封面和字体都由 Folia 模组传入。场景本身全部走 Zilux2 的 `candyWorld`：
  糖衣立体字、分层画面、失重漫游、糖果剧场、梦幻立体、纵深穿越、高空下坠、镜头路线和文字动效都在里面。
- 依赖：`three@0.180.0` 已经内联进这个文件，模组运行时不加载任何裸模块。产物里没有 `localStorage`、
  `fetch`、`XMLHttpRequest`、`WebSocket`、`eval` 或远程脚本地址。
- 体积：约 962 KB（gzip 约 226 KB）。

## 相对 Zilux2 的修改

1. **字体替换**（构建期）：`candyPrint.ts` 原本从 `./lyricFont` 取 `lyricFontStack`，而 Zilux2 的 `lyricFont.ts`
   会读写宿主 `localStorage` 并监听 `storage` 事件。`build/vite.candy.config.ts` 里的 `candy-font` 插件把这一处
   import 换成 `build/candyFont.ts`：字体栈由模组传入，没传时原样返回 Zilux2 的默认字族。`candyPrint.ts` 本身未改。
2. **透明背景模式**（本模组 1.1.0 新增，改在 `candyWorld.ts` / `candySolo.ts` / `candySky.ts`）：
   `CandyOptions` 多传一个 `transparentBackground`，打开后：
   - `candyWorld` 的渲染器始终带 alpha 通道；透明模式把 clear alpha 设为 0、隐藏满屏天空、跳过全部
     排版底图（`fields`）、剧场的幕布/徽章/垂饰/轨迹/镜像文字（`theatre`）、引导星、句边轮廓（`outline`）、
     细线装饰（`accents`）、通道糖果与速度线（`jewels` / `streaks`）以及纵深/下坠隧道，只创建主字形、
     糖衣外壳和译文胶囊；
   - `candySolo` 增加 `clean` 参数：不生成重影字、关键词横幅、星芒/射线/光环等装饰，但保留唱到重点词时的
     字形放大、糖浆高光（`glaze`）与长音果冻摇晃；
   - `candySky` 增加 `setVisible()`，透明模式下把天空网格隐藏。
   - 透明标记会进入 `candyWorld` 的重建条件，运行中切换时重建当前镜头；正常模式仍走 Zilux2 原来的整屏天空。
3. 糖果飞行的 `candy.ts` 没有打进包：它依赖 Zilux2 的播放器、音频脉冲与效果切换外壳，模组用 Folia 的歌词时钟、
   `ctx.audio.getPower()`、封面地址和设置表驱动同一个 `candyWorld`。
4. 其余 `candy*.ts` 未改。`build/zilux2/web/src/ui/` 里放了上面三个修改过的上游源文件，供 AGPL 对应源码使用。

## 重新构建

```sh
git clone https://github.com/KaFuuChino2006/Zilux2
cd Zilux2
git checkout bd7de60
# 1) 覆写三个修改过的上游文件：
#    build/zilux2/web/src/ui/candyWorld.ts -> web/src/ui/candyWorld.ts
#    build/zilux2/web/src/ui/candySolo.ts  -> web/src/ui/candySolo.ts
#    build/zilux2/web/src/ui/candySky.ts   -> web/src/ui/candySky.ts
# 2) 放入入口、字体替身和构建配置：
#    build/candyEngineEntry.ts   -> web/src/candyEngineEntry.ts
#    build/candyFont.ts          -> web/src/candyFont.ts
#    build/vite.candy.config.ts  -> web/vite.candy.config.ts
cd web
pnpm install --frozen-lockfile
pnpm exec vite build --config vite.candy.config.ts
# 产物在 web/dist-candy/candy-engine.mjs，拷回本目录：
#   candy-engine.mjs
```

构建配置里 `publicDir: false`、`inlineDynamicImports: true`，产物只有这一个 `.mjs`。
构建完成后用 `node dev/folium/check.mjs candy-flight`（在 folia-major 仓库根执行）验证。

## 许可

- Zilux2：**AGPL-3.0**（Copyright (c) 2026 KaFuuChino2006），许可证全文见上一层 `LICENSE`。本模组也整体按 AGPL-3.0 发布。
- Three.js：MIT，Copyright © 2010-2025 three.js authors，全文见 `LICENSE-THREE.txt`。

`NOTICE.md` 里有完整声明。
