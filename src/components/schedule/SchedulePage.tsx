import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { DayDatePicker, MonthDatePicker, WeekDatePicker } from '@/components/common/DatePickers';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ScheduleOccurrenceRow } from '@/components/schedule/ScheduleOccurrenceRow';
import { ScheduleDialog } from '@/components/schedule/ScheduleDialog';
import { collectOccurrences, compareScheduleOccurrences, loadAllSchedules } from '@/lib/scheduleRepository';
import type { ScheduleOccurrence, ScheduleRecord } from '@/lib/scheduleRepository';
import { formatLocalDate, getMonthRange, getWeekRange } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useScheduleStore } from '@/store/useScheduleStore';
import { cn } from '@/lib/utils';

type ScheduleRange = 'day' | 'week' | 'month';

const RANGE_OPTIONS: Array<{ key: ScheduleRange; label: string }> = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' }
];

const RESET_LABELS: Record<ScheduleRange, string> = {
  day: '今天',
  week: '本周',
  month: '本月'
};

const NOW_REFRESH_MS = 30000;

const SEGMENT_ITEM_CLASS =
  'px-3 text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90';
const RESET_BUTTON_CLASS =
  'inline-flex h-8 cursor-pointer items-center rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// 日模式有添加框（h-9=36px + gap-4=16px = 52px），周/月没有添加框，把这块高度直接补给卡片，底边保持同水平线
const CARD_HEIGHT_DAY = 'h-[calc(100vh-320px)] min-h-[280px]';
const CARD_HEIGHT_WEEK_MONTH = 'h-[calc(100vh-268px)] min-h-[332px]';

interface ScheduleColumnProps {
  title: string;
  entries: ScheduleOccurrence[];
  now: Date;
  showDate: boolean;
  emptyText: string;
  dotClassName: string;
  className?: string;
  onOpenEdit: (occurrence: ScheduleOccurrence) => void;
}

/** 日程列表的一栏（未完成 / 已完成），各自独立滚动 */
function ScheduleColumn({
  title,
  entries,
  now,
  showDate,
  emptyText,
  dotClassName,
  className,
  onOpenEdit
}: ScheduleColumnProps) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col', className)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3 text-sm font-medium">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClassName)} />
        <span>{`${title} ${entries.length}`}</span>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-0.5 p-2">
          {entries.length === 0 ? (
            <div className="px-2 py-3 text-xs text-muted-foreground">{emptyText}</div>
          ) : (
            entries.map((occurrence) => (
              <ScheduleOccurrenceRow
                key={`${occurrence.fileDate}_${occurrence.item.id}_${occurrence.date}`}
                occurrence={occurrence}
                now={now}
                showDate={showDate}
                onClick={onOpenEdit}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

export function SchedulePage() {
  const workspace = useNoteStore((state) => state.workspace);
  const schedulesByDate = useScheduleStore((state) => state.schedulesByDate);

  useEffect(() => {
    if (!workspace) {
      return;
    }
    useScheduleStore.getState().loadAllDates();
  }, [workspace]);

  const [range, setRange] = useState<ScheduleRange>('day');
  const [anchor, setAnchor] = useState(() => formatLocalDate(new Date()));

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), NOW_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const today = formatLocalDate(now);

  const scope = useMemo(() => {
    if (range === 'day') {
      return { start: anchor, end: anchor };
    }
    if (range === 'week') {
      const { start, end } = getWeekRange(anchor);
      return { start, end };
    }
    const { start, end } = getMonthRange(anchor);
    return { start, end };
  }, [range, anchor]);

  const occurrences = useMemo<ScheduleOccurrence[]>(() => {
    if (!workspace) {
      return [];
    }
    const records = loadAllSchedules(workspace);
    return collectOccurrences(records, scope.start, scope.end);
  }, [workspace, scope.start, scope.end, schedulesByDate]);

  // 到结束时间即已完成，其余（未开始/进行中）归未完成；各栏新添加的排在最上
  const nowMs = now.getTime();
  const orderedOccurrences = useMemo(
    () => [...occurrences].sort((a, b) => compareScheduleOccurrences(a, b, nowMs)),
    [occurrences, nowMs]
  );
  const unfinished = useMemo(
    () => orderedOccurrences.filter((occurrence) => occurrence.endAt.getTime() >= nowMs),
    [orderedOccurrences, nowMs]
  );
  const finished = useMemo(
    () => orderedOccurrences.filter((occurrence) => occurrence.endAt.getTime() < nowMs),
    [orderedOccurrences, nowMs]
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogInitial, setDialogInitial] = useState<ScheduleRecord | null>(null);
  const [dialogDate, setDialogDate] = useState<string | undefined>(undefined);

  const openAddDialog = (date: string) => {
    setDialogInitial(null);
    setDialogDate(date);
    setDialogOpen(true);
  };

  const openEditDialog = (occurrence: ScheduleOccurrence) => {
    setDialogInitial({ fileDate: occurrence.fileDate, item: occurrence.item });
    setDialogDate(occurrence.date);
    setDialogOpen(true);
  };

  // 宿主 preload 可能还没就绪：除了空态什么都不调
  if (!workspace) {
    return (
      <ScrollArea className="h-full">
        <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-6 py-8">
          <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            工作区尚未就绪，请稍候…
          </div>
        </div>
      </ScrollArea>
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

  return (
    <>
      <ScrollArea className="h-full">
        <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-6 py-8">
          <ToggleGroup
            multiple={false}
            value={[range]}
            onValueChange={(values) => {
              const next = values[0];
              if (next === 'day' || next === 'week' || next === 'month') {
                setRange(next);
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

          <div className="flex flex-wrap items-center gap-2">
            {picker}
            <button type="button" onClick={() => setAnchor(today)} className={RESET_BUTTON_CLASS}>
              {RESET_LABELS[range]}
            </button>
          </div>

          {range === 'day' && (
            <button
              type="button"
              onClick={() => openAddDialog(anchor)}
              className="inline-flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-4 w-4" />
              添加日程
            </button>
          )}

          <div
            className={cn(
              'flex overflow-hidden rounded-xl border border-border bg-card',
              range === 'day' ? CARD_HEIGHT_DAY : CARD_HEIGHT_WEEK_MONTH
            )}
          >
            <ScheduleColumn
              title="未完成"
              entries={unfinished}
              now={now}
              showDate={range !== 'day'}
              emptyText="没有未完成的日程"
              dotClassName="bg-primary"
              onOpenEdit={openEditDialog}
            />
            <ScheduleColumn
              title="已完成"
              entries={finished}
              now={now}
              showDate={range !== 'day'}
              emptyText="没有已完成的日程"
              dotClassName="bg-muted-foreground"
              className="border-l border-border"
              onOpenEdit={openEditDialog}
            />
          </div>
        </div>
      </ScrollArea>

      <ScheduleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultDate={dialogDate}
        initial={dialogInitial}
      />
    </>
  );
}

export default SchedulePage;
