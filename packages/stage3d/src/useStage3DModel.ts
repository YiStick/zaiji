/** @file 3D 模型切模竞态中止与旧模型深度显存释放状态机 Hook。 */
import { useEffect, useState } from "react";
import {
  disposeThreeSubtree,
  isDisposedThreeRoot,
} from "./shared/dispose-three.ts";
import type {
  Stage3DLoadedPayload,
  Stage3DModelLoader,
  Stage3DModelSpec,
} from "./types.ts";

/** 舞台模型加载生命周期状态。 */
export type Stage3DLoadStatus = "idle" | "loading" | "ready" | "error";

/** useStage3DModel 返回结构。 */
export interface Stage3DModelState {
  readonly status: Stage3DLoadStatus;
  readonly payload: Stage3DLoadedPayload | null;
  readonly errorMessage: string | null;
}

/**
 * 管理模型异步加载、快速连续切模竞态中止及卸载时自动 dispose()。
 * @param spec 目标角色模型描述。
 * @param loader 可选自定义模型加载器（省略时保持干运行状态供无 WebGL 环境预览）。
 * @returns 当前加载状态、Three.js 载荷与错误说明。
 */
export function useStage3DModel(
  spec: Stage3DModelSpec | null,
  loader?: Stage3DModelLoader,
): Stage3DModelState {
  const [state, setState] = useState<Stage3DModelState>({
    status: spec && loader ? "loading" : "idle",
    payload: null,
    errorMessage: null,
  });

  useEffect(() => {
    if (!spec || !loader) {
      setState({ status: "idle", payload: null, errorMessage: null });
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    setState((prev) => ({
      status: "loading",
      payload: prev.payload,
      errorMessage: null,
    }));

    loader(spec, controller.signal)
      .then((nextPayload) => {
        if (cancelled || controller.signal.aborted) {
          if (!isDisposedThreeRoot(nextPayload.root)) {
            disposeThreeSubtree(nextPayload.root);
          }
          return;
        }
        if (isDisposedThreeRoot(nextPayload.root)) {
          setState({
            status: "error",
            payload: null,
            errorMessage:
              "3D 模型载荷已被释放，禁止跨实例复用已销毁的 Object3D 根节点",
          });
          return;
        }
        setState({
          status: "ready",
          payload: nextPayload,
          errorMessage: null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        setState({
          status: "error",
          payload: null,
          errorMessage: err instanceof Error ? err.message : "3D 模型加载失败",
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [spec, loader]);

  /** 在新状态提交并卸载旧视口之后再释放旧模型子树，彻底杜绝切换期 Use-After-Dispose 与失败期显存泄漏。 */
  useEffect(() => {
    const committed = state.payload;
    if (!committed) return undefined;
    return () => {
      disposeThreeSubtree(committed.root);
    };
  }, [state.payload]);

  return state;
}
