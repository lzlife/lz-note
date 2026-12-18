import { useEffect, useMemo, useState } from 'react';
import { FileText, Folder } from 'lucide-react';
import { toast } from 'sonner';
import { DayDatePicker, MonthDatePicker, WeekDatePicker } from '@/components/common/DatePickers';
import { MemoEditor } from '@/components/memo/MemoEditor';
import { MemoTreeItem } from '@/components/memo/MemoTreeItem';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { deleteMemo, listMemoDates } from '@/lib/memoRepository';
import { exportNoteFileByType, getExportMeta, type NoteFileExportType } from '@/lib/noteExportService';
import {
  enumerateDates,
  formatDateLabel,
  formatLocalDate,
  getMonthRange,
  getWeekRange
} from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { getMemosDir } from '@/lib/workspacePaths';

type MemoRange = 'day' | 'week' | 'month';

const RANGE_OPTIONS: Array<{ key: MemoRange; label: string }> = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' }
];

const RESET_LABELS: Record<MemoRange, string> = {
  day: '今天',
  week: '本周',
  month: '本月'
};

const SEGMENT_ITEM_CLASS =
  'px-3 text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90';
const RESET_BUTTON_CLASS =
  'inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** 便签页：日/周/月切换；周/月左侧文件树选便签文件，右侧无工具栏编辑器（自动保存） */
export function MemoPage() {
  const workspace = useNoteStore((state) => state.workspace);
  const [range, setRange] = useState<MemoRange>('day');
  const [anchor, setAnchor] = useState(() => formatLocalDate(new Date()));
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  // 删除正在编辑的便签：先标记跳过卸载写回，等编辑器收到标记后再删文件/切换文件
  const [pendingDeleteDate, setPendingDeleteDate] = useState<string | null>(null);

  const today = formatLocalDate(new Date());

  // 当前范围覆盖的日期
  const scopeDates = useMemo(() => {
    if (range === 'day') {
      return [anchor];
    }
    if (range === 'week') {
      const { start, end } = getWeekRange(anchor);
      return enumerateDates(start, end);
    }
    const { start, end } = getMonthRange(anchor);
    return enumerateDates(start, end);
  }, [range, anchor]);

  const scopeKey = `${scopeDates[0] || ''}:${scopeDates[scopeDates.length - 1] || ''}`;

  // 磁盘上的便签文件列表（切换范围 / 日期 / 工作区时刷新）
  useEffect(() => {
    if (!workspace) {
      setFiles([]);
      return;
    }
    setFiles(listMemoDates(workspace));
  }, [workspace, range, scopeKey]);

  const visibleFiles = useMemo(() => {
    const set = new Set(scopeDates);
    return files.filter((date) => set.has(date));
  }, [files, scopeDates]);

  // 周/月：选中的文件不在当前范围时回退（优先今天，其次范围内最新一篇）
  const activeFile = useMemo(() => {
    if (range === 'day') {
      return anchor;
    }
    if (selectedFile && visibleFiles.includes(selectedFile)) {
      return selectedFile;
    }
    if (visibleFiles.includes(today)) {
      return today;
    }
    return visibleFiles.length > 0 ? visibleFiles[visibleFiles.length - 1] : null;
  }, [range, anchor, selectedFile, visibleFiles, today]);

  const handleSelectRange = (next: MemoRange) => {
    setRange(next);
    setSelectedFile(null);
  };

  const removeMemoFile = (date: string) => {
    if (!workspace) {
      return;
    }
    const deleted = deleteMemo(workspace, date);
    if (!deleted) {
      toast.error('删除便签失败');
      return;
    }
    setFiles(listMemoDates(workspace));
    setSelectedFile((prev) => (prev === date ? null : prev));
    toast.success('便签已删除');
  };

  const handleDeleteMemo = (date: string) => {
    if (!workspace) {
      return;
    }
    if (date === activeFile) {
      setPendingDeleteDate(date);
      return;
    }
    removeMemoFile(date);
  };

  const handleExportMemo = async (date: string, type: NoteFileExportType) => {
    if (!workspace) {
      return;
    }
    const exportMeta = getExportMeta(type);
    try {
      const filePath = window.services.joinPath(getMemosDir(workspace), `${date}.md`);
      const outputPath = await exportNoteFileByType(filePath, `${date}.md`, type);
      if (outputPath) {
        toast.success(`${exportMeta.successPrefix}${outputPath}`);
      }
    } catch (err) {
      toast.error(`${exportMeta.errorPrefix}: ${(err as Error).message}`);
    }
  };

  // 等到编辑器已收到 skipPersistOnUnmount 标记后，再真正删文件并切走（避免卸载写回重建文件）
  useEffect(() => {
    if (!pendingDeleteDate || !workspace) {
      return;
    }
    const date = pendingDeleteDate;
    setPendingDeleteDate(null);
    removeMemoFile(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDeleteDate, workspace]);

  if (!workspace) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <div className="mx-auto flex h-full w-full max-w-[1100px] flex-col gap-4 px-6 py-6">
          <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            工作区尚未就绪，请稍候……
          </div>
        </div>
      </div>
    );
  }

  const picker =
    range === 'day' ? (
      <DayDatePicker value={anchor} onChange={setAnchor} />
    ) : range === 'week' ? (
      <WeekDatePicker value={anchor} onChange={setAnchor} />
    ) : (
      <MonthDatePicker value={anchor} onChange={setAnchor} />
    );

  const editorHeader =
    range !== 'day' && activeFile ? (
      <div className="mb-2 flex shrink-0 items-center gap-2 text-sm font-medium text-foreground">
        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="tabular-nums">{activeFile}.md</span>
        <span className="truncate text-sm font-normal text-muted-foreground">
          · {formatDateLabel(activeFile)}
        </span>
      </div>
    ) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mx-auto flex h-full w-full max-w-[1100px] flex-col gap-4 px-6 py-6">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            multiple={false}
            value={[range]}
            onValueChange={(values) => {
              const next = values[0];
              if (next === 'day' || next === 'week' || next === 'month') {
                handleSelectRange(next);
              }
            }}
            className="w-fit gap-1 rounded-lg border border-border bg-card p-1"
          >
            {RANGE_OPTIONS.map((option) => (
              <ToggleGroupItem key={option.key} value={option.key} className={SEGMENT_ITEM_CLASS}>
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {picker}
          <button
            type="button"
            onClick={() => {
              setAnchor(today);
              setSelectedFile(null);
            }}
            className={RESET_BUTTON_CLASS}
          >
            {RESET_LABELS[range]}
          </button>
        </div>

        <div className="flex min-h-0 flex-1 gap-4">
          {range !== 'day' && (
            <aside className="flex w-60 shrink-0 flex-col rounded-xl border border-border bg-card p-2">
              <div className="flex shrink-0 items-center gap-2 px-2 py-2 text-sm font-medium text-muted-foreground">
                <Folder className="h-4 w-4 shrink-0" />
                <span>便签</span>
                <span className="ml-auto tabular-nums">{visibleFiles.length}</span>
              </div>
              <ScrollArea className="min-h-0 flex-1">
                <div className="ml-3 flex flex-col gap-0.5 border-l border-border pl-2">
                  {visibleFiles.length === 0 ? (
                    <p className="px-1 py-2 text-sm text-muted-foreground">这段时间还没有便签</p>
                  ) : (
                    visibleFiles.map((date) => (
                      <MemoTreeItem
                        key={date}
                        date={date}
                        isActive={activeFile === date}
                        onSelect={setSelectedFile}
                        onExport={handleExportMemo}
                        onDelete={handleDeleteMemo}
                      />
                    ))
                  )}
                </div>
              </ScrollArea>
            </aside>
          )}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {activeFile ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card p-4">
                {editorHeader}
                <div className="min-h-0 flex-1">
                  <MemoEditor
                    key={`${range}:${activeFile}`}
                    date={activeFile}
                    variant="page"
                    skipPersistOnUnmount={pendingDeleteDate === activeFile}
                    onSaved={() => {
                      if (workspace) {
                        setFiles(listMemoDates(workspace));
                      }
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
                这段时间还没有便签，切到「日」视图写一条吧
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
