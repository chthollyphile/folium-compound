// Mounts one DPR-aware Canvas 2D stage and wires it to Folia's clock, resize and redraw events.

const createCanvas = (container) => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = [
        'position:absolute', 'inset:0', 'width:100%', 'height:100%', 'display:block',
        'pointer-events:none', 'user-select:none', 'background:transparent',
    ].join(';');
    container.appendChild(canvas);
    return canvas;
};

/**
 * draw(g, env) receives CSS-pixel dimensions and is called once per host frame. Static previews get
 * one deterministic frame per resize/change instead of an animation loop.
 */
export const mountCanvas = (container, ctx, draw, options = {}) => {
    const canvas = createCanvas(container);
    const g = canvas.getContext('2d', { alpha: options.transparent === true, desynchronized: true });
    if (!g) {
        canvas.remove();
        throw new Error('superdeep: Canvas 2D is not available');
    }
    let width = 0;
    let height = 0;
    let dpr = 1;
    let disposed = false;
    let lastTimestamp = 0;
    let pending = false;

    const paint = (timestamp) => {
        if (disposed || width <= 0 || height <= 0) return;
        pending = false;
        const now = Number.isFinite(timestamp) ? timestamp : lastTimestamp;
        lastTimestamp = now;
        const time = ctx.staticMode ? ctx.lyricTime.get() : ctx.lyricTime.get();
        draw(g, {
            ctx,
            width,
            height,
            dpr,
            time,
            timestamp: ctx.staticMode ? 0 : now,
            staticMode: Boolean(ctx.staticMode),
            showText: ctx.getDisplay?.().showText !== false,
        });
    };

    const requestPaint = (timestamp) => {
        if (pending) return;
        pending = true;
        paint(timestamp);
    };

    const resize = (size) => {
        if (disposed) return;
        const w = Math.max(0, Number(size?.width) || 0);
        const h = Math.max(0, Number(size?.height) || 0);
        if (w <= 0 || h <= 0) return;
        const areaLimit = Math.sqrt(10_500_000 / (w * h));
        const nextDpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, areaLimit));
        if (w === width && h === height && Math.abs(nextDpr - dpr) < 0.01) return;
        width = w;
        height = h;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        paint(lastTimestamp || (typeof performance !== 'undefined' ? performance.now() : 0));
    };

    ctx.onResize(resize);
    ctx.onChange(() => {
        if (ctx.staticMode) paint(0);
        else requestPaint(lastTimestamp);
    });
    if (!ctx.staticMode) ctx.onFrame((timestamp) => requestPaint(timestamp));
    const initial = container.getBoundingClientRect?.();
    if (initial && initial.width > 0 && initial.height > 0) resize(initial);

    const dispose = () => {
        disposed = true;
        canvas.remove();
    };
    // Let a sibling layer (the official WebGL stage) request a synchronous overlay repaint after
    // delivering fresh glyph geometry or completing its asynchronous first frame.
    dispose.paint = (timestamp) => paint(timestamp ?? lastTimestamp ?? 0);
    return dispose;
};
