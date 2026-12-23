# 参与贡献（Contributing）

感谢你关注并参与 **崽记（Zaiji）**！在提交代码或文档前，请先阅读 [仓库核心守则](AGENTS.md) 与 [安全策略](SECURITY.md)。

## 核心开发红线

1. **游戏进程零干扰**：严禁修改、注入干预游戏玩法或模拟键鼠输入；所有受管进程操作必须满足 `PID + 创建时间 + 完整可执行路径` 三重核验。
2. **游戏图标零网搜**：原版图标与美术素材仅经项目自有只读读取器或离线提取器获取，不凭文件名猜测编号映射。
3. **诚实四态与验收边界**：严格区分真实零值 `0`、`未读取`、`未知` 与 `读取失败`，并在 PR 中如实说明静态检查、模拟替身与实机验证边界。
4. **底层优先治理**：通用组件、样式令牌、领域组件、3D 舞台与多开核心逻辑优先在 `packages/*` 或 `crates/*` 根治并验收，再同步 `apps/desktop`。
5. **中文注释与源码门禁**：维护源码单文件不超过 200 行（不含纯注释行），TypeScript 启用 `strict` 且禁 `any`，函数/组件与关键字段保持中文说明（TS/TSX 使用 JSDoc）。

## 开发环境准备

详见 [README.md](README.md#环境与依赖)。首次检出后请在仓库根目录运行：

```powershell
pnpm check:env
pnpm install --frozen-lockfile
```

## 提交前验证

提交 Pull Request 前，请确保本地已通过对应门禁：

```powershell
# 全仓串行门禁（仓库边界、多开核心库、读取器、客户端与五子包覆盖率、独立探针）
pnpm check

# 提交信息格式检查（Conventional Commits）
pnpm verify:commit
```

## 提交信息规范

请使用 Conventional Commits 格式，例如：

- `feat(multi-launch): 支持自定义窗口预设导出`
- `fix(desktop): 修复高 DPI 屏幕下桌崽点击穿透坐标偏移`
- `docs(repo): 补充贡献指南与发布说明`

## 安全漏洞披露

如涉及安全漏洞，请**勿**直接公开提交 Issue 或 PR，请参阅 [SECURITY.md](SECURITY.md) 通过私密通道联系维护者。
