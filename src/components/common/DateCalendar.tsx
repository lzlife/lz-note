import { useEffect, useState } from 'react';
import { zhCN } from 'react-day-picker/locale';
import { Calendar } from '@/components/ui/calendar';
import { formatLocalDate, parseLocalDate } from '@/lib/todoRepository';
import { cn } from '@/lib/utils';

interface DateCalendarProps {
  /** 本地 YYYY-MM-DD */
  value: string;
  onSelect: (date: string) => void;
  /** 需要打圆点标记的日期（本地 YYYY-MM-DD） */
  markedDates?: string[];
  className?: string;
}

/**
 * 基于 shadcn/base Calendar（react-day-picker）的日期面板。
 * 统一中文 locale、周一开始，外部 value 变化时视图月份跟随同步。
 */
export function DateCalendar({ value, onSelect, markedDates, className }: DateCalendarProps) {
  const [month, setMonth] = useState(() => parseLocalDate(value));

  useEffect(() => {
    setMonth(parseLocalDate(value));
  }, [value]);

  const marked = (markedDates || []).filter(Boolean).map((date) => parseLocalDate(date));
  const selected = parseLocalDate(value);

  return (
    <Calendar
      mode="single"
      selected={selected}
      onSelect={(day) => {
        if (day) {
          onSelect(formatLocalDate(day));
        }
      }}
      month={month}
      onMonthChange={setMonth}
      locale={zhCN}
      weekStartsOn={1}
      showOutsideDays
      fixedWeeks
      // shadcn 默认 root 为 w-fit，会让月历缩在左侧一半里的中间；这里撑满父容器
      classNames={{ root: 'rdp-root w-full' }}
      modifiers={marked.length > 0 ? { marked } : undefined}
      modifiersClassNames={
        marked.length > 0
          ? {
              marked:
                'relative after:absolute after:bottom-0.5 after:left-1/2 after:h-1 after:w-1 after:-translate-x-1/2 after:rounded-full after:bg-primary'
            }
          : undefined
      }
      className={cn('w-full p-2', className)}
    />
  );
}
