import { useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { zhCN } from 'react-day-picker/locale';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DateCalendar } from '@/components/common/DateCalendar';
import { formatLocalDate, getWeekRange, parseLocalDate } from '@/lib/todoRepository';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  value: string;
  onChange: (date: string) => void;
  className?: string;
}

const TRIGGER_CLASS =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function formatDayLabel(value: string): string {
  const d = parseLocalDate(value);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function formatWeekLabel(value: string): string {
  const { start, end } = getWeekRange(value);
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  if (s.getFullYear() === e.getFullYear()) {
    return `${s.getMonth() + 1}月${s.getDate()}日 - ${e.getMonth() + 1}月${e.getDate()}日`;
  }
  return `${s.getFullYear()}年${s.getMonth() + 1}月${s.getDate()}日 - ${e.getFullYear()}年${e.getMonth() + 1}月${e.getDate()}日`;
}

function formatMonthLabel(value: string): string {
  const d = parseLocalDate(value);
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

/** 选到日的日期控件（shadcn/base Popover + Calendar） */
export function DayDatePicker({ value, onChange, className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(TRIGGER_CLASS, className)}>
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <span className="tabular-nums">{formatDayLabel(value)}</span>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-auto p-0">
        <DateCalendar
          value={value}
          onSelect={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** 选到周的日期控件：点月历里某一天 → 该天所在周 */
export function WeekDatePicker({ value, onChange, className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(TRIGGER_CLASS, className)}>
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <span className="tabular-nums">{formatWeekLabel(value)}</span>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-auto p-0">
        <DateCalendar
          value={value}
          onSelect={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** 选到月的日期控件：月份/年份下拉 + 日历，选月（变更月份）或选日都会回调 */
export function MonthDatePicker({ value, onChange, className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = parseLocalDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(TRIGGER_CLASS, className)}>
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        <span className="tabular-nums">{formatMonthLabel(value)}</span>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-auto p-0">
        <Calendar
          mode="single"
          selected={selected}
          month={new Date(selected.getFullYear(), selected.getMonth(), 1)}
          onMonthChange={(month) => {
            onChange(formatLocalDate(new Date(month.getFullYear(), month.getMonth(), 1)));
            setOpen(false);
          }}
          onSelect={(day) => {
            if (day) {
              onChange(formatLocalDate(day));
              setOpen(false);
            }
          }}
          locale={zhCN}
          weekStartsOn={1}
          captionLayout="dropdown"
          startMonth={new Date(1970, 0)}
          endMonth={new Date(2100, 11)}
          className="p-2"
        />
      </PopoverContent>
    </Popover>
  );
}
