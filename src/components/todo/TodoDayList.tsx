import { useEffect, useState, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TodoRow } from '@/components/todo/TodoRow';
import { compareTodoItems } from '@/lib/todoRepository';
import type { TodoItem } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';
import { useTodoStore } from '@/store/useTodoStore';

interface TodoDayListProps {
  date: string;
  readonly?: boolean;
}

const EMPTY_TODOS: TodoItem[] = [];

/** 某一天的待办列表：列表占满剩余高度自滚动，添加框固定在底部（日期浮层里用） */
export function TodoDayList({ date, readonly = false }: TodoDayListProps) {
  const workspace = useNoteStore((state) => state.workspace);
  const todos = useTodoStore((state) => state.todosByDate[date] ?? EMPTY_TODOS);
  // 未完成在上、已完成在下；同组内新添加的在上
  const sortedTodos = [...todos].sort(compareTodoItems);
  const loadDate = useTodoStore((state) => state.loadDate);
  const addTodo = useTodoStore((state) => state.addTodo);
  const [draft, setDraft] = useState('');

  // 磁盘是唯一真相：挂载 / date 变化 / 工作区就绪时重新读盘
  useEffect(() => {
    if (!workspace) {
      return;
    }
    loadDate(date);
  }, [workspace, date, loadDate]);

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
    const next = addTodo(date, text);
    if (next) {
      setDraft('');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-0.5 pr-1">
          {sortedTodos.length === 0 ? (
            <div className="px-1 py-2 text-sm text-muted-foreground">这一天还没有待办</div>
          ) : (
            sortedTodos.map((item) => (
              <TodoRow key={item.id} date={date} item={item} compact readonly={readonly} />
            ))
          )}
        </div>
      </ScrollArea>

      {!readonly && (
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleDraftKeyDown}
          placeholder="添加一条待办，回车保存"
          aria-label="添加待办"
          className="h-9 shrink-0 text-sm"
        />
      )}
    </div>
  );
}
