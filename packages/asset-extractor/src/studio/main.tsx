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

if (typeof document !== "undefined") {
  mountExtractorStudio(document);
}
