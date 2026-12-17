import { useEffect, useState } from 'react';
import { MemoEditor } from '@/components/memo/MemoEditor';
import { ScheduleDayTimeline } from '@/components/schedule/ScheduleDayTimeline';
import { TodoDayList } from '@/components/todo/TodoDayList';
import { loadMemo } from '@/lib/memoRepository';
import { collectOccurrences, loadAllSchedules } from '@/lib/scheduleRepository';
import { formatDateLabel, formatLocalDate } from '@/lib/todoRepository';
import type { TodoItem } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useScheduleStore } from '@/store/useScheduleStore';
import { useTodoStore } from '@/store/useTodoStore';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

type DayDetailTab = 'schedule' | 'todo' | 'memo';

const EMPTY_TODOS: TodoItem[] = [];

const TAB_ITEM_CLASS =
  'px-2.5 py-1 text-xs text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90';

/**
 * 日期浮层右侧：选中日期当天的详情。
 * 头部 = 日期 + 今天 badge + 三个 tab（日程 / 待办 / 便签，带数量）；
 * 切日期只换数据，不重置当前 tab。
 */
export function DayDetailPanel({ date }: { date: string }) {
  const workspace = useNoteStore((state) => state.workspace);
  const todosByDate = useTodoStore((state) => state.todosByDate);
  const loadTodoDate = useTodoStore((state) => state.loadDate);
  // 订阅日程缓存：新增/删除/跨日移动后重新算当天条数
  const schedulesByDate = useScheduleStore((state) => state.schedulesByDate);

  const [tab, setTab] = useState<DayDetailTab>('todo');
  const [scheduleCount, setScheduleCount] = useState(0);
  const [hasMemo, setHasMemo] = useState(false);

  // 待办：磁盘是唯一真相，挂载 / 切日期 / 工作区就绪时重读
  useEffect(() => {
    if (!workspace || !date) {
      return;
    }
    loadTodoDate(date);
  }, [workspace, date, loadTodoDate]);

  // 日程：挂载 / 工作区变化时刷一遍全量日期，便于按重复规则展开统计
  useEffect(() => {
    if (!workspace) {
      return;
    }
    useScheduleStore.getState().loadAllDates();
  }, [workspace]);

  // 日程条数：展开 [date, date] 内的发生次数
  useEffect(() => {
    if (!workspace || !date) {
      setScheduleCount(0);
      return;
    }
    setScheduleCount(collectOccurrences(loadAllSchedules(workspace), date, date).length);
  }, [workspace, date, schedulesByDate]);

  // 便签：当天有内容记 1 篇
  useEffect(() => {
    if (!workspace || !date) {
      setHasMemo(false);
      return;
    }
    setHasMemo(loadMemo(workspace, date).trim().length > 0);
  }, [workspace, date]);

  if (!workspace) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <div className="text-sm text-muted-foreground">工作区尚未就绪，请稍候…</div>
      </div>
    );
  }

  const todoCount = (todosByDate[date] ?? EMPTY_TODOS).length;
  const today = formatLocalDate(new Date());

  const tabs: Array<{ key: DayDetailTab; label: string; count: number }> = [
    { key: 'schedule', label: '日程', count: scheduleCount },
    { key: 'todo', label: '待办', count: todoCount },
    { key: 'memo', label: '便签', count: hasMemo ? 1 : 0 }
  ];

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{formatDateLabel(date)}</span>
        {date === today && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
            今天
          </span>
        )}

        <ToggleGroup
          multiple={false}
          value={[tab]}
          onValueChange={(values) => {
            const next = values[0];
            if (next === 'schedule' || next === 'todo' || next === 'memo') {
              setTab(next);
            }
          }}
          className="ml-auto gap-0.5 rounded-lg border border-border p-1"
        >
          {tabs.map((item) => (
            <ToggleGroupItem key={item.key} value={item.key} className={TAB_ITEM_CLASS}>
              <span>{item.label}</span>
              <span className="ml-1 tabular-nums">{item.count}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'todo' && <TodoDayList date={date} />}

        {tab === 'schedule' && <ScheduleDayTimeline date={date} compact showAdd fill />}

        {tab === 'memo' && (
          <div className="h-[200px] shrink-0">
            <MemoEditor
              date={date}
              variant="compact"
              onSaved={(content) => setHasMemo(content.trim().length > 0)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
