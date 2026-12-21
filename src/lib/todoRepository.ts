import { getTodosDir } from './workspacePaths'

export interface TodoItem {
  id: string
  text: string
  done: boolean
  createdAt: string
  completedAt: string | null
  updatedAt: string
  /** 完成后的处理结果（仅已完成项可编辑） */
  result?: string
}

export interface DateRange {
  start: string
  end: string
}

const TODO_FILE_PATTERN = /^\d{4}-\d{2}-\d{2}\.json$/
const SHORT_WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

/** 按本地时区格式化为 YYYY-MM-DD（不使用 toISOString，避免 UTC 切天） */
export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 解析 YYYY-MM-DD 为本地时区当天 0 点 */
export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map((part) => Number(part))
  return new Date(year || 1970, (month || 1) - 1, day || 1)
}

export function addDays(date: string, amount: number): string {
  const d = parseLocalDate(date)
  d.setDate(d.getDate() + amount)
  return formatLocalDate(d)
}

/** 所在周范围：周一到周日 */
export function getWeekRange(date: string): DateRange {
  const d = parseLocalDate(date)
  const offsetFromMonday = (d.getDay() + 6) % 7
  const start = addDays(date, -offsetFromMonday)
  return { start, end: addDays(start, 6) }
}

/** 所在月范围：1 号到月末 */
export function getMonthRange(date: string): DateRange {
  const d = parseLocalDate(date)
  const start = formatLocalDate(new Date(d.getFullYear(), d.getMonth(), 1))
  const end = formatLocalDate(new Date(d.getFullYear(), d.getMonth() + 1, 0))
  return { start, end }
}

export function enumerateDates(start: string, end: string): string[] {
  const dates: string[] = []
  const endTime = parseLocalDate(end).getTime()
  let cursorTime = parseLocalDate(start).getTime()
  if (Number.isNaN(cursorTime) || Number.isNaN(endTime)) {
    return dates
  }
  // 上限一年，避免异常入参导致死循环
  let guard = 0
  while (cursorTime <= endTime && guard < 3660) {
    dates.push(formatLocalDate(new Date(cursorTime)))
    const cursor = new Date(cursorTime)
    cursor.setDate(cursor.getDate() + 1)
    cursorTime = cursor.getTime()
    guard++
  }
  return dates
}

export function formatDateLabel(date: string): string {
  const d = parseLocalDate(date)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${SHORT_WEEKDAY_NAMES[d.getDay()]}`
}

/** ISO 时间戳 → 本地 HH:mm */
export function formatTime(iso: string): string {
  if (!iso) {
    return ''
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return ''
  }
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function getTodoFilePath(workspace: string, date: string): string {
  return window.services.joinPath(getTodosDir(workspace), `${date}.json`)
}

function getServices() {
  return typeof window === 'undefined' ? undefined : window.services
}

export function loadTodosByDate(workspace: string, date: string): TodoItem[] {
  const services = getServices()
  if (!workspace || !date || !services) {
    return []
  }
  const filePath = getTodoFilePath(workspace, date)
  if (!services.exists(filePath)) {
    return []
  }
  let raw = ''
  try {
    raw = services.readFile(filePath)
  } catch (error) {
    console.warn(`读取待办文件失败：${filePath}`, error)
    return []
  }
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      console.warn(`待办文件内容不是数组：${filePath}`)
      return []
    }
    return parsed as TodoItem[]
  } catch (error) {
    console.warn(`待办文件解析失败：${filePath}`, error)
    return []
  }
}

export function saveTodosByDate(workspace: string, date: string, list: TodoItem[]): void {
  const services = getServices()
  if (!workspace || !date || !services) {
    return
  }
  const todosDir = getTodosDir(workspace)
  if (!services.exists(todosDir)) {
    services.mkdir(todosDir)
  }
  services.writeFile(getTodoFilePath(workspace, date), `${JSON.stringify(list, null, 2)}\n`)
}

/** 添加待办；文本去空白后为空返回 null */
export function addTodo(workspace: string, date: string, text: string): TodoItem[] | null {
  const trimmed = (text || '').trim()
  if (!trimmed) {
    return null
  }
  const services = getServices()
  if (!workspace || !date || !services) {
    return null
  }
  const now = new Date().toISOString()
  const item: TodoItem = {
    id: `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    text: trimmed,
    done: false,
    createdAt: now,
    completedAt: null,
    updatedAt: now
  }
  const next = [...loadTodosByDate(workspace, date), item]
  saveTodosByDate(workspace, date, next)
  return next
}

/** 勾选/取消勾选：done=true 写 completedAt，done=false 清为 null */
export function toggleTodo(workspace: string, date: string, id: string, done: boolean): TodoItem[] {
  const now = new Date().toISOString()
  const next = loadTodosByDate(workspace, date).map((item) =>
    item.id === id
      ? { ...item, done, completedAt: done ? now : null, updatedAt: now }
      : item
  )
  saveTodosByDate(workspace, date, next)
  return next
}

/** 修改未完成待办的文本；文本去空白后为空或待办已完成时不改，返回最新列表 */
export function updateTodoText(workspace: string, date: string, id: string, text: string): TodoItem[] {
  const list = loadTodosByDate(workspace, date)
  const trimmed = (text || '').trim()
  if (!trimmed) {
    return list
  }
  const now = new Date().toISOString()
  let changed = false
  const next = list.map((item) => {
    if (item.id !== id || item.done || item.text === trimmed) {
      return item
    }
    changed = true
    return { ...item, text: trimmed, updatedAt: now }
  })
  if (changed) {
    saveTodosByDate(workspace, date, next)
  }
  return next
}

/** 记录/修改已完成待办的处理结果；空文本即清除，未完成项不改，返回最新列表 */
export function updateTodoResult(workspace: string, date: string, id: string, result: string): TodoItem[] {
  const list = loadTodosByDate(workspace, date)
  const trimmed = (result || '').trim()
  const now = new Date().toISOString()
  let changed = false
  const next = list.map((item) => {
    if (item.id !== id || !item.done) {
      return item
    }
    const current = item.result || ''
    if (current === trimmed) {
      return item
    }
    changed = true
    return { ...item, result: trimmed, updatedAt: now }
  })
  if (changed) {
    saveTodosByDate(workspace, date, next)
  }
  return next
}

export function removeTodo(workspace: string, date: string, id: string): TodoItem[] {
  const next = loadTodosByDate(workspace, date).filter((item) => item.id !== id)
  saveTodosByDate(workspace, date, next)
  return next
}

/** 列表排序：未完成在前，已完成后置；组内新添加的在前（createdAt 降序，再 updatedAt 降序） */
export function compareTodoItems(a: TodoItem, b: TodoItem): number {
  if (a.done !== b.done) {
    return a.done ? 1 : -1
  }
  const createdDiff = (b.createdAt || '').localeCompare(a.createdAt || '')
  if (createdDiff !== 0) {
    return createdDiff
  }
  return (b.updatedAt || '').localeCompare(a.updatedAt || '')
}

/** 列出有待办文件的日期（升序）；目录不存在/不可读时返回 [] */
export function listTodoDates(workspace: string): string[] {
  const services = getServices()
  if (!workspace || !services) {
    return []
  }
  const todosDir = getTodosDir(workspace)
  let entries: any[] = []
  try {
    if (!services.exists(todosDir)) {
      return []
    }
    entries = services.readDir(todosDir) || []
  } catch (error) {
    console.warn(`读取待办目录失败：${todosDir}`, error)
    return []
  }
  return entries
    .filter((entry) => entry && !entry.isDirectory && TODO_FILE_PATTERN.test(entry.name))
    .map((entry) => String(entry.name).replace(/\.json$/, ''))
    .sort()
}
