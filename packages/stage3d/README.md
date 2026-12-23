# `@zaiji/stage3d`

统一 Three.js 3D 渲染内核（`@zaiji/stage3d/core`，零 React）与双分支（式神 `shikigami/` + 阴阳师与英杰 `onmyoji/`）舞台引擎子包，在客户端中严格通过动态导入按需懒加载。

- `package.json`：声明 `.`、`./core` 与 `./assets/*` 源码直出出口，通过 `peerDependencies` 共享宿主 `react`、`react-dom` 与 `three`。
- `tsconfig.json`：继承根 `tsconfig.base.json` 严格 TypeScript 编译配置。
