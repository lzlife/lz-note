import { useEffect } from 'react';
import { collectDueReminders, loadAllSchedules } from '@/lib/scheduleRepository';
import { useNoteStore } from '@/store/useNoteStore';

/** 轮询间隔：ZTools 常驻后台，由前端定时检查到期提醒 */
const CHECK_INTERVAL_MS = 10000;
/** 系统通知的来源标识（ZTools 按功能名归类） */
const NOTIFICATION_FEATURE_NAME = 'lz-workbench';

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 本地时区 HH:mm */
function formatClock(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function getShowNotification(): ((body: string, featureName?: string) => void) | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const ztools = window.ztools;
  if (!ztools || typeof ztools.showNotification !== 'function') {
    return null;
  }
  return (body: string, featureName?: string) => ztools.showNotification(body, featureName);
}

/**
 * 日程提醒：挂载后每 10s 扫一次到期提醒，命中的调用 ZTools 系统通知。
 * 以挂载时刻为基线，不补发历史提醒；不弹页面 toast。
 */
export function useScheduleReminders(): void {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    // 基线 = 挂载时刻，避免启动时把之前已过的提醒一次性补发
    let lastCheck = Date.now();

    const check = () => {
      const now = Date.now();
      try {
        const workspace = useNoteStore.getState().workspace;
        const notify = getShowNotification();
        const hasServices = typeof window !== 'undefined' && Boolean(window.services);
        if (workspace && notify && hasServices) {
          const records = loadAllSchedules(workspace);
          const due = collectDueReminders(records, lastCheck, now);
          due.forEach(({ occurrence }) => {
            const when = occurrence.item.allDay ? '全天' : formatClock(occurrence.startAt);
            const title = occurrence.item.title || '未命名日程';
            notify(`日程提醒：${title}（${when}）`, NOTIFICATION_FEATURE_NAME);
          });
        }
      } catch (error) {
        console.warn('日程提醒检查失败', error);
      } finally {
        // 无论 workspace 是否就绪都推进基线，防止初始化前的提醒堆积后一次性弹出
        lastCheck = now;
      }
    };

    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);
}
