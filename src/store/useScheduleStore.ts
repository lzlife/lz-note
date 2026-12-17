import { create } from 'zustand'
import {
  createSchedule as createScheduleInRepository,
  getScheduleDate,
  listScheduleDates,
  loadSchedulesByDate,
  removeSchedule as removeScheduleInRepository,
  updateSchedule as updateScheduleInRepository
} from '@/lib/scheduleRepository'
import type { ScheduleDraft, ScheduleItem, ScheduleRecord } from '@/lib/scheduleRepository'
import { useNoteStore } from './useNoteStore'

interface ScheduleState {
  /** 键 = 归属日 fileDate（本地 YYYY-MM-DD） */
  schedulesByDate: Record<string, ScheduleItem[]>
  loadDate: (date: string) => void
  loadDates: (dates: string[]) => void
  loadAllDates: () => void
  createSchedule: (draft: ScheduleDraft) => ScheduleItem | null
  updateSchedule: (original: ScheduleRecord, draft: ScheduleDraft) => ScheduleItem | null
  removeSchedule: (fileDate: string, id: string) => ScheduleItem[] | null
  reset: () => void
}

function getWorkspace(): string {
  return useNoteStore.getState().workspace
}

export const useScheduleStore = create<ScheduleState>((set, get) => ({
  schedulesByDate: {},

  loadDate: (date) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return
    }
    const list = loadSchedulesByDate(workspace, date)
    set((state) => ({ schedulesByDate: { ...state.schedulesByDate, [date]: list } }))
  },

  loadDates: (dates) => {
    const workspace = getWorkspace()
    if (!workspace || !Array.isArray(dates) || dates.length === 0) {
      return
    }
    const next: Record<string, ScheduleItem[]> = {}
    dates.forEach((date) => {
      if (!date) {
        return
      }
      next[date] = loadSchedulesByDate(workspace, date)
    })
    if (Object.keys(next).length === 0) {
      return
    }
    set((state) => ({ schedulesByDate: { ...state.schedulesByDate, ...next } }))
  },

  loadAllDates: () => {
    const workspace = getWorkspace()
    if (!workspace) {
      return
    }
    get().loadDates(listScheduleDates(workspace))
  },

  createSchedule: (draft) => {
    const workspace = getWorkspace()
    if (!workspace) {
      return null
    }
    const item = createScheduleInRepository(workspace, draft)
    if (!item) {
      return null
    }
    const fileDate = getScheduleDate(item.startAt)
    if (fileDate) {
      const list = loadSchedulesByDate(workspace, fileDate)
      set((state) => ({ schedulesByDate: { ...state.schedulesByDate, [fileDate]: list } }))
    }
    return item
  },

  updateSchedule: (original, draft) => {
    const workspace = getWorkspace()
    if (!workspace || !original || !original.item) {
      return null
    }
    const updated = updateScheduleInRepository(workspace, original, draft)
    if (!updated) {
      return null
    }
    // 开始日期换天时新旧两天都要重载（磁盘唯一真相）
    const dates = new Set<string>()
    if (original.fileDate) {
      dates.add(original.fileDate)
    }
    const newFileDate = getScheduleDate(updated.startAt)
    if (newFileDate) {
      dates.add(newFileDate)
    }
    if (dates.size === 0) {
      return updated
    }
    const next: Record<string, ScheduleItem[]> = {}
    dates.forEach((date) => {
      next[date] = loadSchedulesByDate(workspace, date)
    })
    set((state) => ({ schedulesByDate: { ...state.schedulesByDate, ...next } }))
    return updated
  },

  removeSchedule: (fileDate, id) => {
    const workspace = getWorkspace()
    if (!workspace || !fileDate) {
      return null
    }
    const list = removeScheduleInRepository(workspace, fileDate, id)
    set((state) => ({ schedulesByDate: { ...state.schedulesByDate, [fileDate]: list } }))
    return list
  },

  reset: () => set({ schedulesByDate: {} })
}))
