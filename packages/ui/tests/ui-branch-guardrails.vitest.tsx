/** @file 补齐 @zaiji/ui 禁用态守卫与二维码/拖拽变体分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Avatar,
  ChoiceMenu,
  ColorSwatch,
  DraggableBox,
  DropZone,
  Field,
  FileDropzone,
  IconButton,
  Input,
  Kbd,
  NumberInput,
  PlatformIcon,
  QrCodeCard,
  SortableList,
  Switch,
} from "../src/index.ts";

describe("@zaiji/ui 禁用守卫与变体分支核验", () => {
  it("覆盖 IconButton 变体、禁用态控件守卫、DraggableBox/DropZone 与 QrCodeCard/SortableList 分支", () => {
    const onDragStartId = vi.fn();
    const onDragEndId = vi.fn();
    const onDrop = vi.fn();
    const onReorder = vi.fn();
    const onSw = vi.fn();
    const onNum = vi.fn();

    render(
      <div>
        <Avatar name="   " />
        <ColorSwatch color="#112233" />
        <ColorSwatch color="#445566" onClick={() => undefined} />
        <Field label="纯标签字段">
          <span>内</span>
        </Field>
        <PlatformIcon platform="bilibili" />
        <Kbd keys="Esc" className="kbd-c" />
        <Input readOnly controlSize="lg" aria-label="大号只读输入" />
        <IconButton label="加载标" loading shape="default" />
        <IconButton label="大尺寸标" icon="search" size="lg" title="自定提示" />
        <IconButton label="自定节点标" customIcon={<span>★</span>} />
        <IconButton label="空图标标" />
        <Switch checked={false} disabled label="禁用带字开关" onChange={onSw} />
        <NumberInput
          value={12.34}
          onChange={onNum}
          precision={2}
          disabled
          ariaLabel="禁用精度2"
        />
        <NumberInput value={5} onChange={onNum} ariaLabel="无上下限整数" />
        <ChoiceMenu
          disabled
          ariaLabel="禁用下拉"
          options={[{ value: "1", label: "禁用项", disabled: true }]}
        />
        <ChoiceMenu
          ariaLabel="含禁用项下拉"
          options={[{ value: "1", label: "不可选项", disabled: true }]}
        />
        <DraggableBox
          dragId="d1"
          enabled
          className="db-c"
          onDragStartId={onDragStartId}
          onDragEndId={onDragEndId}
        >
          启用拖拽源
        </DraggableBox>
        <DraggableBox dragId="d2" enabled={false}>
          禁用拖拽源
        </DraggableBox>
        <DropZone ariaLabel="空载荷槽" className="dz-c" onDropId={onDrop}>
          槽
        </DropZone>
        <FileDropzone onFiles={() => undefined} title="空格触发槽" />
        <FileDropzone onFiles={() => undefined} disabled title="全禁文件槽" />
        <QrCodeCard
          payloadText="zaiji://custom"
          customQrNode={<span data-testid="c-qr">QR</span>}
        />
        <QrCodeCard payloadText="zaiji://empty" />
        <SortableList
          items={["A", "B"]}
          getKey={(x) => x}
          onReorder={onReorder}
          renderItem={(x) => <span>{x}</span>}
        />
      </div>,
    );

    expect(screen.getByText("?")).toBeTruthy();
    fireEvent.click(screen.getByText("禁用带字开关"));
    expect(onSw).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByLabelText("禁用精度2"), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByLabelText("无上下限整数"), { key: "Tab" });
    fireEvent.keyDown(screen.getByLabelText("无上下限整数"), {
      key: "ArrowUp",
    });

    const disMenu = screen.getByRole("button", { name: "禁用下拉" });
    fireEvent.keyDown(disMenu.parentElement!, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("button", { name: "含禁用项下拉" }));
    fireEvent.click(screen.getByRole("option", { name: "不可选项" }));

    const spaceDrop = screen
      .getByText("空格触发槽")
      .closest('[role="button"]')!;
    fireEvent.keyDown(spaceDrop, { key: " " });
    fireEvent.keyDown(spaceDrop, { key: "Tab" });
    const disFileDrop = screen
      .getByText("全禁文件槽")
      .closest('[role="button"]')!;
    fireEvent.click(disFileDrop);
    fireEvent.keyDown(disFileDrop, { key: "Enter" });
    fireEvent.dragOver(disFileDrop);

    const dataTransfer = {
      setData: vi.fn(),
      getData: () => "",
      effectAllowed: "move",
    };
    fireEvent.dragStart(screen.getByText("启用拖拽源"), { dataTransfer });
    fireEvent.dragEnd(screen.getByText("启用拖拽源"));
    fireEvent.dragStart(screen.getByText("禁用拖拽源"), { dataTransfer });
    expect(onDragStartId).toHaveBeenCalledWith("d1");
    expect(onDragEndId).toHaveBeenCalledWith("d1");
    fireEvent.drop(screen.getByLabelText("空载荷槽"), { dataTransfer });
    expect(onDrop).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "下移一项" })[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: "上移一项" })[1]!);
    expect(onReorder).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("c-qr")).toBeTruthy();
  });
});
