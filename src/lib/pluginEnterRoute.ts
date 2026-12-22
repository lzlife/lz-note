import type { AppView } from '@/store/useNoteStore';

const VIEW_BY_COMMAND: Record<string, AppView> = {
  'lz-workbench': 'home',
  workbench: 'home',
  工作台: 'home',
  'lz-workbench-todo': 'todo',
  todo: 'todo',
  待办: 'todo',
  'lz-workbench-memo': 'memo',
  memo: 'memo',
  便签: 'memo',
  'lz-workbench-schedule': 'schedule',
  schedule: 'schedule',
  日程: 'schedule',
  'lz-workbench-notes': 'notes',
  note: 'notes',
  markdown: 'notes',
  笔记: 'notes',
  md: 'notes'
};

function lookupView(raw: unknown): AppView | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const key = raw.trim().toLowerCase().split('?')[0];
  return key ? VIEW_BY_COMMAND[key] ?? null : null;
}

/** 根据 ZTools 进入插件的 action 解析初始页面；feature code 优先，其次兼容命令词 */
export function resolvePluginEnterView(action: unknown): AppView | null {
  if (!action || typeof action !== 'object') {
    return null;
  }
  const { code, payload } = action as { code?: unknown; payload?: unknown };
  const codeView = lookupView(code);
  if (codeView && codeView !== 'home') {
    return codeView;
  }
  return lookupView(payload) ?? codeView;
}
