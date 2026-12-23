import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolvePluginEnterView } from '@/lib/pluginEnterRoute';

describe('pluginEnterRoute', () => {
  it('按 feature code 路由到对应页面', () => {
    expect(resolvePluginEnterView({ code: 'lz-workbench' })).toBe('home');
    expect(resolvePluginEnterView({ code: 'lz-workbench-todo' })).toBe('todo');
    expect(resolvePluginEnterView({ code: 'lz-workbench-memo' })).toBe('memo');
    expect(resolvePluginEnterView({ code: 'lz-workbench-schedule' })).toBe('schedule');
    expect(resolvePluginEnterView({ code: 'lz-workbench-notes' })).toBe('notes');
  });

  it('兼容命令词作为 code 或 payload，大小写和空白不敏感', () => {
    expect(resolvePluginEnterView({ code: 'todo' })).toBe('todo');
    expect(resolvePluginEnterView({ code: '  TODO  ' })).toBe('todo');
    expect(resolvePluginEnterView({ code: '待办' })).toBe('todo');
    expect(resolvePluginEnterView({ payload: 'memo' })).toBe('memo');
    expect(resolvePluginEnterView({ code: 'lz-workbench', payload: 'note' })).toBe('notes');
    expect(resolvePluginEnterView({ code: 'lz-workbench?foo=1' })).toBe('home');
  });

  it('未知或空动作返回 null', () => {
    expect(resolvePluginEnterView(null)).toBeNull();
    expect(resolvePluginEnterView(undefined)).toBeNull();
    expect(resolvePluginEnterView('todo')).toBeNull();
    expect(resolvePluginEnterView({ code: '', payload: 123 })).toBeNull();
    expect(resolvePluginEnterView({ code: 'unknown' })).toBeNull();
  });

  it('plugin.json 中每个 feature code 与命令词都映射到预期页面', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/plugin.json'), 'utf-8')
    ) as { features: Array<{ code: string; cmds: unknown[] }> };
    const expected: Record<string, string> = {
      'lz-workbench': 'home',
      'lz-workbench-notes': 'notes',
      'lz-workbench-todo': 'todo',
      'lz-workbench-memo': 'memo',
      'lz-workbench-schedule': 'schedule'
    };

    expect(manifest.features.map((feature) => feature.code)).toEqual(Object.keys(expected));
    manifest.features.forEach((feature) => {
      const view = expected[feature.code];
      expect(resolvePluginEnterView({ code: feature.code })).toBe(view);
      feature.cmds.forEach((cmd) => {
        expect(typeof cmd).toBe('string');
        expect(resolvePluginEnterView({ payload: cmd })).toBe(view);
      });
    });
  });
});
