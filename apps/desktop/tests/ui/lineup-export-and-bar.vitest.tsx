/** @file 验证阵容一图流导出弹窗、沉浸模式命令条与阵容配置整页核心交互分支。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const exportMocks = vi.hoisted(() => ({
  renderGuideCardCanvas: vi.fn(async () => undefined),
  downloadCanvasPng: vi.fn(),
}));

vi.mock('../../src/features/lineup-configurations/utils/lineup-export-canvas', () => ({
  renderGuideCardCanvas: exportMocks.renderGuideCardCanvas,
}));

vi.mock('../../src/features/lineup-configurations/utils/lineup-qr', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/features/lineup-configurations/utils/lineup-qr')
    >();
  return { ...actual, downloadCanvasPng: exportMocks.downloadCanvasPng };
});

import { LineupExportCardDialog } from '../../src/features/lineup-configurations/components/LineupExportCardDialog';
import { LineupImmersiveCommandBar } from '../../src/features/lineup-configurations/components/LineupImmersiveCommandBar';
import { LineupLibrarySidebar } from '../../src/features/lineup-configurations/components/LineupLibrarySidebar';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { selectChoiceOption } from './ui-test-helpers';

afterEach(() => {
  exportMocks.renderGuideCardCanvas.mockClear();
  exportMocks.downloadCanvasPng.mockClear();
  localStorage.clear();
});

describe('LineupExportCardDialog、命令条、侧栏与整页视图切换', () => {
  it('LineupExportCardDialog 支持切换分区开关、水印文案/透明度与 PNG 下载', () => {
    const doc = createBuiltinLineupDocuments()[0];
    const onExported = vi.fn();
    const onClose = vi.fn();

    render(
      <LineupExportCardDialog
        doc={doc}
        variant={doc.variants[0]}
        speedOrder={[]}
        theme="dream"
        onExported={onExported}
        onClose={onClose}
      />,
    );

    const checkboxes = screen.getAllByRole('checkbox');
    checkboxes.forEach((box) => fireEvent.click(box));
    fireEvent.change(screen.getByRole('textbox', { name: '防盗水印文案' }), {
      target: { value: '自定义水印' },
    });
    fireEvent.change(screen.getByRole('slider', { name: '水印不透明度' }), {
      target: { value: '18' },
    });
    expect(exportMocks.renderGuideCardCanvas).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '下载高清攻略 PNG' }));
    expect(exportMocks.downloadCanvasPng).toHaveBeenCalledTimes(1);
    expect(onExported).toHaveBeenCalledWith('已导出 2x 高清攻略一图流 PNG');

    fireEvent.click(screen.getByRole('button', { name: '返回编辑' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('LineupImmersiveCommandBar 与 LineupLibrarySidebar 覆盖编辑/预览态及筛选交互', () => {
    const docs = createBuiltinLineupDocuments();
    const callbacks = {
      onSelectDoc: vi.fn(),
      onNewDoc: vi.fn(),
      onSelectVariant: vi.fn(),
      onAddVariant: vi.fn(),
      onOpenCodeModal: vi.fn(),
      onOpenImportModal: vi.fn(),
      onOpenExportModal: vi.fn(),
      onTogglePreview: vi.fn(),
      onChangeWatermark: vi.fn(),
      onChangeWmOpacity: vi.fn(),
    };

    const { rerender } = render(
      <LineupImmersiveCommandBar
        documents={docs}
        doc={docs[0]}
        variant={docs[0].variants[0]}
        previewMode={false}
        watermark="水印"
        wmOpacity={10}
        {...callbacks}
      />,
    );
    const targetDoc = docs[1] ?? docs[0];
    selectChoiceOption('切换本地阵容', targetDoc.title || '未命名阵容');
    expect(callbacks.onSelectDoc).toHaveBeenCalledWith(targetDoc.id);
    fireEvent.click(screen.getByRole('button', { name: '+ 新建' }));
    fireEvent.click(screen.getByRole('button', { name: '+ 档位' }));
    fireEvent.click(screen.getByRole('button', { name: '读取阵容码' }));
    fireEvent.click(screen.getByRole('button', { name: '生成阵容码' }));
    fireEvent.click(screen.getByRole('button', { name: '导入预设/推荐' }));
    fireEvent.click(screen.getByRole('button', { name: '一图流预览态' }));
    expect(callbacks.onOpenCodeModal).toHaveBeenCalledWith('read');
    expect(callbacks.onOpenCodeModal).toHaveBeenCalledWith('generate');
    expect(callbacks.onOpenImportModal).toHaveBeenCalledWith('presets');
    expect(callbacks.onTogglePreview).toHaveBeenCalledWith(true);

    rerender(
      <LineupImmersiveCommandBar
        documents={docs}
        doc={docs[0]}
        variant={docs[0].variants[0]}
        previewMode
        watermark="水印"
        wmOpacity={10}
        {...callbacks}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: '预览水印文案' }), {
      target: { value: '新水印' },
    });
    fireEvent.change(screen.getByRole('slider', { name: '预览水印透明度' }), {
      target: { value: '15' },
    });
    fireEvent.click(screen.getByRole('button', { name: '导出高清攻略 PNG' }));
    expect(callbacks.onChangeWatermark).toHaveBeenCalledWith('新水印');
    expect(callbacks.onChangeWmOpacity).toHaveBeenCalledWith(15);
    expect(callbacks.onOpenExportModal).toHaveBeenCalledTimes(1);

    /** LineupLibrarySidebar 分类切换、复制及快捷导入回调。 */
    const onDuplicate = vi.fn();
    const onDelete = vi.fn();
    render(
      <LineupLibrarySidebar
        documents={docs}
        activeDocId={docs[0].id}
        onSelectDoc={callbacks.onSelectDoc}
        onNewDoc={callbacks.onNewDoc}
        onDuplicateDoc={onDuplicate}
        onDeleteDoc={onDelete}
        onOpenCodeImport={() => callbacks.onOpenCodeModal('read')}
        onOpenPresetImport={() => callbacks.onOpenImportModal('presets')}
        onOpenRecommendationImport={() => callbacks.onOpenImportModal('recommendations')}
      />,
    );
    const sidebar = within(screen.getByRole('complementary', { name: '本地阵容库' }));
    fireEvent.click(sidebar.getByRole('button', { name: '复制' }));
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    fireEvent.click(sidebar.getByRole('button', { name: '逢魔' }));
    expect(sidebar.queryByText(docs[0].title)).toBeNull();
    fireEvent.click(sidebar.getByRole('button', { name: /从阵容推荐导入/ }));
    expect(callbacks.onOpenImportModal).toHaveBeenLastCalledWith('recommendations');
  });

  it('LineupConfigurationsPage 支持专业工作台与沉浸一图流两种模式切换及打开弹窗', () => {
    const onOpenSection = vi.fn();
    render(<LineupConfigurationsPage snapshot={null} onOpenSection={onOpenSection} />);
    expect(screen.getByRole('heading', { name: '阵容配置', level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /沉浸一图流/ }));
    expect(screen.getByLabelText('沉浸模式快捷命令栏')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '一图流预览态' }));
    expect(screen.getByLabelText('一图流预览水印控制条')).toBeTruthy();
  });
});
