import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * Zilux2 的 lyricFont 会读写宿主 localStorage；糖果飞行的 candyPrint 只用到 lyricFontStack，
 * 这里在解析时把那一处 import 换成不碰 storage 的替身（candyFont.ts），其余源码不改。
 */
const candyFontPlugin = (): Plugin => ({
    name: 'candy-font',
    enforce: 'pre',
    resolveId(source, importer) {
        const from = importer?.replace(/\\/g, '/') ?? '';
        if (source === './lyricFont' && from.endsWith('/src/ui/candyPrint.ts')) {
            return fileURLToPath(new URL('./src/candyFont.ts', import.meta.url));
        }
        return null;
    },
});

// 只给糖果飞行引擎打包：单文件 ESM，three 全部内联，供 Folia 模组 vendor 使用。
export default defineConfig({
    publicDir: false,
    plugins: [candyFontPlugin()],
    build: {
        lib: {
            entry: 'src/candyEngineEntry.ts',
            formats: ['es'],
            fileName: () => 'candy-engine.mjs',
        },
        outDir: 'dist-candy',
        emptyOutDir: true,
        target: 'chrome120',
        minify: 'esbuild',
        sourcemap: false,
        assetsInlineLimit: 0,
        rollupOptions: {
            output: { inlineDynamicImports: true },
        },
    },
});
