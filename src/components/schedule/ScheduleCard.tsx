import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Plus } from 'lucide-react';
import { WorkbenchCard } from '@/components/home/WorkbenchCard';
import { ScheduleDialog } from '@/components/schedule/ScheduleDialog';
import { ScheduleOccurrenceRow } from '@/components/schedule/ScheduleOccurrenceRow';
import { collectOccurrences, compareScheduleOccurrences, expandOccurrences, loadAllSchedules } from '@/lib/scheduleRepository';
import type { ScheduleOccurrence, ScheduleRecord } from '@/lib/scheduleRepository';
import { ScrollArea } from '@/components/ui/scroll-area';
import { addDays, formatLocalDate, getMonthRange, getWeekRange } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useScheduleStore } from '@/store/useScheduleStore';

const NOW_REFRESH_MS = 30000;
/** 找循环日程的下一次未完成 occurrence 时向后看的范围（覆盖全年节日/周年） */
const NEXT_OCCURRENCE_HORIZON_DAYS = 400;

interface ScheduleCardStats {
  today: number;
  week: number;
  month: number;
}

const EMPTY_STATS: ScheduleCardStats = { today: 0, week: 0, month: 0 };

/**
 * 首页日程卡：
 * 左 30% = 今日/本周/本月 未完成（未结束）日程统计（今日一行居中，本周/本月第二行）；
 * 右 70% = 所有未完成日程列表（今日优先、新添加优先，自滚动）+ 底部固定添加按钮。
 */
export function ScheduleCard() {
  const workspace = useNoteStore((state) => state.workspace);
  const setView = useNoteStore((state) => state.setView);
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

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogDate, setDialogDate] = useState<string | undefined>(undefined);
  const [dialogInitial, setDialogInitial] = useState<ScheduleRecord | null>(null);

  const today = formatLocalDate(now);

  const total = useMemo(
    () =>
      Object.keys(schedulesByDate).reduce(
        (sum, date) => sum + (schedulesByDate[date] || []).length,
        0
      ),
    [schedulesByDate]
  );

  const records = useMemo<ScheduleRecord[]>(
    () => (workspace ? loadAllSchedules(workspace) : []),
    [workspace, schedulesByDate]
  );

  const stats = useMemo<ScheduleCardStats>(() => {
    if (records.length === 0) {
      return EMPTY_STATS;
    }
    const nowMs = now.getTime();
    // 未完成 = 尚未结束（未开始 + 进行中）
    const countUnfinished = (start: string, end: string) =>
      collectOccurrences(records, start, end).filter(
        (occurrence) => occurrence.endAt.getTime() >= nowMs
      ).length;
    const weekRange = getWeekRange(today);
    const monthRange = getMonthRange(today);
    return {
      today: countUnfinished(today, today),
      week: countUnfinished(weekRange.start, weekRange.end),
      month: countUnfinished(monthRange.start, monthRange.end)
    };
  }, [records, today, now]);

  // 所有未完成日程：每条日程取最近一次未结束的 occurrence，循环日程不会无限展开
  const unfinishedOccurrences = useMemo<ScheduleOccurrence[]>(() => {
    if (records.length === 0) {
      return [];
    }
    const nowMs = now.getTime();
    const horizonStart = addDays(today, -1);
    const horizonEnd = addDays(today, NEXT_OCCURRENCE_HORIZON_DAYS);
    const list: ScheduleOccurrence[] = [];

    records.forEach((record) => {
      if (record.item.repeat === 'none' || record.fileDate > horizonEnd) {
        const [occurrence] = expandOccurrences(record, record.fileDate, record.fileDate);
        if (occurrence && occurrence.endAt.getTime() >= nowMs) {
          list.push(occurrence);
        }
        return;
      }
      const occurrences = expandOccurrences(record, horizonStart, horizonEnd);
      const next = occurrences.find((occurrence) => occurrence.endAt.getTime() >= nowMs);
      if (next) {
        list.push(next);
      }
    });

    // 今日优先；同组内新添加的排前面
    list.sort((a, b) => {
      const aToday = a.date === today;
      const bToday = b.date === today;
      if (aToday !== bToday) {
        return aToday ? -1 : 1;
      }
      return compareScheduleOccurrences(a, b, nowMs);
    });
    return list;
  }, [records, now, today]);

  const openAddDialog = () => {
    setDialogInitial(null);
    setDialogDate(today);
    setDialogOpen(true);
  };

  const openEditDialog = (occurrence: ScheduleOccurrence) => {
    setDialogInitial({ fileDate: occurrence.fileDate, item: occurrence.item });
    setDialogDate(occurrence.date);
    setDialogOpen(true);
  };

  return (
    <>
      <WorkbenchCard
        icon={CalendarRange}
        title="日程"
        total={total}
        onTitleClick={() => setView('schedule')}
        className="h-[220px]"
      >
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,7fr)] gap-3">
          <div className="flex min-w-0 flex-col justify-center gap-2.5 border-r border-border pr-3">
            {[
              { key: 'today', label: '今日', value: stats.today },
              { key: 'week', label: '本周', value: stats.week },
              { key: 'month', label: '本月', value: stats.month }
            ].map((stat) => (
              <div key={stat.key} className="flex flex-col items-center gap-0.5 text-center">
                <span className="text-lg font-semibold leading-tight tabular-nums">{stat.value}</span>
                <span className="text-[11px] leading-tight text-muted-foreground">{stat.label}</span>
              </div>
            ))}
          </div>

          <div className="flex min-h-0 min-w-0 flex-col">
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-0.5 pr-1">
                {unfinishedOccurrences.length === 0 ? (
                  <p className="px-1 py-2 text-sm text-muted-foreground">没有未完成的日程</p>
                ) : (
                  unfinishedOccurrences.map((occurrence) => (
                    <ScheduleOccurrenceRow
                      key={`${occurrence.fileDate}_${occurrence.item.id}_${occurrence.date}`}
                      occurrence={occurrence}
                      now={now}
                      compact
                      showDate={occurrence.date !== today}
                      onClick={openEditDialog}
                    />
                  ))
                )}
              </div>
            </ScrollArea>

            <button
              type="button"
              onClick={openAddDialog}
              className="mt-2 inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-4 w-4" />
              添加日程
            </button>
          </div>
        </div>
      </WorkbenchCard>

      <ScheduleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultDate={dialogDate}
        initial={dialogInitial}
      />
    </>
  );
}

export default ScheduleCard;
