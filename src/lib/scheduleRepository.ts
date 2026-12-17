import { addDays, formatLocalDate, parseLocalDate } from './todoRepository'
import { getSchedulesDir } from './workspacePaths'

export type ScheduleRepeat = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly'

export interface ScheduleItem {
  id: string
  title: string
  startAt: string
  endAt: string
  allDay: boolean
  repeat: ScheduleRepeat
  /** 提前提醒的分钟数，null = 不提醒 */
  remindBefore: number | null
  note: string
  createdAt: string
  updatedAt: string
}

export interface ScheduleDraft {
  title: string
  startAt: string
  endAt: string
  allDay: boolean
  repeat: ScheduleRepeat
  remindBefore: number | null
  note: string
}

/** 一条日程 + 它所在的归属日文件（跨日改开始日期时需要知道旧文件） */
export interface ScheduleRecord {
  fileDate: string
  item: ScheduleItem
}

/** 某条日程在某个具体本地日期上的一次展开结果 */
export interface ScheduleOccurrence {
  fileDate: string
  item: ScheduleItem
  /** 该次日程的本地日期 YYYY-MM-DD */
  date: string
  startAt: Date
  endAt: Date
}

export interface RepeatOption {
  value: ScheduleRepeat
  label: string
}

export interface ReminderHit {
  occurrence: ScheduleOccurrence
  remindAtMs: number
}

export type ScheduleOccurrenceStatus = 'upcoming' | 'ongoing' | 'ended'

export interface OccurrenceStatusInfo {
  status: ScheduleOccurrenceStatus
  label: string
  minutesLeft: number | null
}

const SCHEDULE_FILE_PATTERN = /^\d{4}-\d{2}-\d{2}\.json$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const SHORT_WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const REPEAT_ORDER: ScheduleRepeat[] = ['none', 'daily', 'weekday', 'weekly', 'monthly', 'yearly']
/** 单条日程一次展开的循环保护上限 */
const MAX_OCCURRENCES = 5000
const MINUTE_MS = 60000

function getServices() {
  return typeof window === 'undefined' ? undefined : window.services
}

function getScheduleFilePath(workspace: string, date: string): string {
  return window.services.joinPath(getSchedulesDir(workspace), `${date}.json`)
}

function isValidDateString(value: string): boolean {
  if (!value || !DATE_PATTERN.test(value)) {
    return false
  }
  const parsed = parseLocalDate(value)
  // parseLocalDate 会把 2026-02-31 这类非法日期顺延，回读比对不上即为非法
  return formatLocalDate(parsed) === value
}

/** 归属日 = startAt 的本地日期；解析失败返回 null */
export function getScheduleDate(startAt: string): string | null {
  if (!startAt) {
    return null
  }
  const parsed = new Date(startAt)
  if (Number.isNaN(parsed.getTime())) {
    return null
  }
  return formatLocalDate(parsed)
}

function normalizeRepeat(repeat: ScheduleRepeat | undefined | null): ScheduleRepeat {
  return repeat && REPEAT_ORDER.indexOf(repeat) >= 0 ? repeat : 'none'
}

function normalizeRemindBefore(value: number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null
  }
  const minutes = Number(value)
  if (!Number.isFinite(minutes)) {
    return null
  }
  // 允许负值：全天日程「当天 09:00」= -540（startAt 00:00 之后 9 小时）
  return minutes
}

export function loadSchedulesByDate(workspace: string, date: string): ScheduleItem[] {
  const services = getServices()
  if (!workspace || !date || !services) {
    return []
  }
  const filePath = getScheduleFilePath(workspace, date)
  if (!services.exists(filePath)) {
    return []
  }
  let raw = ''
  try {
    raw = services.readFile(filePath)
  } catch (error) {
    console.warn(`读取日程文件失败：${filePath}`, error)
    return []
  }
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      console.warn(`日程文件内容不是数组：${filePath}`)
      return []
    }
    return parsed as ScheduleItem[]
  } catch (error) {
    console.warn(`日程文件解析失败：${filePath}`, error)
    return []
  }
}

export function saveSchedulesByDate(workspace: string, date: string, list: ScheduleItem[]): void {
  const services = getServices()
  if (!workspace || !date || !services) {
    return
  }
  const schedulesDir = getSchedulesDir(workspace)
  if (!services.exists(schedulesDir)) {
    services.mkdir(schedulesDir)
  }
  services.writeFile(getScheduleFilePath(workspace, date), `${JSON.stringify(list, null, 2)}\n`)
}

/** 新建日程：写到 startAt 本地日期对应文件末尾，返回创建项；startAt 非法返回 null */
export function createSchedule(workspace: string, draft: ScheduleDraft): ScheduleItem | null {
  const services = getServices()
  if (!workspace || !services) {
    return null
  }
  const fileDate = getScheduleDate(draft?.startAt)
  if (!fileDate) {
    return null
  }
  const now = new Date().toISOString()
  const item: ScheduleItem = {
    id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: draft.title ?? '',
    startAt: draft.startAt,
    endAt: draft.endAt ?? draft.startAt,
    allDay: Boolean(draft.allDay),
    repeat: normalizeRepeat(draft.repeat),
    remindBefore: normalizeRemindBefore(draft.remindBefore),
    note: draft.note ?? '',
    createdAt: now,
    updatedAt: now
  }
  const next = [...loadSchedulesByDate(workspace, fileDate), item]
  saveSchedulesByDate(workspace, fileDate, next)
  return item
}

/**
 * 更新日程：保留原 id / createdAt，updatedAt 取当前时间。
 * 开始日期换天时从旧归属日文件移除并写入新归属日文件，否则按 id 原地替换。
 */
export function updateSchedule(
  workspace: string,
  original: ScheduleRecord,
  draft: ScheduleDraft
): ScheduleItem | null {
  const services = getServices()
  if (!workspace || !services || !original || !original.item) {
    return null
  }
  const updated: ScheduleItem = {
    ...original.item,
    title: draft.title ?? '',
    startAt: draft.startAt,
    endAt: draft.endAt ?? draft.startAt,
    allDay: Boolean(draft.allDay),
    repeat: normalizeRepeat(draft.repeat),
    remindBefore: normalizeRemindBefore(draft.remindBefore),
    note: draft.note ?? '',
    updatedAt: new Date().toISOString()
  }
  const newFileDate =
    getScheduleDate(updated.startAt) || getScheduleDate(original.item.startAt) || original.fileDate

  if (newFileDate !== original.fileDate) {
    const oldList = loadSchedulesByDate(workspace, original.fileDate).filter(
      (item) => item.id !== updated.id
    )
    saveSchedulesByDate(workspace, original.fileDate, oldList)
    const targetList = [...loadSchedulesByDate(workspace, newFileDate), updated]
    saveSchedulesByDate(workspace, newFileDate, targetList)
    return updated
  }

  const list = loadSchedulesByDate(workspace, original.fileDate)
  let replaced = false
  const next = list.map((item) => {
    if (item.id !== updated.id) {
      return item
    }
    replaced = true
    return updated
  })
  if (!replaced) {
    // 磁盘上没有这条记录（被外部改动过）时补写回去，避免编辑静默丢失
    next.push(updated)
  }
  saveSchedulesByDate(workspace, original.fileDate, next)
  return updated
}

/** 从该归属日文件移除并写回，返回写回后的列表 */
export function removeSchedule(workspace: string, fileDate: string, id: string): ScheduleItem[] {
  const services = getServices()
  if (!workspace || !fileDate || !services) {
    return []
  }
  const next = loadSchedulesByDate(workspace, fileDate).filter((item) => item.id !== id)
  saveSchedulesByDate(workspace, fileDate, next)
  return next
}

/** 列出有日程文件的日期（升序）；目录不存在/不可读时返回 [] */
export function listScheduleDates(workspace: string): string[] {
  const services = getServices()
  if (!workspace || !services) {
    return []
  }
  const schedulesDir = getSchedulesDir(workspace)
  let entries: any[] = []
  try {
    if (!services.exists(schedulesDir)) {
      return []
    }
    entries = services.readDir(schedulesDir) || []
  } catch (error) {
    console.warn(`读取日程目录失败：${schedulesDir}`, error)
    return []
  }
  return entries
    .filter((entry) => entry && !entry.isDirectory && SCHEDULE_FILE_PATTERN.test(entry.name))
    .map((entry) => String(entry.name).replace(/\.json$/, ''))
    .sort()
}

/** 汇总所有日程（带归属日），跳过空列表文件 */
export function loadAllSchedules(workspace: string): ScheduleRecord[] {
  const services = getServices()
  if (!workspace || !services) {
    return []
  }
  const records: ScheduleRecord[] = []
  listScheduleDates(workspace).forEach((fileDate) => {
    const list = loadSchedulesByDate(workspace, fileDate)
    if (list.length === 0) {
      return
    }
    list.forEach((item) => {
      if (item) {
        records.push({ fileDate, item })
      }
    })
  })
  return records
}

/** 重复选项文案随所选开始日期生成 */
export function formatRepeatLabel(repeat: ScheduleRepeat, startDate: string): string {
  const safeDate = isValidDateString(startDate) ? startDate : formatLocalDate(new Date())
  const anchor = parseLocalDate(safeDate)
  // '周日' → 文案「每周日」，'周四' → 「每周四」
  const weekdayName = SHORT_WEEKDAY_NAMES[anchor.getDay()].slice(1)
  const day = anchor.getDate()
  const month = anchor.getMonth() + 1
  switch (normalizeRepeat(repeat)) {
    case 'daily':
      return '每天'
    case 'weekday':
      return '每个工作日'
    case 'weekly':
      return `每周${weekdayName}`
    case 'monthly':
      return `每月 ${day} 日`
    case 'yearly':
      return `每年 ${month}月${day}日`
    case 'none':
    default:
      return '不重复'
  }
}

export function getRepeatOptions(startDate: string): RepeatOption[] {
  return REPEAT_ORDER.map((value) => ({ value, label: formatRepeatLabel(value, startDate) }))
}

function localDateTime(
  date: string,
  time: { hours: number; minutes: number; seconds: number; milliseconds: number }
): Date {
  const parsed = parseLocalDate(date)
  return new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
    time.hours,
    time.minutes,
    time.seconds,
    time.milliseconds
  )
}

/**
 * 按重复规则算出 [rangeStart, rangeEnd] 内的所有发生日期（本地 YYYY-MM-DD，升序）。
 * 直接从范围起点附近起算，不从很久以前逐日空走。
 */
function occurrenceDates(
  repeat: ScheduleRepeat,
  anchorDate: string,
  rangeStart: string,
  rangeEnd: string
): string[] {
  const dates: string[] = []

  if (repeat === 'none') {
    return anchorDate >= rangeStart && anchorDate <= rangeEnd ? [anchorDate] : []
  }

  // 所有重复都不能早于原开始日
  const lowerBound = anchorDate > rangeStart ? anchorDate : rangeStart
  if (lowerBound > rangeEnd) {
    return []
  }

  if (repeat === 'daily') {
    let cursor = lowerBound
    while (cursor <= rangeEnd && dates.length < MAX_OCCURRENCES) {
      dates.push(cursor)
      cursor = addDays(cursor, 1)
    }
    return dates
  }

  if (repeat === 'weekday') {
    let cursor = lowerBound
    while (cursor <= rangeEnd && dates.length < MAX_OCCURRENCES) {
      const dow = parseLocalDate(cursor).getDay()
      if (dow >= 1 && dow <= 5) {
        dates.push(cursor)
      }
      cursor = addDays(cursor, 1)
    }
    return dates
  }

  if (repeat === 'weekly') {
    const anchorDow = parseLocalDate(anchorDate).getDay()
    const lowerDow = parseLocalDate(lowerBound).getDay()
    let cursor = addDays(lowerBound, (anchorDow - lowerDow + 7) % 7)
    while (cursor <= rangeEnd && dates.length < MAX_OCCURRENCES) {
      dates.push(cursor)
      cursor = addDays(cursor, 7)
    }
    return dates
  }

  if (repeat === 'monthly') {
    const anchorDay = parseLocalDate(anchorDate).getDate()
    const lower = parseLocalDate(lowerBound)
    const end = parseLocalDate(rangeEnd)
    let year = lower.getFullYear()
    let month = lower.getMonth()
    const endYear = end.getFullYear()
    const endMonth = end.getMonth()
    let guard = 0
    while (
      (year < endYear || (year === endYear && month <= endMonth)) &&
      dates.length < MAX_OCCURRENCES &&
      guard < MAX_OCCURRENCES
    ) {
      guard++
      const candidate = new Date(year, month, anchorDay)
      // 该月没有这个日号时会顺延到下个月，靠月份比对丢弃（如 2 月 31 日）
      if (candidate.getFullYear() === year && candidate.getMonth() === month) {
        const date = formatLocalDate(candidate)
        if (date >= anchorDate && date >= rangeStart && date <= rangeEnd) {
          dates.push(date)
        }
      }
      month++
      if (month > 11) {
        month = 0
        year++
      }
    }
    return dates
  }

  if (repeat === 'yearly') {
    const anchor = parseLocalDate(anchorDate)
    const anchorMonth = anchor.getMonth()
    const anchorDay = anchor.getDate()
    const startYear = parseLocalDate(lowerBound).getFullYear()
    const endYear = parseLocalDate(rangeEnd).getFullYear()
    let guard = 0
    for (let year = startYear; year <= endYear && guard < MAX_OCCURRENCES; year++) {
      guard++
      const candidate = new Date(year, anchorMonth, anchorDay)
      // 2 月 29 日在平年会顺延到 3 月 1 日，比对不上直接跳过
      if (candidate.getMonth() === anchorMonth && candidate.getDate() === anchorDay) {
        const date = formatLocalDate(candidate)
        if (date >= anchorDate && date >= rangeStart && date <= rangeEnd) {
          dates.push(date)
        }
      }
      if (dates.length >= MAX_OCCURRENCES) {
        break
      }
    }
    return dates
  }

  return dates
}

/**
 * 把一条日程展开成 [rangeStart, rangeEnd]（含端点）内的所有发生。
 * 每次发生的时长固定为 endAt - startAt，时刻沿用原开始时刻（全天同为 00:00 起原时长）。
 */
export function expandOccurrences(
  record: ScheduleRecord,
  rangeStart: string,
  rangeEnd: string
): ScheduleOccurrence[] {
  if (!record || !record.item) {
    return []
  }
  if (!isValidDateString(rangeStart) || !isValidDateString(rangeEnd) || rangeStart > rangeEnd) {
    return []
  }
  const item = record.item
  const startDateObj = new Date(item.startAt)
  if (!item.startAt || Number.isNaN(startDateObj.getTime())) {
    return []
  }
  const endDateObj = new Date(item.endAt)
  const duration = Number.isNaN(endDateObj.getTime())
    ? 0
    : Math.max(0, endDateObj.getTime() - startDateObj.getTime())
  const anchorDate = formatLocalDate(startDateObj)
  const time = {
    hours: startDateObj.getHours(),
    minutes: startDateObj.getMinutes(),
    seconds: startDateObj.getSeconds(),
    milliseconds: startDateObj.getMilliseconds()
  }
  const repeat = normalizeRepeat(item.repeat)
  const dates = occurrenceDates(repeat, anchorDate, rangeStart, rangeEnd)
  const fileDate = record.fileDate || anchorDate

  return dates.map((date) => {
    const insStart = localDateTime(date, time)
    return {
      fileDate,
      item,
      date: formatLocalDate(insStart),
      startAt: insStart,
      endAt: new Date(insStart.getTime() + duration)
    }
  })
}

/** 展开多条日程并按开始时间升序（同开始时间按标题稳定排序） */
export function collectOccurrences(
  records: ScheduleRecord[],
  startDate: string,
  endDate: string
): ScheduleOccurrence[] {
  if (!Array.isArray(records) || records.length === 0) {
    return []
  }
  const occurrences: ScheduleOccurrence[] = []
  records.forEach((record) => {
    occurrences.push(...expandOccurrences(record, startDate, endDate))
  })
  occurrences.sort((a, b) => {
    const diff = a.startAt.getTime() - b.startAt.getTime()
    if (diff !== 0) {
      return diff
    }
    const aTitle = a.item?.title ?? ''
    const bTitle = b.item?.title ?? ''
    return aTitle < bTitle ? -1 : aTitle > bTitle ? 1 : 0
  })
  return occurrences
}

/**
 * 找出提醒时间落在 (windowStartMs, windowEndMs] 的日程。
 * remindBefore 为 null 跳过；remindAt = occurrence.startAt - remindBefore 分钟。
 */
export function collectDueReminders(
  records: ScheduleRecord[],
  windowStartMs: number,
  windowEndMs: number
): ReminderHit[] {
  if (!Array.isArray(records) || records.length === 0) {
    return []
  }
  if (!(windowEndMs > windowStartMs)) {
    return []
  }
  const hits: ReminderHit[] = []
  records.forEach((record) => {
    const item = record?.item
    if (!item) {
      return
    }
    const remindBefore = normalizeRemindBefore(item.remindBefore)
    if (remindBefore === null) {
      return
    }
    const offsetMs = remindBefore * MINUTE_MS
    // 命中提醒的 occurrence，其 startAt 必落在 (windowStart + offset, windowEnd + offset]
    const startLowMs = windowStartMs + offsetMs
    const startHighMs = windowEndMs + offsetMs
    const dateFrom = formatLocalDate(new Date(startLowMs))
    const dateTo = formatLocalDate(new Date(startHighMs))
    if (!isValidDateString(dateFrom) || !isValidDateString(dateTo) || dateFrom > dateTo) {
      return
    }
    expandOccurrences(record, dateFrom, dateTo).forEach((occurrence) => {
      const remindAtMs = occurrence.startAt.getTime() - offsetMs
      if (remindAtMs > windowStartMs && remindAtMs <= windowEndMs) {
        hits.push({ occurrence, remindAtMs })
      }
    })
  })
  hits.sort((a, b) => a.remindAtMs - b.remindAtMs)
  return hits
}

/**
 * 日程列表排序（列表内混合未完成/已完成时）：
 * 未完成（endAt >= now）在前、已完成在后；组内新添加的在前（createdAt 降序），再按开始时间升序。
 */
export function compareScheduleOccurrences(
  a: ScheduleOccurrence,
  b: ScheduleOccurrence,
  nowMs: number
): number {
  const aFinished = a.endAt.getTime() < nowMs
  const bFinished = b.endAt.getTime() < nowMs
  if (aFinished !== bFinished) {
    return aFinished ? 1 : -1
  }
  const createdDiff = (b.item.createdAt || '').localeCompare(a.item.createdAt || '')
  if (createdDiff !== 0) {
    return createdDiff
  }
  return a.startAt.getTime() - b.startAt.getTime()
}

/** 时间线状态辅助：未开始 / 进行中 · 还剩 X 分钟 / 已结束 */
export function getOccurrenceStatus(occ: ScheduleOccurrence, now: Date): OccurrenceStatusInfo {
  const nowMs = now.getTime()
  if (nowMs < occ.startAt.getTime()) {
    return { status: 'upcoming', label: '未开始', minutesLeft: null }
  }
  if (nowMs > occ.endAt.getTime()) {
    return { status: 'ended', label: '已结束', minutesLeft: null }
  }
  const minutesLeft = Math.max(0, Math.ceil((occ.endAt.getTime() - nowMs) / MINUTE_MS))
  return { status: 'ongoing', label: `进行中 · 还剩 ${minutesLeft} 分钟`, minutesLeft }
}
