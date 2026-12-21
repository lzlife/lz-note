import { create } from 'zustand'
import {
  addTodo as addTodoInRepository,
  formatLocalDate,
  listTodoDates,
  loadTodosByDate,
  removeTodo as removeTodoInRepository,
  toggleTodo as toggleTodoInRepository,
  updateTodoResult as updateTodoResultInRepository,
  updateTodoText as updateTodoTextInRepository
} from '@/lib/todoRepository'
import type { TodoItem } from '@/lib/todoRepository'
import { useNoteStore } from './useNoteStore'

interface TodoState {
  todosByDate: Record<string, TodoItem[]>
  selectedDate: string
  setSelectedDate: (date: string) => void
  loadDate: (date: string) => void
  loadDates: (dates: string[]) => void
  loadAllDates: () => void
  addTodo: (date: string, text: string) => TodoItem[] | null
  toggleTodo: (date: string, id: string, done: boolean) => TodoItem[] | null
  updateTodo: (date: string, id: string, text: string) => TodoItem[] | null
  updateTodoResult: (date: string, id: string, result: string) => TodoItem[] | null
  removeTodo: (date: string, id: string) => TodoItem[] | null
  reset: () => void
}

function getWorkspace(): string {
  return useNoteStore.getState().workspace
}

export const useTodoStore = create<TodoState>((set, get) => ({
  todosByDate: {},
  selectedDate: formatLocalDate(new Date()),

  setSelectedDate: (date) => set({ selectedDate: date }),

  loadDate: (date) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return
    }
    const list = loadTodosByDate(workspace, date)
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
  },

  loadDates: (dates) => {
    const workspace = getWorkspace()
    if (!workspace || !Array.isArray(dates) || dates.length === 0) {
      return
    }
    const next: Record<string, TodoItem[]> = {}
    dates.forEach((date) => {
      if (!date) {
        return
      }
      next[date] = loadTodosByDate(workspace, date)
    })
    if (Object.keys(next).length === 0) {
      return
    }
    set((state) => ({ todosByDate: { ...state.todosByDate, ...next } }))
  },

  loadAllDates: () => {
    const workspace = getWorkspace()
    if (!workspace) {
      return
    }
    get().loadDates(listTodoDates(workspace))
  },

  addTodo: (date, text) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return null
    }
    const list = addTodoInRepository(workspace, date, text)
    if (!list) {
      return null
    }
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
    return list
  },

  toggleTodo: (date, id, done) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return null
    }
    const list = toggleTodoInRepository(workspace, date, id, done)
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
    return list
  },

  updateTodo: (date, id, text) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return null
    }
    const list = updateTodoTextInRepository(workspace, date, id, text)
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
    return list
  },

  updateTodoResult: (date, id, result) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return null
    }
    const list = updateTodoResultInRepository(workspace, date, id, result)
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
    return list
  },

  removeTodo: (date, id) => {
    const workspace = getWorkspace()
    if (!workspace || !date) {
      return null
    }
    const list = removeTodoInRepository(workspace, date, id)
    set((state) => ({ todosByDate: { ...state.todosByDate, [date]: list } }))
    return list
  },

  reset: () =>
    set({
      todosByDate: {},
      selectedDate: formatLocalDate(new Date())
    })
}))
