import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MessageSquareText } from 'lucide-react';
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
  const [editingResult, setEditingResult] = useState(false);
  const [resultDraft, setResultDraft] = useState(item.result || '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultTextareaRef = useRef<HTMLTextAreaElement>(null);
  const cancelledRef = useRef(false);
  const resultCancelledRef = useRef(false);

  const canEdit = !item.done && !readonly;
  const resultText = item.result || '';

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

  useEffect(() => {
    if (!editingResult) {
      return;
    }
    const input = resultTextareaRef.current;
    if (!input) {
      return;
    }
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [editingResult]);

  // 外部状态变成已完成时退出编辑
  useEffect(() => {
    if (item.done && editing) {
      setEditing(false);
    }
  }, [item.done, editing]);

  // 取消完成或只读时退出处理结果编辑
  useEffect(() => {
    if ((!item.done || readonly) && editingResult) {
      setEditingResult(false);
    }
  }, [item.done, readonly, editingResult]);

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

  const startResultEdit = () => {
    if (!item.done || readonly) {
      return;
    }
    resultCancelledRef.current = false;
    setResultDraft(resultText);
    setEditingResult(true);
  };

  const finishResultEdit = () => {
    if (resultCancelledRef.current) {
      resultCancelledRef.current = false;
      return;
    }
    const text = resultDraft.trim();
    if (text === resultText) {
      setEditingResult(false);
      setResultDraft(resultText);
      return;
    }
    useTodoStore.getState().updateTodoResult(date, item.id, text);
    setEditingResult(false);
    setResultDraft(text);
  };

  const cancelResultEdit = () => {
    resultCancelledRef.current = true;
    setEditingResult(false);
    setResultDraft(resultText);
  };

  const handleResultKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      finishResultEdit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelResultEdit();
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

        {item.done && editingResult && (
          <Textarea
            ref={resultTextareaRef}
            rows={1}
            value={resultDraft}
            onChange={(event) => setResultDraft(event.target.value)}
            onKeyDown={handleResultKeyDown}
            onBlur={finishResultEdit}
            placeholder="记录处理结果，回车保存"
            aria-label={`处理结果：${item.text}`}
            className="min-h-0 min-w-0 resize-none overflow-hidden border-0 px-1 py-0.5 text-sm leading-5 shadow-none focus-visible:border-0 focus-visible:ring-1"
          />
        )}

        {item.done && !editingResult && resultText && (
          <button
            type="button"
            disabled={readonly}
            onClick={startResultEdit}
            title={readonly ? '处理结果' : '点击修改处理结果'}
            className={cn(
              'min-w-0 break-words whitespace-pre-wrap rounded-sm px-1 py-0.5 text-left text-sm leading-5 transition-colors',
              readonly ? 'cursor-default' : 'cursor-pointer hover:bg-accent/60'
            )}
          >
            <span className="text-muted-foreground">处理结果：</span>
            {resultText}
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
        <div className="flex shrink-0 items-center gap-0.5">
          {item.done && !editingResult && (
            <button
              type="button"
              aria-label={resultText ? `编辑处理结果：${item.text}` : `记录处理结果：${item.text}`}
              title={resultText ? '编辑处理结果' : '记录处理结果'}
              onClick={startResultEdit}
              className={cn(
                'inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'opacity-0 focus-visible:opacity-100 group-hover:opacity-100'
              )}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </button>
          )}
          <ConfirmDeleteButton
            ariaLabel={`删除待办：${item.text}`}
            description="删除后无法恢复，确定要删除该待办吗？"
            onConfirm={() => useTodoStore.getState().removeTodo(date, item.id)}
            className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
          />
        </div>
      )}
    </div>
  );
}

export default TodoRow;
