import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ConfirmDeleteButton } from '@/components/common/ConfirmDeleteButton';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { formatDateLabel, formatTime } from '@/lib/todoRepository';
import type { TodoItem } from '@/lib/todoRepository';
import { useTodoStore } from '@/store/useTodoStore';
import { cn } from '@/lib/utils';

export interface TodoRowProps {
  date: string;
  item: TodoItem;
  /** 周/月混合范围时显示归属日期 */
  showDate?: boolean;
  /** 已完成项显示完成时间 */
  showCompletedAt?: boolean;
  compact?: boolean;
  readonly?: boolean;
  className?: string;
}

/**
 * 待办行：勾选 / 删除；未完成项点击文字变成输入框，回车（或失焦）保存、Esc 取消。
 */
export function TodoRow({
  date,
  item,
  showDate,
  showCompletedAt = true,
  compact,
  readonly = false,
  className
}: TodoRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const cancelledRef = useRef(false);

  const canEdit = !item.done && !readonly;

  useEffect(() => {
    if (!editing) {
      return;
    }
    const input = textareaRef.current;
    if (!input) {
      return;
    }
    input.focus();
    input.select();
  }, [editing]);

  // 外部状态变成已完成时退出编辑
  useEffect(() => {
    if (item.done && editing) {
      setEditing(false);
    }
  }, [item.done, editing]);

  const startEdit = () => {
    if (!canEdit) {
      return;
    }
    cancelledRef.current = false;
    setDraft(item.text);
    setEditing(true);
  };

  const finishEdit = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const text = draft.trim();
    if (!text || text === item.text) {
      setEditing(false);
      setDraft(item.text);
      return;
    }
    useTodoStore.getState().updateTodo(date, item.id, text);
    setEditing(false);
  };

  const cancelEdit = () => {
    cancelledRef.current = true;
    setEditing(false);
    setDraft(item.text);
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      finishEdit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  };

  const completedTime = showCompletedAt && item.done && item.completedAt ? formatTime(item.completedAt) : '';

  return (
    <div
      className={cn(
        'group flex gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-accent/50',
        compact ? 'items-center' : 'items-start',
        className
      )}
    >
      <Checkbox
        checked={item.done}
        onCheckedChange={(checked) => {
          if (!readonly) {
            useTodoStore.getState().toggleTodo(date, item.id, Boolean(checked));
          }
        }}
        disabled={readonly}
        aria-label={item.done ? `标记为未完成：${item.text}` : `标记为已完成：${item.text}`}
        className={compact ? undefined : 'mt-0.5'}
      />

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {editing ? (
          <Textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleEditKeyDown}
            onBlur={finishEdit}
            aria-label={`编辑待办：${item.text}`}
            className="min-h-0 min-w-0 resize-none overflow-hidden border-0 px-1 py-0.5 text-sm leading-5 shadow-none focus-visible:border-0 focus-visible:ring-1"
          />
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={startEdit}
            title={canEdit ? '点击修改' : undefined}
            className={cn(
              'min-w-0 break-words rounded-sm px-1 py-0.5 text-left text-sm leading-5',
              item.done && 'cursor-default text-muted-foreground line-through',
              canEdit && 'cursor-pointer transition-colors hover:bg-accent/60'
            )}
          >
            {item.text}
          </button>
        )}

        {(showDate || completedTime) && (
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
            {showDate && <span>{formatDateLabel(date)}</span>}
            {completedTime && <span>完成于 {completedTime}</span>}
          </span>
        )}
      </div>

      {!readonly && (
        <ConfirmDeleteButton
          ariaLabel={`删除待办：${item.text}`}
          description="删除后无法恢复，确定要删除该待办吗？"
          onConfirm={() => useTodoStore.getState().removeTodo(date, item.id)}
          className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        />
      )}
    </div>
  );
}

export default TodoRow;
