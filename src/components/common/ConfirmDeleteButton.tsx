import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  ariaLabel: string;
  description?: string;
  className?: string;
  contentClassName?: string;
}

/** 删除按钮 + Popover 二次确认（列表行共用） */
export function ConfirmDeleteButton({
  onConfirm,
  ariaLabel,
  description = '删除后无法恢复，确定要删除吗？',
  className,
  contentClassName
}: ConfirmDeleteButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={ariaLabel}
        title={ariaLabel}
        className={cn(
          'inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className
        )}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </PopoverTrigger>
      <PopoverContent
        data-confirm-popover="true"
        align="end"
        sideOffset={6}
        className={cn('w-56 p-3', contentClassName)}
      >
        <p className="text-sm font-medium">确认删除？</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            删除
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default ConfirmDeleteButton;
