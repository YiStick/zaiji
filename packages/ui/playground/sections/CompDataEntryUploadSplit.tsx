/** @file 数据录入视图底部「目录选择 + 快照拖拽导入 + 原子拖拽槽」双栏示例。 */
import { useState } from "react";
import {
  Card,
  DirectoryPicker,
  DragHandle,
  DraggableBox,
  DropZone,
  FileDropzone,
  SplitPane,
} from "@zaiji/ui";

export interface CompDataEntryUploadSplitProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染本地路径选择、文件拖拽上传与载荷拖放原语。 */
export function CompDataEntryUploadSplit({
  onNotify,
}: CompDataEntryUploadSplitProps) {
  const [dirPath, setDirPath] = useState("D:/Onmyoji/Documents");
  const [dropped, setDropped] = useState("拖入下方标签至此槽位");

  return (
    <SplitPane
      preset="56-44"
      primary={
        <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>
            3. DirectoryPicker & FileDropzone（本地路径与快照导入）
          </strong>
          <DirectoryPicker
            value={dirPath}
            onPick={() => {
              setDirPath("E:/Games/Onmyoji");
              onNotify("已切换游戏客户端目录");
            }}
            onOpenFolder={() => onNotify("已在资源管理器打开目录")}
          />
          <FileDropzone
            accept=".json"
            hint="点击或拖拽 .json 快照文件导入"
            onFiles={(files) => onNotify(`已接收 ${files.length} 个文件`)}
          />
        </Card>
      }
      secondary={
        <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>4. DraggableBox / DragHandle / DropZone</strong>
          <DraggableBox dragId="招财猫·二号位+17.56速">
            <Card
              surface="recessed"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <DragHandle />
              <span>拖拽此御魂载荷块</span>
            </Card>
          </DraggableBox>
          <DropZone
            onDropId={(p) => {
              setDropped(`已接收：${p}`);
              onNotify(`放置成功：${p}`);
            }}
          >
            <div
              style={{
                padding: 12,
                textAlign: "center",
                fontSize: 12,
                color: "var(--z-text-2)",
              }}
            >
              {dropped}
            </div>
          </DropZone>
        </Card>
      }
    />
  );
}
