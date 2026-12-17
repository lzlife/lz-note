import { ConfirmDeleteButton } from '@/components/common/ConfirmDeleteButton';
import { getOccurrenceStatus } from '@/lib/scheduleRepository';
import type { ScheduleOccurrence } from '@/lib/scheduleRepository';
import { formatDateLabel } from '@/lib/todoRepository';
import { useScheduleStore } from '@/store/useScheduleStore';
import { cn } from '@/lib/utils';

export interface ScheduleOccurrenceRowProps {
  occurrence: ScheduleOccurrence;
  now: Date;
  /** 周/月列表里混有多天，显示日期标签 */
  showDate?: boolean;
  compact?: boolean;
  onClick: (occurrence: ScheduleOccurrence) => void;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 本地 HH:mm */
function formatClock(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 正文摘要：折掉换行，保证单行 truncate */
function summarizeNote(note: string): string {
  return note.replace(/\s+/g, ' ').trim();
}

/**
 * 单条日程行：左起止时间 + 竖色条 + 标题 + 正文/状态（图三样式）；
 * 右侧独立删除按钮（带二次确认），点击正文区域打开编辑弹窗。
 */
export function ScheduleOccurrenceRow({
  occurrence,
  now,
  showDate,
  compact,
  onClick
}: ScheduleOccurrenceRowProps) {
  const status = getOccurrenceStatus(occurrence, now).label;
  const note = summarizeNote(occurrence.item.note || '');
  const title = occurrence.item.title || '（无标题）';

  return (
    <div
      className={cn(
        'group flex w-full items-stretch gap-1 rounded-lg transition-colors hover:bg-accent/60',
        compact ? 'py-0.5' : 'py-1'
      )}
    >
      <button
        type="button"
        onClick={() => onClick(occurrence)}
        title={`编辑日程：${title}`}
        className="flex min-w-0 flex-1 cursor-pointer items-stretch gap-2 rounded-md px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'flex shrink-0 flex-col items-end pt-0.5 tabular-nums',
            compact ? 'w-11' : 'w-[46px]'
          )}
        >
          <span className={cn('leading-5', compact ? 'text-xs' : 'text-sm')}>
            {occurrence.item.allDay ? '全天' : formatClock(occurrence.startAt)}
          </span>
          {!occurrence.item.allDay && (
            <span className="text-xs leading-4 text-muted-foreground">
              {formatClock(occurrence.endAt)}
            </span>
          )}
        </span>

        <span
          className={cn('shrink-0 rounded-full bg-primary/70', compact ? 'w-0.5' : 'w-[3px]')}
          aria-hidden
        />

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'truncate font-medium',
                compact ? 'text-xs leading-5' : 'text-sm leading-5'
              )}
            >
              {title}
            </span>
            {showDate && (
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {formatDateLabel(occurrence.date)}
              </span>
            )}
          </span>
          <span
            className={cn(
              'truncate text-muted-foreground',
              compact ? 'text-[11px] leading-4' : 'text-xs leading-4'
            )}
          >
            {note ? `${note} · ` : ''}
            {status}
          </span>
        </span>
      </button>

      <ConfirmDeleteButton
        ariaLabel={`删除日程：${title}`}
        description="删除后无法恢复，确定要删除该日程吗？"
        onConfirm={() =>
          useScheduleStore.getState().removeSchedule(occurrence.fileDate, occurrence.item.id)
        }
        className="self-center opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
      />
    </div>
  );
}
