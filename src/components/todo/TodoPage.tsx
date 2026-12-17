import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import {
  DayDatePicker,
  MonthDatePicker,
  WeekDatePicker
} from '@/components/common/DatePickers';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TodoRow } from '@/components/todo/TodoRow';
import {
  compareTodoItems,
  enumerateDates,
  formatLocalDate,
  getMonthRange,
  getWeekRange
} from '@/lib/todoRepository';
import type { TodoItem } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useTodoStore } from '@/store/useTodoStore';
import { cn } from '@/lib/utils';

type TodoRange = 'day' | 'week' | 'month';

const RANGE_OPTIONS: Array<{ key: TodoRange; label: string }> = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' }
];

/** 各范围的「回到当下」按钮文案：都会把 anchor 重置为今天，范围自然派生为本周 / 本月 */
const RESET_LABELS: Record<TodoRange, string> = {
  day: '今天',
  week: '本周',
  month: '本月'
};

const EMPTY_TODOS: TodoItem[] = [];

const SEGMENT_ITEM_CLASS =
  'px-3 text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90';
const RESET_BUTTON_CLASS =
  'rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// 日模式有添加框（h-9=36px + gap-4=16px = 52px），周/月没有添加框，把这块高度直接补给卡片，底边保持同水平线
const CARD_HEIGHT_DAY = 'h-[calc(100vh-320px)] min-h-[280px]';
const CARD_HEIGHT_WEEK_MONTH = 'h-[calc(100vh-268px)] min-h-[332px]';

interface TodoEntry {
  /** 待办所属的日期文件（写回时要用归属日） */
  date: string;
  item: TodoItem;
}

interface TodoColumnProps {
  title: string;
  entries: TodoEntry[];
  emptyText: string;
  dotClassName: string;
  showDate: boolean;
  className?: string;
}

function TodoColumn({ title, entries, emptyText, dotClassName, showDate, className }: TodoColumnProps) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col', className)}>
      <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-medium">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClassName)} />
        <span>{`${title} ${entries.length}`}</span>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {entries.length === 0 ? (
            <div className="px-2 py-3 text-xs text-muted-foreground">{emptyText}</div>
          ) : (
            entries.map((entry) => (
              <TodoRow
                key={`${entry.date}_${entry.item.id}`}
                date={entry.date}
                item={entry.item}
                showDate={showDate}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

export function TodoPage() {
  const workspace = useNoteStore((state) => state.workspace);
  const todosByDate = useTodoStore((state) => state.todosByDate);
  const selectedDate = useTodoStore((state) => state.selectedDate);
  const setSelectedDate = useTodoStore((state) => state.setSelectedDate);
  const loadDates = useTodoStore((state) => state.loadDates);

  const [range, setRange] = useState<TodoRange>('day');
  const [draft, setDraft] = useState('');

  const today = formatLocalDate(new Date());
  const anchor = selectedDate || today;

  // 当前范围覆盖的日期集合（日：1 天；周：周一至周日；月：整月），升序
  const dates = useMemo(() => {
    if (!anchor) {
      return [];
    }
    if (range === 'day') {
      return [anchor];
    }
    const { start, end } = range === 'week' ? getWeekRange(anchor) : getMonthRange(anchor);
    return enumerateDates(start, end);
  }, [anchor, range]);

  // 磁盘是唯一真相：切范围 / 切 anchor / 工作区就绪时重新读盘
  useEffect(() => {
    if (!workspace || dates.length === 0) {
      return;
    }
    loadDates(dates);
  }, [workspace, dates, loadDates]);

  // 按日期升序、同日按 store 数组顺序，分成「未完成 / 已完成」两栏
  const buckets = useMemo(() => {
    const unfinished: TodoEntry[] = [];
    const done: TodoEntry[] = [];
    dates.forEach((date) => {
      const list = todosByDate[date] ?? EMPTY_TODOS;
      list.forEach((item) => {
        const entry: TodoEntry = { date, item };
        if (item.done) {
          done.push(entry);
        } else {
          unfinished.push(entry);
        }
      });
    });
    // 各栏内新添加的排在最上（未完成/已完成已分栏）
    unfinished.sort((a, b) => compareTodoItems(a.item, b.item));
    done.sort((a, b) => compareTodoItems(a.item, b.item));
    return { unfinished, done };
  }, [dates, todosByDate]);

  const handleResetToToday = () => {
    setSelectedDate(formatLocalDate(new Date()));
  };

  const handleDraftKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    // 中文 / 日文输入法选词回车只上屏，不能误当提交
    if (event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    const text = draft.trim();
    if (!text) {
      return;
    }
    const next = useTodoStore.getState().addTodo(anchor, text);
    if (next) {
      setDraft('');
    }
  };

  if (!workspace) {
    return (
      <ScrollArea className="h-full">
        <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4 px-6 py-8">
          <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            工作区尚未就绪，请稍候…
          </div>
        </div>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="flex min-h-full w-full flex-col items-center gap-4 px-6 py-8">
        <div className="flex w-full max-w-[880px] flex-col gap-4">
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
            {RANGE_OPTIONS.map((item) => (
              <ToggleGroupItem key={item.key} value={item.key} className={SEGMENT_ITEM_CLASS}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="flex flex-wrap items-center gap-2">
            {range === 'day' && <DayDatePicker value={anchor} onChange={setSelectedDate} />}
            {range === 'week' && <WeekDatePicker value={anchor} onChange={setSelectedDate} />}
            {range === 'month' && <MonthDatePicker value={anchor} onChange={setSelectedDate} />}
            <button type="button" onClick={handleResetToToday} className={RESET_BUTTON_CLASS}>
              {RESET_LABELS[range]}
            </button>
          </div>

          {range === 'day' && (
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleDraftKeyDown}
              placeholder="添加待办，回车保存"
              aria-label="添加待办"
              className="h-9 text-sm"
            />
          )}

          <div
            className={cn(
              'flex overflow-hidden rounded-xl border border-border bg-card',
              range === 'day' ? CARD_HEIGHT_DAY : CARD_HEIGHT_WEEK_MONTH
            )}
          >
            <TodoColumn
              title="未完成"
              entries={buckets.unfinished}
              emptyText="没有未完成的待办"
              dotClassName="bg-primary"
              showDate={range !== 'day'}
            />
            <TodoColumn
              title="已完成"
              entries={buckets.done}
              emptyText="没有已完成的待办"
              dotClassName="bg-muted-foreground"
              showDate={range !== 'day'}
              className="border-l border-border"
            />
          </div>
        </div>
      </div>
    </ScrollArea>
  );
}
