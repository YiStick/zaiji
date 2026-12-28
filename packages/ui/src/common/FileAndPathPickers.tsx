/** @file 控制反转本地目录选择器 DirectoryPicker 与拖拽文件导入框 FileDropzone。 */
import { useRef, useState, type ReactNode } from "react";
import { Button } from "../base/Button.tsx";
import { truncateMiddle } from "../base/CopyText.tsx";
import { IconButton } from "../base/IconButton.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";

/** DirectoryPicker 组件属性（不直连 Tauri dialog，经 onPick 回调注入）。 */
export interface DirectoryPickerProps {
  /** 当前已绑定的本地目录路径。 */
  readonly value: string;
  /** 触发原生目录选择框回调。 */
  readonly onPick: () => void;
  /** 可选在资源管理器中打开该目录回调。 */
  readonly onOpenFolder?: () => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
}

/** 渲染带保头保尾中间省略与资源管理器直达按钮的目录选择器。 */
export function DirectoryPicker({
  value,
  onPick,
  onOpenFolder,
  placeholder = "尚未选择本地目录",
  disabled = false,
}: DirectoryPickerProps) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        title={value || undefined}
        className="z-input-shell"
        data-disabled={disabled || undefined}
        style={{ flex: 1, backgroundColor: "var(--z-bg-recessed)" }}
      >
        <UiIcon name="folder" size="sm" />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontFamily: value ? "var(--z-font-mono)" : "var(--z-font-sans)",
            fontSize: "var(--z-type-meta)",
            color: value ? "var(--z-text-1)" : "var(--z-text-3)",
          }}
        >
          {value ? truncateMiddle(value, 44) : placeholder}
        </span>
      </div>
      <Button variant="secondary" disabled={disabled} onClick={onPick}>
        浏览…
      </Button>
      {value && onOpenFolder && (
        <IconButton
          label="在资源管理器中打开"
          icon="external-link"
          onClick={onOpenFolder}
        />
      )}
    </div>
  );
}

/** FileDropzone 拖拽或点击导入文件区域属性。 */
export interface FileDropzoneProps {
  /** 允许的扩展名过滤串（如 '.json'）。 */
  readonly accept?: string;
  /** 是否允许多文件拖入，默认 false。 */
  readonly multiple?: boolean;
  /** 接收到合法文件列表回调。 */
  readonly onFiles: (files: readonly File[]) => void;
  readonly title?: ReactNode;
  readonly hint?: ReactNode;
  readonly disabled?: boolean;
}

/** 校验单个拖拽或选择的文件是否匹配 HTML accept 过滤规则（支持 `.ext`、`type/*` 与精确 MIME）。 */
export function matchesFileAccept(file: File, accept: string): boolean {
  const trimmed = accept.trim();
  if (!trimmed || trimmed === "*" || trimmed === "*/*") return true;
  const rules = trimmed
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (rules.length === 0) return true;
  const lowerName = file.name.toLowerCase();
  const lowerType = file.type.toLowerCase();
  return rules.some((rule) => {
    if (rule === "*" || rule === "*/*") return true;
    if (rule.startsWith(".")) return lowerName.endsWith(rule);
    if (rule.endsWith("/*")) {
      return lowerType.startsWith(rule.slice(0, -1));
    }
    return lowerType === rule;
  });
}

/** 渲染支持拖拽悬停高亮、accept 过滤对齐与键盘点击触发的文件导入槽。 */
export function FileDropzone({
  accept = ".json",
  multiple = false,
  onFiles,
  title = "拖拽文件到此处，或点击选择本地文件",
  hint,
  disabled = false,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const emitFiles = (list: FileList | null): void => {
    if (!list || list.length === 0 || disabled) return;
    const matched = Array.from(list).filter((file) =>
      matchesFileAccept(file, accept),
    );
    if (matched.length === 0) return;
    onFiles(multiple ? matched : matched.slice(0, 1));
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      onClick={() => {
        if (!disabled) inputRef.current?.click();
      }}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        emitFiles(e.dataTransfer.files);
      }}
      className="z-focusable"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        padding: "22px 16px",
        borderRadius: "var(--z-radius-card)",
        border: `1.5px dashed ${dragOver ? "var(--z-brand-primary)" : "var(--z-border-default)"}`,
        background: dragOver
          ? "var(--z-brand-soft-bg)"
          : "var(--z-bg-recessed)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.48 : 1,
        textAlign: "center",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          emitFiles(e.target.files);
          e.target.value = "";
        }}
        style={{ display: "none" }}
      />
      <UiIcon name="import" size="lg" />
      <div style={{ fontSize: "var(--z-type-control)", fontWeight: 600 }}>
        {title}
      </div>
      {hint && (
        <div
          style={{ fontSize: "var(--z-type-meta)", color: "var(--z-text-3)" }}
        >
          {hint}
        </div>
      )}
    </div>
  );
}
