import { useEffect, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { WorkbenchCard } from '@/components/home/WorkbenchCard';
import { formatLocalDate, getMonthRange, getWeekRange } from '@/lib/todoRepository';
import { getNotesDir } from '@/lib/workspacePaths';
import { useNoteStore } from '@/store/useNoteStore';
import type { FileNode } from '@/store/useNoteStore';

const MARKDOWN_PATTERN = /\.md$/i;

interface NoteStats {
  total: number;
  today: number;
  week: number;
  month: number;
}

const EMPTY_STATS: NoteStats = { total: 0, today: 0, week: 0, month: 0 };

/** 递归收集 notes/ 下的 .md 文件节点 */
function collectMarkdownNodes(nodes: unknown, out: FileNode[]): void {
  if (!Array.isArray(nodes)) {
    return;
  }
  for (const raw of nodes) {
    const node = raw as FileNode | null;
    if (!node) {
      continue;
    }
    if (node.isDirectory) {
      collectMarkdownNodes(node.children, out);
    } else if (typeof node.name === 'string' && MARKDOWN_PATTERN.test(node.name)) {
      out.push(node);
    }
  }
}

/**
 * 按文件修改时间（mtime）统计篇数：
 * 今天 / 本周 / 本月各自独立计数（各区间内的 .md 篇数），total = 全部 .md 篇数。
 */
function computeNoteStats(workspace: string): NoteStats {
  if (!workspace || typeof window === 'undefined' || !window.services) {
    return EMPTY_STATS;
  }
  try {
    const notesDir = getNotesDir(workspace);
    if (!window.services.exists(notesDir)) {
      return EMPTY_STATS;
    }
    const nodes: FileNode[] = [];
    collectMarkdownNodes(window.services.readDir(notesDir), nodes);

    const today = formatLocalDate(new Date());
    const week = getWeekRange(today);
    const month = getMonthRange(today);

    let todayCount = 0;
    let weekCount = 0;
    let monthCount = 0;
    nodes.forEach((node) => {
      const mtimeMs = Number(node.mtimeMs) || 0;
      if (mtimeMs <= 0) {
        return;
      }
      const day = formatLocalDate(new Date(mtimeMs));
      if (day === today) {
        todayCount += 1;
      }
      if (day >= week.start && day <= week.end) {
        weekCount += 1;
      }
      if (day >= month.start && day <= month.end) {
        monthCount += 1;
      }
    });

    return { total: nodes.length, today: todayCount, week: weekCount, month: monthCount };
  } catch (error) {
    console.warn('统计笔记数量失败', error);
    return EMPTY_STATS;
  }
}

/** 首页笔记卡：今日 / 本周 / 本月编辑篇数（按 mtime） */
export function NotesCard() {
  const workspace = useNoteStore((state) => state.workspace);
  const setView = useNoteStore((state) => state.setView);
  const [stats, setStats] = useState<NoteStats>(EMPTY_STATS);

  useEffect(() => {
    setStats(computeNoteStats(workspace));
  }, [workspace]);

  return (
    <WorkbenchCard
      icon={NotebookPen}
      title="笔记"
      total={stats.total}
      onTitleClick={() => setView('notes')}
      className="h-[260px]"
    >
      <div className="grid flex-1 grid-cols-3 items-center gap-1">
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-2xl font-semibold tabular-nums">{stats.today}</span>
          <span className="text-xs text-muted-foreground">今日编辑</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-2xl font-semibold tabular-nums">{stats.week}</span>
          <span className="text-xs text-muted-foreground">本周编辑</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-2xl font-semibold tabular-nums">{stats.month}</span>
          <span className="text-xs text-muted-foreground">本月编辑</span>
        </div>
      </div>
    </WorkbenchCard>
  );
}
