/** @file 本地 Web 资产认领工作台浏览器挂载入口。 */
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SYSTEM_APPEARANCE_RECIPE, applyAppearanceToElement } from "@zaiji/ui";
import "@zaiji/ui/styles/index.css";
import { ExtractorStudioApp } from "./ExtractorStudioApp.tsx";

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
