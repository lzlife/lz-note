import { Component, type ErrorInfo, type ReactNode, useEffect } from 'react';
import { useNoteStore } from './store/useNoteStore';
import { useTodoStore } from './store/useTodoStore';
import { useScheduleStore } from './store/useScheduleStore';
import { Sidebar } from './components/layout/Sidebar';
import { PublicHeader } from './components/layout/PublicHeader';
import { EditorTopBar } from './components/layout/EditorTopBar';
import { MainEditor } from './components/editor/MainEditor';
import { SettingsDialog } from './components/layout/SettingsDialog';
import { HomePage } from './components/home/HomePage';
import { TodoPage } from './components/todo/TodoPage';
import { MemoPage } from '@/components/memo/MemoPage';
import { SchedulePage } from '@/components/schedule/SchedulePage';
import { useScheduleReminders } from '@/hooks/useScheduleReminders';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { readStorageValue, writeStorageValue } from '@/lib/storage';
import { loadGitSyncConfigFromStorage } from '@/lib/gitConfig';
import { ensureWorkspaceLayout } from '@/lib/workspaceLayout';
import { resolvePluginEnterView } from '@/lib/pluginEnterRoute';

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = {
    hasError: false,
    message: ''
  };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || '页面发生未知错误' };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-background text-foreground">
          <div className="max-w-lg rounded-lg border border-border bg-card p-6">
            <p className="text-base font-medium">页面出现异常</p>
            <p className="mt-2 text-sm text-muted-foreground break-all">{this.state.message}</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function App() {
  const { setWorkspace, refreshFileTree, isSidebarOpen, setPendingSyncPreviewReport, setFileTreeFilter } = useNoteStore();
  const view = useNoteStore((s) => s.view);

  useScheduleReminders();

  useEffect(() => {
    const ztools = window.ztools;
    if (!ztools || typeof ztools.onPluginEnter !== 'function') {
      return;
    }
    ztools.onPluginEnter((action: unknown) => {
      const nextView = resolvePluginEnterView(action);
      if (nextView) {
        useNoteStore.getState().setView(nextView);
      }
    });
  }, []);

  useEffect(() => {
    const init = async () => {
      if (window.services && window.ztools) {
        try {
          const customPath = await readStorageValue('localWorkspacePath');
          const workspace = customPath || window.services.getWorkspace();

          // 确保 notes/、todos/ 布局；首次建立 notes/ 时把根下原有笔记搬进去
          const { migrated } = ensureWorkspaceLayout(workspace);
          if (migrated) {
            await writeStorageValue('layoutMigrationPending', '1');
          }

          useTodoStore.getState().reset();
          useScheduleStore.getState().reset();
          setWorkspace(workspace);
          refreshFileTree();

          const { config: gitConfig, isConfigured } = await loadGitSyncConfigFromStorage();

          // 仅在已配置 Git 仓库时执行开机自动同步，防止本地视图与远程不一致
          if (isConfigured) {
            const migrationPending = migrated || (await readStorageValue('layoutMigrationPending')) === '1';
            if (migrationPending) {
              // 迁移后首次同步：不管用户策略为何，都要完成「删除远程旧路径 + 提交推送 notes/」，
              // 所以用 full_sync 的临时副本（不改用户存储的策略），并跳过确认框直接按迁移决策执行
              try {
                const { runGitSync } = await import('@/lib/gitSync');
                const migrationResult = await runGitSync({
                  workspace,
                  mode: 'startup',
                  config: { ...gitConfig, strategy: 'full_sync' },
                  refreshFileTree,
                  setPhase: (phase) => useNoteStore.setState({ gitStatus: phase }),
                  decisions: {
                    remoteMissingTrackedAction: 'keep_local',
                    localMissingTrackedAction: 'apply_local_delete'
                  }
                });
                if (migrationResult.ok) {
                  await writeStorageValue('layoutMigrationPending', '');
                  useNoteStore.setState({ gitStatus: 'success' });
                } else {
                  // 保留标记，下次打开重试
                  toast.error(`迁移同步失败: ${migrationResult.error?.message || '未知错误'}`);
                  useNoteStore.setState({ gitStatus: 'error' });
                }
              } catch (migrationErr) {
                // 保留标记，下次打开重试
                toast.error(`迁移同步失败: ${(migrationErr as Error).message}`);
                useNoteStore.setState({ gitStatus: 'error' });
              }
              setTimeout(() => useNoteStore.setState({ gitStatus: 'idle' }), 3000);
              return;
            }
            if (gitConfig.strategy === 'manual_only') {
              return;
            }
            try {
              const { runGitSync } = await import('@/lib/gitSync');
              const precheckResult = await runGitSync({
                workspace,
                mode: 'startup',
                config: gitConfig,
                precheckOnly: true,
                refreshFileTree,
                setPhase: (phase) => useNoteStore.setState({ gitStatus: phase })
              });
              if (!precheckResult.ok && precheckResult.error) {
                toast.error(`自动同步失败: ${precheckResult.error.message}`);
                useNoteStore.setState({ gitStatus: 'error' });
                setTimeout(() => useNoteStore.setState({ gitStatus: 'idle' }), 3000);
                return;
              }
              if (precheckResult.requiresDecision) {
                setPendingSyncPreviewReport(precheckResult.report);
                useNoteStore.setState({ gitStatus: 'confirm' });
                return;
              }

              const result = await runGitSync({
                workspace,
                mode: 'startup',
                config: gitConfig,
                refreshFileTree,
                setPhase: (phase) => useNoteStore.setState({ gitStatus: phase })
              });
              if (!result.ok && result.error) {
                toast.error(`自动同步失败: ${result.error.message}`);
                useNoteStore.setState({ gitStatus: 'error' });
              } else {
                useNoteStore.setState({ gitStatus: 'success' });
              }
              setTimeout(() => useNoteStore.setState({ gitStatus: 'idle' }), 3000);
            } catch (syncErr) {
              toast.error(`自动同步失败: ${(syncErr as Error).message}`);
            }
          }
        } catch (err) {
          toast.error(`初始化失败: ${(err as Error).message}`);
        }
      } else {
        setTimeout(init, 100);
      }
    };
    init();
  }, [setWorkspace, refreshFileTree, setPendingSyncPreviewReport]);

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const message = event.error?.message || event.message || '未知错误';
      toast.error(`运行时错误: ${message}`);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '未知错误');
      toast.error(`异步错误: ${reason}`);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    if (!window.ztools?.setSubInput) {
      return;
    }
    const handleSubInputChange = (payload: unknown) => {
      // 兼容不同宿主版本的回调参数，统一提取为字符串
      const rawText = typeof payload === 'string'
        ? payload
        : typeof payload === 'object' && payload !== null && 'text' in payload
          ? String((payload as { text: unknown }).text ?? '')
          : String(payload ?? '');
      setFileTreeFilter(rawText.trim());
    };
    window.ztools.setSubInput(handleSubInputChange, '搜索文件或文件夹', false);
    return () => {
      setFileTreeFilter('');
      if (window.ztools?.setSubInput) {
        window.ztools.setSubInput(() => {}, '', false);
      }
    };
  }, [setFileTreeFilter]);

  return (
    <>
      <AppErrorBoundary>
        <div className="h-screen w-screen overflow-hidden bg-background text-foreground flex flex-col">
          <PublicHeader />
          {view === 'notes' ? (
            <div className="flex flex-1 min-h-0">
              {isSidebarOpen && (
                <div className="w-64 shrink-0 h-full border-r border-border flex flex-col bg-background">
                  <Sidebar />
                </div>
              )}
              <div className="flex-1 flex flex-col min-w-0 h-full relative">
                <EditorTopBar />
                <MainEditor />
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-hidden">
              {view === 'home' && <HomePage />}
              {view === 'todo' && <TodoPage />}
              {view === 'memo' && <MemoPage />}
              {view === 'schedule' && <SchedulePage />}
            </div>
          )}

          <SettingsDialog />
        </div>
      </AppErrorBoundary>
      <Toaster position="bottom-right" />
    </>
  );
}

export default App;
