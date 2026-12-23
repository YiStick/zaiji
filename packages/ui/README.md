# `@zaiji/ui`

零游戏概念的通用设计系统子包：承载 `--z-*` 设计令牌、4 基因 OKLCH 配色引擎、60 类基础/公共/布局组件（含 `SkeletonScreen` 与漫游 `Tour`）及 124 枚通用矢量图标。

- `package.json`：声明 `.`、`./base`、`./common`、`./layout` 与 `./styles/*` 源码直出出口，通过 `peerDependencies` 共享宿主 React 19。
- `tsconfig.json` / `playground/tsconfig.json`：继承根 `tsconfig.base.json` 严格 TypeScript 编译配置，分别校验包源码测试与 8 分区预览站。
- `vitest.config.ts`：强制执行 `Statements / Branches / Functions / Lines` 四项 `≥ 95%` V8 覆盖率门禁。
