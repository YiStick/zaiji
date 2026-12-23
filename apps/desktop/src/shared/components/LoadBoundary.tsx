/** @file 为按需加载的页面或局部内容提供错误边界。 */
import type { ErrorInfo, ReactNode } from 'react';
import { Component } from 'react';
import { getClientCategoryLogger } from '../logging/client-logger';

/** 按需内容及其加载失败提示。 */
type Props = {
  /** 正常加载时展示的内容。 */
  children: ReactNode;
  /** 局部内容提供适合所在区域的恢复提示。 */
  fallback?: ReactNode;
};
/** 当前页面加载是否失败。 */
type State = {
  /** 页面渲染或加载发生错误。 */
  failed: boolean;
};

/** 捕获子页面加载或渲染错误，并提示用户重试。 */
export class LoadBoundary extends Component<Props, State> {
  /** 初始化错误状态。 */
  state: State = { failed: false };
  /**
   * 根据渲染错误切换到提示界面。
   * @returns 标记页面加载失败的状态。
   */
  static getDerivedStateFromError(): State {
    return { failed: true };
  }
  /**
   * 记录错误以便本地诊断。
   * @param error 页面错误。
   * @param info 组件调用信息。
   * @returns 无返回值。
   */
  componentDidCatch(error: Error, info: ErrorInfo): void {
    getClientCategoryLogger('ui').captureError(error, 'React 页面错误边界捕获渲染异常', {
      componentStack: info.componentStack ?? '',
    });
  }
  /**
   * 根据错误状态展示页面或恢复提示。
   * @returns 页面内容或重试提示。
   */
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      this.props.fallback ?? (
        <div className="content" role="alert">
          页面加载失败，请重新启动客户端或刷新后重试。
        </div>
      )
    );
  }
}
