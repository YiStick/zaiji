/** @file 验证图片映射载入、切换竞态、卸载、原错误回调及 ResourceCard 发布态解析集成。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { GameAssetImageProvider } from '@zaiji/game-assets';
import { beforeEach, expect, it, vi } from 'vitest';
import { ResourceCard } from '../../src/features/account-read/components/ResourceCard';
import { AssetImage } from '../../src/shared/components/AssetImage';

/** adapter 控制映射时序，测试图片本身不访问网络。 */
const adapter = vi.hoisted(() => ({
  peek: vi.fn<(src?: string) => string | undefined>(),
  resolve: vi.fn<(src: string) => Promise<string>>(),
}));
vi.mock('../../src/shared/images/published-images', () => ({ publishedImages: adapter }));

/** 创建受控结果。@returns Promise 及完成函数，用于模拟类别分片迟到。 */
function pendingImage() {
  /** complete 由 Promise 初始化，promise 仅在测试显式调用时完成。 */
  let complete!: (value: string) => void;
  const promise = new Promise<string>((resolve) => {
    complete = resolve;
  });
  return { promise, complete };
}

beforeEach(() => {
  adapter.peek.mockReset().mockImplementation((src) => src);
  adapter.resolve.mockReset();
});

it('开发模式和外部图片保持原生属性与原来的错误回调', () => {
  /** failed 核对失败事件仍交由调用方处理。 */
  const failed = vi.fn();
  render(
    <AssetImage
      src="/assets/skills/1.png?v=9"
      alt="技能图片"
      className="skill-test"
      width={40}
      height={40}
      loading="lazy"
      onError={failed}
    />,
  );
  /** image 是实际 img 而不是额外布局容器。 */
  const image = screen.getByAltText('技能图片');
  expect(image.getAttribute('src')).toBe('/assets/skills/1.png?v=9');
  expect(image.getAttribute('class')).toBe('skill-test');
  expect(image.getAttribute('loading')).toBe('lazy');
  expect(image.getAttribute('width')).toBe('40');
  fireEvent.error(image);
  expect(failed).toHaveBeenCalledTimes(1);
  expect(adapter.resolve).not.toHaveBeenCalled();
});

it('未载入映射时不请求旧地址，切换后迟到结果不能覆盖当前图片', async () => {
  /** first、second 分别模拟两张不同图片的异步解析。 */
  const first = pendingImage();
  const second = pendingImage();
  adapter.peek.mockReturnValue(undefined);
  adapter.resolve.mockImplementation((src) =>
    src.endsWith('1.png') ? first.promise : second.promise,
  );
  const view = render(<AssetImage src="/assets/skills/1.png" alt="技能图片" />);
  expect(screen.getByAltText('技能图片').getAttribute('src')).toBeNull();
  view.rerender(<AssetImage src="/assets/skills/2.png" alt="技能图片" />);
  await act(async () => second.complete('/assets/images/second.webp'));
  expect(screen.getByAltText('技能图片').getAttribute('src')).toBe('/assets/images/second.webp');
  await act(async () => first.complete('/assets/images/first.webp'));
  expect(screen.getByAltText('技能图片').getAttribute('src')).toBe('/assets/images/second.webp');
});

it('卸载后解析结果不更新组件，解析失败回退地址仍可触发原缺图处理', async () => {
  /** pending 是卸载后才完成的解析，不允许产生可见旧图片。 */
  const pending = pendingImage();
  adapter.peek.mockReturnValue(undefined);
  adapter.resolve.mockReturnValue(pending.promise);
  const view = render(<AssetImage src="/assets/skills/1.png" alt="临时图片" />);
  view.unmount();
  await act(async () => pending.complete('/assets/images/old.webp'));
  expect(screen.queryByAltText('临时图片')).toBeNull();
  adapter.resolve.mockResolvedValue('/assets/skills/missing.png');
  const failed = vi.fn();
  await act(async () => {
    render(<AssetImage src="/assets/skills/missing.png" alt="缺失图片" onError={failed} />);
  });
  expect(screen.getByAltText('缺失图片').getAttribute('src')).toBe('/assets/skills/missing.png');
  fireEvent.error(screen.getByAltText('缺失图片'));
  expect(failed).toHaveBeenCalledTimes(1);
});

it('资产盘点 ResourceCard 经 GameAssetImageProvider + AssetImage 异步解析发布态资源图标', async () => {
  const pending = pendingImage();
  adapter.peek.mockReturnValue(undefined);
  adapter.resolve.mockReturnValue(pending.promise);

  render(
    <GameAssetImageProvider ImageComponent={AssetImage}>
      <ResourceCard name="金币" item={{ id: 900001, name: '金币', amount: 32976708 }} />
    </GameAssetImageProvider>,
  );

  const img = screen.getByAltText('金币');
  expect(img.getAttribute('src')).toBeNull();
  expect(adapter.resolve).toHaveBeenCalledWith('/assets/resources/coin.png');

  await act(async () => pending.complete('/assets/images/0123456789abcdef01234567.webp'));
  expect(img.getAttribute('src')).toBe('/assets/images/0123456789abcdef01234567.webp');

  fireEvent.error(img);
  expect(screen.queryByAltText('金币')).toBeNull();
  expect(screen.getByRole('img', { name: '金币' }).textContent).toBe('金币');
});
