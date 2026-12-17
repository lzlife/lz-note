import { useEffect, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { DayDetailPanel } from '@/components/home/DayDetailPanel';
import { MemoCard } from '@/components/home/MemoCard';
import { NotesCard } from '@/components/home/NotesCard';
import { ScheduleCard } from '@/components/schedule/ScheduleCard';
import { TodoCard } from '@/components/todo/TodoCard';
import { DateCalendar } from '@/components/common/DateCalendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatLocalDate, listTodoDates } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useTodoStore } from '@/store/useTodoStore';
import { cn } from '@/lib/utils';

const LONG_WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function HomePage() {
  const workspace = useNoteStore((state) => state.workspace);
  const todosByDate = useTodoStore((state) => state.todosByDate);
  const loadDate = useTodoStore((state) => state.loadDate);

  // 首页日历自己维护选中日期，不写进 useTodoStore.selectedDate，避免和内页（待办页）联动
  const [calendarDate, setCalendarDate] = useState(() => formatLocalDate(new Date()));

  const [now, setNow] = useState(() => new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [todoDates, setTodoDates] = useState<string[]>([]);

  // 时钟走秒
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 月历圆点：有 todo 的日期（工作区就绪 / 待办数据变化时重取）
  useEffect(() => {
    if (!workspace) {
      setTodoDates([]);
      return;
    }
    setTodoDates(listTodoDates(workspace));
  }, [workspace, todosByDate]);

  // 当前选中日期的数据（磁盘是唯一真相）
  useEffect(() => {
    if (!workspace) {
      return;
    }
    loadDate(calendarDate);
  }, [workspace, calendarDate, loadDate]);

  const handleCalendarOpenChange = (next: boolean) => {
    if (!next) {
      // 浮层内打开的弹窗 / 删除确认 Popover 渲染在 portal 里，操作它们时不能把外层浮层一起关掉
      if (document.querySelector('[data-slot="dialog-content"], [data-confirm-popover="true"]')) {
        return;
      }
      setCalendarOpen(false);
      return;
    }
    setCalendarOpen(true);
    if (workspace) {
      loadDate(calendarDate);
    }
  };

  const clockText = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const dateButtonText = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${
    LONG_WEEKDAY_NAMES[now.getDay()]
  }`;

  // 选日期只切换右侧内容，不关浮层
  const handleSelectDate = (date: string) => {
    setCalendarDate(date);
    loadDate(date);
  };

  // 宿主 preload 可能还没就绪：除了空态什么都不调
  if (!workspace) {
    return (
      <ScrollArea className="h-full">
        <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-6 py-8">
          <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            工作区尚未就绪，请稍候…
          </div>
        </div>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-6 py-8">
        <div className="flex flex-col items-center gap-2">
          <div className="text-5xl font-semibold tracking-tight tabular-nums">{clockText}</div>

          <Popover open={calendarOpen} onOpenChange={handleCalendarOpenChange}>
            <PopoverTrigger className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <span className="tabular-nums">{dateButtonText}</span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 text-muted-foreground transition-transform',
                  calendarOpen && 'rotate-180'
                )}
              />
            </PopoverTrigger>

            <PopoverContent
              align="center"
              sideOffset={8}
              className="w-[780px] max-w-[calc(100vw-2rem)] p-3"
            >
              <div className="grid grid-cols-[minmax(0,35fr)_minmax(0,65fr)] gap-4">
                <div className="min-w-0">
                  <DateCalendar
                    value={calendarDate}
                    onSelect={handleSelectDate}
                    markedDates={todoDates}
                  />
                </div>
                {/* 右栏高度跟随左侧月历，内部列表在剩余高度里自滚动 */}
                <div className="relative min-h-0 min-w-0">
                  <div className="absolute inset-0 flex flex-col">
                    <DayDetailPanel date={calendarDate} />
                  </div>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <TodoCard />
            <ScheduleCard />
          </div>
          <div className="grid gap-4 md:grid-cols-[7fr_3fr]">
            <MemoCard />
            <NotesCard />
          </div>
        </div>
      </div>
    </ScrollArea>
  );
}
