/** @file @zaiji/ui 全量 8 分区活体设计系统预览站启动入口。 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PlaygroundApp } from "./PlaygroundApp.tsx";
import "../src/styles/index.css";
import "../../game-assets/src/styles/domain-components.css";

const mountEl = document.getElementById("root");
if (mountEl) {
  createRoot(mountEl).render(
    <StrictMode>
      <PlaygroundApp />
    </StrictMode>,
  );
}
