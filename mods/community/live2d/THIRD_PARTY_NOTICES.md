# Third-party notices

lite2d看板娘's own source code is MIT-licensed (see `LICENSE`). The release also contains the following third-party components. Their licenses apply to those components, not to the mod's original code or to the bundled model artwork.

| Component | Version | Use | License |
| --- | --- | --- | --- |
| [pixi.js](https://github.com/pixijs/pixi.js) | 6.5.10 | WebGL rendering | MIT, full text in `licenses/pixi.js-LICENSE.txt` |
| [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display) | 0.4.0 | Cubism 4 runtime adapter for PixiJS | MIT, full text in `licenses/pixi-live2d-display-LICENSE.txt` |
| [Live2D Cubism Core](https://www.live2d.com/en/sdk/download/web/) | 5.1.0.0 (Core version `05.01.0000`) | Moc3 loading and model evaluation | Live2D Proprietary Software License — redistributable code, see notice below |

The first two components are bundled with their packages' MIT notices. Esbuild 0.25.12 is used only at build time and is not part of the release.

## Live2D Cubism Core

`runtime.mjs` bundles the browser build from the official Cubism Web SDK URL:

<https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js>

Original download SHA-256: `25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f`

The source file's header states:

> Live2D Cubism Core — (C) 2019 Live2D Inc. All rights reserved.
> This file is licensed pursuant to the license agreement below.
> This file corresponds to the "Redistributable Code" in the agreement.
> <https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html>

`vendor/live2dcubismcore.esm.mjs` is the same official file with one `export { Live2DCubismCore };` line appended for bundling. Cubism Core is used unmodified at runtime. Its license is separate from the MIT license of this project. Users and distributors of the bundled runtime are responsible under that agreement; review it before redistributing outside this mod.

## Bundled preset artwork and model

The built-in preset contains the files supplied by the user for the model named 麦麦: the Moc3 model, texture, physics, display metadata, ten expression files, and the supplied idle motion. They are included because the user requested this exact model as the default preset. They are not relicensed by this project's MIT license. The build adds only a `FileReferences.Motions.Idle` entry pointing at the already supplied `motions/idle.motion3.json`; the Moc3, texture, physics, metadata, expression, and motion bytes are unchanged.

Imported user models are stored locally on the user's computer and are not included in this package or uploaded anywhere.
