import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { ScheduleDialog } from '@/components/schedule/ScheduleDialog';
import { ScheduleOccurrenceRow } from '@/components/schedule/ScheduleOccurrenceRow';
import { ScrollArea } from '@/components/ui/scroll-area';
import { collectOccurrences, compareScheduleOccurrences, loadAllSchedules } from '@/lib/scheduleRepository';
import type { ScheduleOccurrence, ScheduleRecord } from '@/lib/scheduleRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useScheduleStore } from '@/store/useScheduleStore';
import { cn } from '@/lib/utils';

export interface ScheduleDayTimelineProps {
  /** 本地 YYYY-MM-DD */
  date: string;
  compact?: boolean;
  showAdd?: boolean;
  /** 填满父容器高度：列表自滚动，添加按钮固定在底部（日期浮层里用） */
  fill?: boolean;
}

const NOW_REFRESH_MS = 30000;

/**
 * 某一天的日程时间线：左侧起止时间 + 竖色条 + 标题 + 正文/状态。
 * 点击条目打开编辑弹窗；showAdd 时底部给「添加日程」。
 */
export function ScheduleDayTimeline({ date, compact, showAdd, fill }: ScheduleDayTimelineProps) {
  const workspace = useNoteStore((state) => state.workspace);
  const schedulesByDate = useScheduleStore((state) => state.schedulesByDate);

  useEffect(() => {
    if (!workspace) {
      return;
    }
    useScheduleStore.getState().loadAllDates();
  }, [workspace]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), NOW_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const occurrences = useMemo<ScheduleOccurrence[]>(() => {
    if (!workspace) {
      return [];
    }
    const records = loadAllSchedules(workspace);
    return collectOccurrences(records, date, date);
  }, [workspace, date, schedulesByDate]);

  // 未完成在上、已完成在下；同组内新添加的在上
  const nowMs = now.getTime();
  const orderedOccurrences = useMemo(
    () => [...occurrences].sort((a, b) => compareScheduleOccurrences(a, b, nowMs)),
    [occurrences, nowMs]
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogDate, setDialogDate] = useState<string | undefined>(date);
  const [dialogInitial, setDialogInitial] = useState<ScheduleRecord | null>(null);

  const handleOpenAdd = () => {
    setDialogInitial(null);
    setDialogDate(date);
    setDialogOpen(true);
  };

  const handleOpenEdit = (occurrence: ScheduleOccurrence) => {
    setDialogInitial({ fileDate: occurrence.fileDate, item: occurrence.item });
    setDialogDate(occurrence.date);
    setDialogOpen(true);
  };

  const listContent =
    orderedOccurrences.length === 0 ? (
      <p className={cn('text-sm text-muted-foreground', compact ? 'py-2' : 'py-3')}>
        这一天没有日程
      </p>
    ) : (
      <div className={cn('flex flex-col', compact ? 'gap-0.5' : 'gap-1')}>
        {orderedOccurrences.map((occurrence) => (
          <ScheduleOccurrenceRow
            key={`${occurrence.fileDate}_${occurrence.item.id}_${occurrence.date}`}
            occurrence={occurrence}
            now={now}
            compact={compact}
            onClick={handleOpenEdit}
          />
        ))}
      </div>
    );

  return (
    <div className={cn('flex min-w-0 flex-col', fill && 'min-h-0 flex-1')}>
      {fill ? (
        <ScrollArea className="min-h-0 flex-1">
          <div className="pr-1">{listContent}</div>
        </ScrollArea>
      ) : (
        listContent
      )}

      {showAdd && (
        <button
          type="button"
          onClick={handleOpenAdd}
          className="mt-2 inline-flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-4 w-4" />
          添加日程
        </button>
      )}

      <ScheduleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultDate={dialogDate}
        initial={dialogInitial}
      />
    </div>
  );
}

export default ScheduleDayTimeline;
