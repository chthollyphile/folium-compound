// public/mods/builtin/particles3d/lib/coverLoader.mjs
// 逐字移植自 Folia 社区版 src/components/visualizer/backgrounds/particles/coverLoader.ts（仅去类型标注）。
//
// 封面贴图的「失败重试」包装：部分平台的封面地址是临时签名 URL，偶尔会 403 / 超时 /
// 返回空，一次失败就放弃的话用户看到的是「粒子背景没有封面」。

/**
 * 用退避策略加载一个资源，失败重试 `retries` 次（400ms → 800ms → 1.6s …）。
 *
 * @returns 取消函数：卸载时调用，之后既不会再发起重试，也不会回调 onDone / onFail。
 */
export const loadWithRetry = (loader, url, onDone, retries = 3, onFail) => {
    let cancelled = false;
    let timer = null;

    // 空地址不必试：平台那边有时给回空串（临时地址拿不到时就是这样）。
    if (!url) {
        console.warn('[Particles] cover url is empty, nothing to load');
        onFail?.('empty-url');
        return () => {};
    }

    const attempt = (remaining, attempted) => {
        if (cancelled) return;
        loader.load(
            url,
            (resource) => {
                // 取消之后就没人接手释放它了，这里自己收尾：调用方约定 dispose 可选。
                if (cancelled) {
                    resource?.dispose?.();
                    return;
                }
                if (attempted > 1) {
                    // 重试成功也记一笔：能看出「平台那边确实抖了一下」，而不是从来没出过问题。
                    console.info(`[Particles] cover loaded after ${attempted} attempts`);
                }
                onDone(resource);
            },
            undefined,
            (error) => {
                if (cancelled) return;
                if (remaining <= 0) {
                    console.warn(`[Particles] cover failed after ${attempted} attempts, giving up: ${url}`, error);
                    onFail?.('exhausted');
                    return;
                }
                const delay = 400 * 2 ** (retries - remaining);
                timer = setTimeout(() => attempt(remaining - 1, attempted + 1), delay);
            },
        );
    };

    attempt(retries, 1);

    return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
    };
};

/**
 * 把封面贴图装上，并把 uniform 一次写好。
 *
 * `flipY` 保持 three 的默认 true：片元里用 `(vGrid.x, 1.0 - vGrid.y)` 采样，两者一正一反
 * 正好抵消，画面上封面的上下方向才是对的。改这里要同步改着色器。
 */
export const loadCoverTexture = (options) => {
    const { url, loader, uniforms, applyDepth, onImage, isDisposed, onTexture } = options;
    return loadWithRetry(loader, url, (loaded) => {
        if (isDisposed()) {
            loaded.dispose();
            return;
        }
        loaded.colorSpace = 'srgb';
        loaded.minFilter = 'linear';
        loaded.magFilter = 'linear';
        loaded.generateMipmaps = false;
        onTexture(loaded);
        uniforms.uCover.value = loaded;
        uniforms.uHasCover.value = 1;
        /*
         * 记下封面的真实宽高比：着色器要靠它把屏幕 UV 换成封面 UV，
         * 否则正方形封面会被拉成 16:9（设备上看到的就是「封面显示不全」）。
         */
        const image = loaded.image;
        const cw = image?.width ?? 0;
        const ch = image?.height ?? 0;
        uniforms.uCoverAspect.value = cw > 0 && ch > 0 ? cw / ch : 1;
        const bitmap = loaded.image;
        onImage?.(bitmap);
        applyDepth?.(bitmap);
    }, 3, (reason) => {
        /*
         * 退避重试全部失败（#294）：只用日志把「真的是那边的地址取不到」记下来，
         * 顺带把 uHasCover 明确置 0 —— 空白封面比上一首的残影好。
         */
        if (isDisposed()) return;
        uniforms.uHasCover.value = 0;
        console.warn(`[Particles] no cover for this song (${reason}); the background renders without one`);
    });
};
