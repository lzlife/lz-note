import { useEffect, useState, type KeyboardEvent } from 'react';
import { ListTodo } from 'lucide-react';
import { WorkbenchCard } from '@/components/home/WorkbenchCard';
import { TodoRow } from '@/components/todo/TodoRow';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatLocalDate, getMonthRange, getWeekRange } from '@/lib/todoRepository';
import type { TodoItem } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useTodoStore } from '@/store/useTodoStore';

const EMPTY_TODOS: TodoItem[] = [];

interface UnfinishedTodoEntry {
  date: string;
  item: TodoItem;
}

/**
 * 首页待办卡：
 * 左 30% = 今日/本周/本月 未完成统计（今日一行居中，本周/本月第二行）；
 * 右 70% = 所有未完成待办列表（今日优先、新添加优先，自滚动）+ 底部固定添加框。
 */
export function TodoCard() {
  const workspace = useNoteStore((state) => state.workspace);
  const setView = useNoteStore((state) => state.setView);
  const todosByDate = useTodoStore((state) => state.todosByDate);
  const [draft, setDraft] = useState('');

  // 跨日期统计与未完成列表需要全量日期
  useEffect(() => {
    if (!workspace) {
      return;
    }
    useTodoStore.getState().loadAllDates();
  }, [workspace]);

  const now = new Date();
  const today = formatLocalDate(now);
  const weekRange = getWeekRange(today);
  const monthRange = getMonthRange(today);

  let todayUndone = 0;
  let weekUndone = 0;
  let monthUndone = 0;
  let allTodos = 0;
  const unfinished: UnfinishedTodoEntry[] = [];

  Object.entries(todosByDate).forEach(([date, list]) => {
    const items = list ?? EMPTY_TODOS;
    allTodos += items.length;
    items.forEach((item) => {
      if (item.done) {
        return;
      }
      unfinished.push({ date, item });
      if (date === today) {
        todayUndone += 1;
      }
      if (date >= weekRange.start && date <= weekRange.end) {
        weekUndone += 1;
      }
      if (date >= monthRange.start && date <= monthRange.end) {
        monthUndone += 1;
      }
    });
  });

  // 今日优先；同组内新建的排前面
  unfinished.sort((a, b) => {
    const aToday = a.date === today;
    const bToday = b.date === today;
    if (aToday !== bToday) {
      return aToday ? -1 : 1;
    }
    const createdDiff = (b.item.createdAt || '').localeCompare(a.item.createdAt || '');
    if (createdDiff !== 0) {
      return createdDiff;
    }
    return (b.item.updatedAt || '').localeCompare(a.item.updatedAt || '');
  });

  const handleDraftKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    // 中文/日文输入法选词回车只上屏，不能误当提交
    if (event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    const text = draft.trim();
    if (!text) {
      return;
    }
    const next = useTodoStore.getState().addTodo(today, text);
    if (next) {
      setDraft('');
    }
  };

  return (
    <WorkbenchCard
      icon={ListTodo}
      title="待办"
      total={allTodos}
      onTitleClick={() => setView('todo')}
      className="h-[220px]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,7fr)] gap-3">
        <div className="flex min-w-0 flex-col justify-center gap-2.5 border-r border-border pr-3">
          {[
            { key: 'today', label: '今日', value: todayUndone },
            { key: 'week', label: '本周', value: weekUndone },
            { key: 'month', label: '本月', value: monthUndone }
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
              {unfinished.length === 0 ? (
                <p className="px-1 py-2 text-sm text-muted-foreground">没有未完成的待办</p>
              ) : (
                unfinished.map((entry) => (
                  <TodoRow
                    key={`${entry.date}_${entry.item.id}`}
                    date={entry.date}
                    item={entry.item}
                    compact
                    showDate={entry.date !== today}
                    showCompletedAt={false}
                  />
                ))
              )}
            </div>
          </ScrollArea>

          <div className="mt-2 shrink-0">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleDraftKeyDown}
              placeholder="添加今天的待办，回车保存"
              aria-label="添加今天的待办"
              className="h-9 text-sm"
            />
          </div>
        </div>
      </div>
    </WorkbenchCard>
  );
}
