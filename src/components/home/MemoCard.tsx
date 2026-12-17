import { useCallback, useEffect, useState } from 'react';
import { StickyNote } from 'lucide-react';
import { WorkbenchCard } from '@/components/home/WorkbenchCard';
import { MemoEditor } from '@/components/memo/MemoEditor';
import { countMemos } from '@/lib/memoRepository';
import { formatLocalDate } from '@/lib/todoRepository';
import { useNoteStore } from '@/store/useNoteStore';

/** 首页便签卡：今天的便签（自动保存），编辑器铺满卡片体，卡片体自己不出滚动条 */
export function MemoCard() {
  const workspace = useNoteStore((state) => state.workspace);
  const setView = useNoteStore((state) => state.setView);
  const [total, setTotal] = useState(0);

  const refreshTotal = useCallback(() => {
    setTotal(workspace ? countMemos(workspace) : 0);
  }, [workspace]);

  // 挂载 / 工作区就绪 / 编辑器保存后重算总篇数
  useEffect(() => {
    refreshTotal();
  }, [refreshTotal]);

  return (
    <WorkbenchCard
      icon={StickyNote}
      title="便签"
      total={total}
      onTitleClick={() => setView('memo')}
      className="h-[260px]"
    >
      <div className="min-h-0 flex-1">
        <MemoEditor date={formatLocalDate(new Date())} variant="card" onSaved={refreshTotal} />
      </div>
    </WorkbenchCard>
  );
}
