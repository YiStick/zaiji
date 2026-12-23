/** @file 补齐 @zaiji/ui 文件目录选择器、分页器与搜索栏全分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  DirectoryPicker,
  FileDropzone,
  ListPagination,
  SearchBar,
} from "../src/index.ts";

describe("@zaiji/ui 文件选择与搜索分页边界覆盖", () => {
  it("覆盖 DirectoryPicker、FileDropzone 拖拽/点击/单多文件及 SearchBar/ListPagination 边界", () => {
    const onPick = vi.fn();
    const onOpen = vi.fn();
    const onFiles = vi.fn();
    const onPage = vi.fn();

    function PickersHarness() {
      const [kw, setKw] = useState("初始词");
      return (
        <div>
          <DirectoryPicker value="" onPick={onPick} disabled />
          <DirectoryPicker
            value="D:/Onmyoji/Snapshots/LongDirectoryName/Data"
            onPick={onPick}
            onOpenFolder={onOpen}
          />
          <FileDropzone onFiles={onFiles} hint="仅支持 JSON" />
          <FileDropzone onFiles={onFiles} multiple title="多文件槽" />
          <FileDropzone onFiles={onFiles} disabled title="禁用槽" />
          <SearchBar
            value={kw}
            onChange={setKw}
            shortcutKeys={["Ctrl", "K"]}
            className="sb-x"
          />
          <SearchBar
            value=""
            onChange={setKw}
            shortcutKeys={["Ctrl", "K"]}
            ariaLabel="空搜索栏"
          />
          <ListPagination
            page={2}
            pageSize={10}
            total={35}
            onPageChange={onPage}
          />
        </div>
      );
    }

    const { container } = render(<PickersHarness />);
    fireEvent.click(screen.getAllByRole("button", { name: "浏览…" })[1]!);
    expect(onPick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "在资源管理器中打开" }));
    expect(onOpen).toHaveBeenCalledTimes(1);

    const dropSingle = screen
      .getByText("拖拽文件到此处，或点击选择本地文件")
      .closest('[role="button"]')!;
    fireEvent.keyDown(dropSingle, { key: "Enter" });
    fireEvent.click(dropSingle);
    fireEvent.dragOver(dropSingle);
    fireEvent.dragLeave(dropSingle);
    const f1 = new File(["{}"], "a.json", { type: "application/json" });
    const f2 = new File(["{}"], "b.json", { type: "application/json" });
    fireEvent.drop(dropSingle, { dataTransfer: { files: [f1, f2] } });
    expect(onFiles).toHaveBeenLastCalledWith([f1]);

    const dropMulti = screen.getByText("多文件槽").closest('[role="button"]')!;
    fireEvent.drop(dropMulti, { dataTransfer: { files: [f1, f2] } });
    expect(onFiles).toHaveBeenLastCalledWith([f1, f2]);

    const hiddenInputs = container.querySelectorAll('input[type="file"]');
    fireEvent.change(hiddenInputs[0]!, { target: { files: [] } });
    fireEvent.change(hiddenInputs[0]!, { target: { files: [f1] } });

    const searchInput = screen.getByLabelText("关键词搜索");
    fireEvent.keyDown(searchInput, { key: "Escape" });
    expect((searchInput as HTMLInputElement).value).toBe("");

    const nav = screen.getByRole("navigation", { name: "分页导航" });
    const pageBtns = nav.querySelectorAll("button");
    fireEvent.click(pageBtns[0]!);
    fireEvent.click(pageBtns[1]!);
    expect(onPage).toHaveBeenCalledWith(1);
    expect(onPage).toHaveBeenCalledWith(3);
  });
});
