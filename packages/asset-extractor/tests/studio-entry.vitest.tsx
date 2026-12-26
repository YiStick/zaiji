/** @file 验证 @zaiji/asset-extractor 浏览器入口挂载、同源 meta 令牌读取与 CSRF 提交。 */
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STUDIO_TOKEN_META_NAME,
  bootstrapExtractorStudio,
  mountExtractorStudio,
  readDocumentStudioToken,
  submitStudioClaim,
} from "../src/studio/main.tsx";

describe("@zaiji/asset-extractor 浏览器入口与同源令牌请求", () => {
  const mountedRoots: Root[] = [];
  const capturedErrors: string[] = [];
  let errorSpy: { mockRestore: () => void } | null = null;

  beforeEach(() => {
    capturedErrors.length = 0;
    errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: readonly unknown[]) => {
        capturedErrors.push(args.map((item) => String(item)).join(" "));
      });
  });

  afterEach(async () => {
    try {
      while (mountedRoots.length > 0) {
        const root = mountedRoots.pop()!;
        act(() => {
          root.unmount();
        });
      }
      document.head.innerHTML = "";
      document.body.innerHTML = "";
      document.documentElement.removeAttribute("data-style");
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    } finally {
      errorSpy?.mockRestore();
      errorSpy = null;
    }
    expect(capturedErrors).toEqual([]);
  });

  it("支持无 #root / 有 #root 挂载、读取 meta 鉴权令牌及带 CSRF 请求头提交", async () => {
    expect(bootstrapExtractorStudio(null)).toBeNull();
    expect(readDocumentStudioToken(document)).toBe("");
    expect(mountExtractorStudio(document)).toBeNull();
    expect(document.documentElement.getAttribute("data-style")).toBe("glass");

    const meta = document.createElement("meta");
    meta.name = STUDIO_TOKEN_META_NAME;
    meta.content = "  studio-token-123  ";
    document.head.appendChild(meta);
    expect(readDocumentStudioToken(document)).toBe("studio-token-123");

    const mockFetch = vi.fn(async () => new Response("{}", { status: 200 }));
    const samplePayload = {
      kind: "2d" as const,
      tempId: "sp-1",
      verifiedGameId: "518",
      displayName: "测试",
      family: "shikigami",
      sourcePackage: "icon.npk",
      sha256: "a".repeat(64),
      extractedDate: "2026-12-26",
    };
    await submitStudioClaim(samplePayload, {
      studioToken: "studio-token-123",
      fetchImpl: mockFetch,
    });
    await submitStudioClaim(samplePayload, {
      studioToken: "studio-token-123",
      endpoint: "http://127.0.0.1:1440/api/claim",
      fetchImpl: mockFetch,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/claim",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zaiji-studio-token": "studio-token-123",
        },
      }),
    );

    const rootEl = document.createElement("div");
    rootEl.id = "root";
    document.body.appendChild(rootEl);

    let mountedRoot: ReturnType<typeof mountExtractorStudio> = null;
    act(() => {
      mountedRoot = mountExtractorStudio(document);
    });
    expect(mountedRoot).not.toBeNull();
    mountedRoots.push(mountedRoot!);
    expect(document.body.textContent).toContain("崽记离线资产认领工作台");
  });
});
