import type { ComponentType, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WorkbenchCardProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  total: number;
  onTitleClick: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * 工作台首页卡片统一外框：
 * 整行顶部（图标+标题+右侧总数+箭头）都可点击进内页，卡片体本身不触发跳转、不出现滚动条。
 */
export function WorkbenchCard({ icon: Icon, title, total, onTitleClick, children, className }: WorkbenchCardProps) {
  return (
    <section
      className={cn(
        'flex h-full min-h-0 w-full flex-col rounded-xl border border-border bg-card p-5',
        className
      )}
    >
      <header className="shrink-0">
        <button
          type="button"
          onClick={onTitleClick}
          title={`打开${title}`}
          className="flex w-full cursor-pointer items-center gap-2 rounded-md text-left text-sm font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon className="h-4 w-4 text-muted-foreground" />
          <span>{title}</span>
          <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums">
            共 {total}
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      </header>
      <div className="mt-3 flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}
