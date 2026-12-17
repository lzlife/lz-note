import { useNoteStore } from "@/store/useNoteStore";
import { FileText, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useState, useEffect, useRef } from "react";
import { getUniquePath } from "@/lib/utils";
import { NOTE_EDITOR_START_RENAME_EVENT } from "@/lib/noteEditorEvents";

interface StartRenameEventDetail {
  path?: string;
}

export function EditorTopBar() {
  const { activeFile, toggleSidebar, isSidebarOpen, setActiveFile, refreshFileTree } = useNoteStore();
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);
  const pendingRenamePathRef = useRef<string | null>(null);

  const fileName = activeFile ? window.services.basename(activeFile) : "未打开文件";
  const isMarkdownFile = activeFile ? /\.md$/i.test(fileName) : false;
  const displayFileName = isMarkdownFile ? fileName.replace(/\.md$/i, "") : fileName;

  useEffect(() => {
    setEditName(displayFileName);
    setIsEditing(false);
  }, [displayFileName]);

  useEffect(() => {
    if (!isEditing) {
      return;
    }
    const timer = window.requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(timer);
  }, [isEditing]);

  useEffect(() => {
    const handleStartRename = (event: Event) => {
      const customEvent = event as CustomEvent<StartRenameEventDetail>;
      const detail = customEvent.detail;
      const targetPath = detail?.path;
      if (!targetPath) {
        return;
      }
      pendingRenamePathRef.current = targetPath;
      if (activeFile === targetPath && /\.md$/i.test(window.services.basename(targetPath))) {
        setIsEditing(true);
      }
    };
    window.addEventListener(NOTE_EDITOR_START_RENAME_EVENT, handleStartRename);
    return () => {
      window.removeEventListener(NOTE_EDITOR_START_RENAME_EVENT, handleStartRename);
    };
  }, [activeFile]);

  useEffect(() => {
    if (!activeFile || !pendingRenamePathRef.current) {
      return;
    }
    if (pendingRenamePathRef.current !== activeFile) {
      return;
    }
    pendingRenamePathRef.current = null;
    if (isMarkdownFile) {
      setIsEditing(true);
    }
  }, [activeFile, isMarkdownFile]);

  const handleRename = () => {
    if (!isMarkdownFile) {
      toast.error("不支持编辑该文件，请选择 Markdown 文件");
      setIsEditing(false);
      return;
    }
    setIsEditing(false);
    if (!activeFile || editName === displayFileName || !editName.trim()) {
      setEditName(displayFileName);
      return;
    }

    try {
      const dir = window.services.dirname(activeFile);
      const newPath = getUniquePath(dir, editName.endsWith(".md") ? editName : `${editName}.md`, false, activeFile);

      window.services.rename(activeFile, newPath);
      setActiveFile(newPath, useNoteStore.getState().fileContent);
      refreshFileTree();
      toast.success("重命名成功");
    } catch (err) {
      toast.error(`重命名失败: ${(err as Error).message}`);
      setEditName(displayFileName);
    }
  };

  return (
    <div className="flex items-center justify-between h-12 pr-4 border-b border-border bg-background shrink-0">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={toggleSidebar} className="h-12 w-12 rounded-none hover:bg-accent border-0 border-r border-border">
          {isSidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </Button>
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <FileText className="w-4 h-4 text-muted-foreground" />
          {isEditing && activeFile ? (
            <Input
              ref={renameInputRef}
              autoFocus
              className="h-6 text-sm py-0 px-1 w-48 bg-background border-border"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onBlur={handleRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleRename();
                if (e.key === "Escape") {
                  setEditName(displayFileName);
                  setIsEditing(false);
                }
              }}
            />
          ) : (
            <span className={activeFile && isMarkdownFile ? "cursor-pointer hover:bg-accent/50 px-1 rounded" : ""} onClick={() => activeFile && isMarkdownFile && setIsEditing(true)}>
              {displayFileName}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
