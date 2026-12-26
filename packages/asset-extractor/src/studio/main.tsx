/** @file 本地 Web 资产认领工作台浏览器挂载入口与同源 CSRF 令牌提交辅助。 */
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SYSTEM_APPEARANCE_RECIPE, applyAppearanceToElement } from "@zaiji/ui";
import "@zaiji/ui/styles/index.css";
import type { ClaimCommitPayload } from "../shared-schema/extractor-types.ts";
import { ExtractorStudioApp } from "./ExtractorStudioApp.tsx";

/** 页面注入同源鉴权令牌的 `<meta>` 标签名。 */
export const STUDIO_TOKEN_META_NAME = "zaiji-studio-token" as const;

/**
 * 从当前文档 `<meta name="zaiji-studio-token">` 读取本地 BFF 注入的同源鉴权令牌。
 * @param doc 目标 DOM 文档对象。
 * @returns 去空白后的令牌；未注入时返回空字符串。
 */
export function readDocumentStudioToken(doc: Document): string {
  const meta = doc.querySelector(`meta[name="${STUDIO_TOKEN_META_NAME}"]`);
  return meta?.getAttribute("content")?.trim() ?? "";
}

/**
 * 附带 `Content-Type: application/json` 与 `X-Zaiji-Studio-Token` 向本地受控 BFF 提交认领请求。
 * @param payload 经前端预校验的认领请求载荷。
 * @param options 请求端点、令牌或自定义 fetch 实现。
 * @returns 服务端 HTTP 响应对象。
 */
export async function submitStudioClaim(
  payload: ClaimCommitPayload,
  options: {
    readonly studioToken: string;
    readonly endpoint?: string;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<Response> {
  const fetchFn = options.fetchImpl ?? fetch;
  return fetchFn(options.endpoint ?? "/api/claim", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-zaiji-studio-token": options.studioToken,
    },
    body: JSON.stringify(payload),
  });
}

/**
 * 为指定文档注入默认现代科技风（glass）与科技钴蓝外观并挂载认领工作台根组件。
 * @param doc 目标 DOM 文档对象。
 * @returns 已创建的 React Root；若缺少 #root 容器则返回 null。
 */
export function mountExtractorStudio(doc: Document): Root | null {
  applyAppearanceToElement(doc.documentElement, {
    style: "glass",
    recipe: SYSTEM_APPEARANCE_RECIPE,
  });

  const mount = doc.getElementById("root");
  if (!mount) return null;
  const root = createRoot(mount);
  root.render(
    <StrictMode>
      <ExtractorStudioApp />
    </StrictMode>,
  );
  return root;
}

/**
 * 在浏览器运行态触发默认文档挂载；无文档对象或缺少 #root 容器时安全返回 null。
 * @param doc 可选目标 DOM 文档对象。
 * @returns 已创建的 React Root；不可挂载时返回 null。
 */
export function bootstrapExtractorStudio(
  doc: Document | null | undefined,
): Root | null {
  if (!doc) return null;
  return mountExtractorStudio(doc);
}

bootstrapExtractorStudio(typeof document !== "undefined" ? document : null);
