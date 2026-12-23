# `@zaiji/asset-extractor`

仅限本机开发态运行的《阴阳师》客户端资源（2D 图集与 3D 模型）增量解包 CLI 与本地 Web 认领工作台，严禁进入客户端运行态与安装包。

- `package.json`：锁定 `"private": true` 与 `"exports": {}`，物理隔离运行态导入。
- `tsconfig.json`：继承根 `tsconfig.base.json` 严格 TypeScript 编译配置。
