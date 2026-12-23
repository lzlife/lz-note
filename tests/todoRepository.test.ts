import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addDays,
  addTodo,
  enumerateDates,
  formatDateLabel,
  formatLocalDate,
  formatTime,
  getMonthRange,
  getWeekRange,
  listTodoDates,
  loadTodosByDate,
  parseLocalDate,
  removeTodo,
  saveTodosByDate,
  toggleTodo,
  updateTodoResult,
  updateTodoText
} from '@/lib/todoRepository'
import type { TodoItem } from '@/lib/todoRepository'

// mini window.services：按 public/preload/services.js 的同步 fs 契约用 node fs 实现
function buildTree(dirPath: string): any[] {
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((dirent) => !dirent.name.startsWith('.git'))
    .map((dirent) => {
      const fullPath = path.join(dirPath, dirent.name)
      return {
        name: dirent.name,
        path: fullPath,
        isDirectory: dirent.isDirectory(),
        children: dirent.isDirectory() ? buildTree(fullPath) : []
      }
    })
}

function createMiniServices() {
  return {
    exists: (targetPath: string) => fs.existsSync(targetPath),
    mkdir: (dirPath: string) => {
      fs.mkdirSync(dirPath, { recursive: true })
      return dirPath
    },
    writeFile: (filePath: string, content: string) => {
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
      fs.writeFileSync(filePath, content, { encoding: 'utf-8' })
      return filePath
    },
    readFile: (filePath: string) => fs.readFileSync(filePath, { encoding: 'utf-8' }),
    readDir: (dirPath: string) => buildTree(dirPath),
    unlink: (filePath: string) => {
      fs.unlinkSync(filePath)
      return true
    },
    joinPath: (...paths: string[]) => path.join(...paths),
    dirname: (targetPath: string) => path.dirname(targetPath),
    basename: (targetPath: string) => path.basename(targetPath)
  }
}

function localIso(year: number, month: number, day: number, hour = 0, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString()
}

function makeTodo(id: string, overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    id,
    text: `待办 ${id}`,
    done: false,
    createdAt: localIso(2026, 12, 15, 8, 0),
    completedAt: null,
    updatedAt: localIso(2026, 12, 15, 8, 0),
    ...overrides
  }
}

let workspace = ''

function todosDirOf(): string {
  return path.join(workspace, 'todos')
}

function todoFileOf(date: string): string {
  return path.join(todosDirOf(), `${date}.json`)
}

beforeAll(() => {
  ;(globalThis as any).window = { services: createMiniServices() }
})

afterAll(() => {
  delete (globalThis as any).window
})

beforeEach(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-workbench-todo-'))
})

afterEach(() => {
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('todoRepository 读盘与落盘', () => {
  it('文件不存在时应返回空数组', () => {
    expect(loadTodosByDate(workspace, '2026-12-16')).toEqual([])
  })

  it('saveTodosByDate 应建 todos 目录并按 2 空格缩进 + 换行写盘', () => {
    const list: TodoItem[] = [
      makeTodo('a'),
      makeTodo('b', { text: '第二条', done: true, completedAt: localIso(2026, 12, 16, 9, 5) })
    ]
    saveTodosByDate(workspace, '2026-12-16', list)

    expect(fs.existsSync(todosDirOf())).toBe(true)
    const raw = fs.readFileSync(todoFileOf('2026-12-16'), 'utf-8')
    expect(raw).toBe(`${JSON.stringify(list, null, 2)}\n`)
    expect(loadTodosByDate(workspace, '2026-12-16')).toEqual(list)
  })

  it('addTodo 应 trim 文本、落盘完整字段并返回新数组', () => {
    const first = addTodo(workspace, '2026-12-16', '  写周报  ')
    expect(first).not.toBeNull()
    expect(first).toHaveLength(1)

    const item = first![0]
    expect(item.id).toMatch(/^t_[a-z0-9]+_[a-z0-9]{1,4}$/)
    expect(item.text).toBe('写周报')
    expect(item.done).toBe(false)
    expect(item.completedAt).toBeNull()
    expect(item.updatedAt).toBe(item.createdAt)
    expect(Number.isNaN(Date.parse(item.createdAt))).toBe(false)

    const onDisk = JSON.parse(fs.readFileSync(todoFileOf('2026-12-16'), 'utf-8')) as TodoItem[]
    expect(onDisk).toEqual(first)
    expect(Object.keys(onDisk[0]).sort()).toEqual(
      ['completedAt', 'createdAt', 'done', 'id', 'text', 'updatedAt'].sort()
    )

    const second = addTodo(workspace, '2026-12-16', '第二条')!
    expect(second).toHaveLength(2)
    expect(second[0]).toEqual(item)
    expect(second[1].id).not.toBe(item.id)
    // 原返回值不被后续操作改写（返回新数组）
    expect(first).toHaveLength(1)
  })

  it('addTodo 文本为空或纯空白时应返回 null 且不落盘', () => {
    expect(addTodo(workspace, '2026-12-16', '')).toBeNull()
    expect(addTodo(workspace, '2026-12-16', '   \t\n ')).toBeNull()
    expect(fs.existsSync(todoFileOf('2026-12-16'))).toBe(false)
  })

  it('toggleTodo 勾选写入 completedAt、取消清为 null，并同步落盘', () => {
    const created = addTodo(workspace, '2026-12-16', '买菜')!
    const id = created[0].id

    const doneList = toggleTodo(workspace, '2026-12-16', id, true)
    expect(doneList).toHaveLength(1)
    const doneItem = doneList[0]
    expect(doneItem.done).toBe(true)
    expect(doneItem.completedAt).not.toBeNull()
    expect(Number.isNaN(Date.parse(doneItem.completedAt!))).toBe(false)
    expect(doneItem.updatedAt).toBe(doneItem.completedAt)
    expect(doneItem.createdAt).toBe(created[0].createdAt)
    expect(loadTodosByDate(workspace, '2026-12-16')[0]).toEqual(doneItem)

    const undoneList = toggleTodo(workspace, '2026-12-16', id, false)
    expect(undoneList[0].done).toBe(false)
    expect(undoneList[0].completedAt).toBeNull()
    expect(undoneList[0].updatedAt).not.toBeNull()
    expect(Number.isNaN(Date.parse(undoneList[0].updatedAt))).toBe(false)
    expect(loadTodosByDate(workspace, '2026-12-16')[0]).toEqual(undoneList[0])
  })

  it('toggleTodo 不应改动其他待办', () => {
    const list = addTodo(workspace, '2026-12-16', '第一条')!
    addTodo(workspace, '2026-12-16', '第二条')
    const before = loadTodosByDate(workspace, '2026-12-16')

    const next = toggleTodo(workspace, '2026-12-16', list[0].id, true)
    expect(next).toHaveLength(2)
    expect(next[1]).toEqual(before[1])
  })

  it('removeTodo 应按 id 删除并返回新数组、同步落盘', () => {
    addTodo(workspace, '2026-12-16', '第一条')
    addTodo(workspace, '2026-12-16', '第二条')
    const before = loadTodosByDate(workspace, '2026-12-16')

    const next = removeTodo(workspace, '2026-12-16', before[0].id)
    expect(next).toHaveLength(1)
    expect(next[0]).toEqual(before[1])
    expect(loadTodosByDate(workspace, '2026-12-16')).toEqual(next)

    const emptied = removeTodo(workspace, '2026-12-16', next[0].id)
    expect(emptied).toEqual([])
    expect(loadTodosByDate(workspace, '2026-12-16')).toEqual([])
  })

  it('updateTodoText 只修改未完成待办文本并落盘，空白/已完成不改', () => {
    const first = addTodo(workspace, '2026-12-16', '旧文本')!
    const item = first[0]
    const updated = updateTodoText(workspace, '2026-12-16', item.id, '  新文本  ')
    expect(updated[0].text).toBe('新文本')
    expect(updated[0].done).toBe(false)
    expect(loadTodosByDate(workspace, '2026-12-16')[0].text).toBe('新文本')

    const unchanged = updateTodoText(workspace, '2026-12-16', item.id, '   ')
    expect(unchanged[0].text).toBe('新文本')

    toggleTodo(workspace, '2026-12-16', item.id, true)
    const afterDoneEdit = updateTodoText(workspace, '2026-12-16', item.id, '完成后再改')
    expect(afterDoneEdit[0].text).toBe('新文本')
  })

  it('updateTodoResult 只修改已完成待办的结果、trim 落盘，空文本清除', () => {
    const created = addTodo(workspace, '2026-12-16', '给信用卡打电话')!
    const id = created[0].id
    const beforeDone = updateTodoResult(workspace, '2026-12-16', id, '未完成时不能写')
    expect(beforeDone[0].result).toBeUndefined()

    toggleTodo(workspace, '2026-12-16', id, true)
    const saved = updateTodoResult(workspace, '2026-12-16', id, '  带身份证去网点办理  ')
    expect(saved).toHaveLength(1)
    expect(saved[0].result).toBe('带身份证去网点办理')
    expect(saved[0].text).toBe('给信用卡打电话')
    expect(saved[0].done).toBe(true)
    expect(loadTodosByDate(workspace, '2026-12-16')[0].result).toBe('带身份证去网点办理')

    const edited = updateTodoResult(workspace, '2026-12-16', id, '线上补充材料即可')
    expect(edited[0].result).toBe('线上补充材料即可')

    const cleared = updateTodoResult(workspace, '2026-12-16', id, '   ')
    expect(cleared[0].result).toBe('')
    expect(loadTodosByDate(workspace, '2026-12-16')[0].result).toBe('')
  })

  it('updateTodoResult 不改动其他待办、未完成项和未知 id', () => {
    const first = addTodo(workspace, '2026-12-16', '第一条')!
    const second = addTodo(workspace, '2026-12-16', '第二条')!
    const firstId = first[0].id
    const secondId = second[1].id
    toggleTodo(workspace, '2026-12-16', firstId, true)
    const before = loadTodosByDate(workspace, '2026-12-16')

    const next = updateTodoResult(workspace, '2026-12-16', firstId, '处理完成')
    expect(next.find((item) => item.id === secondId)).toEqual(before[1])
    expect(next.find((item) => item.id === secondId)?.result).toBeUndefined()

    const undoneEdit = updateTodoResult(workspace, '2026-12-16', secondId, '未完成不能写')
    expect(undoneEdit.find((item) => item.id === secondId)?.result).toBeUndefined()

    const missingEdit = updateTodoResult(workspace, '2026-12-16', 'missing-id', '不存在')
    expect(missingEdit).toEqual(undoneEdit)

    // 取消完成不丢已记录的结果，重新勾选后仍保留
    toggleTodo(workspace, '2026-12-16', firstId, false)
    expect(loadTodosByDate(workspace, '2026-12-16').find((item) => item.id === firstId)?.result).toBe('处理完成')
    toggleTodo(workspace, '2026-12-16', firstId, true)
    expect(loadTodosByDate(workspace, '2026-12-16').find((item) => item.id === firstId)?.result).toBe('处理完成')
  })

  it('updateTodoResult 结果未变化时不改写 updatedAt 也不落盘', () => {
    const created = addTodo(workspace, '2026-12-16', '打电话')!
    const id = created[0].id
    toggleTodo(workspace, '2026-12-16', id, true)
    const saved = updateTodoResult(workspace, '2026-12-16', id, '已经确认')
    const services = (globalThis as any).window.services
    const writeSpy = vi.spyOn(services, 'writeFile')
    try {
      const same = updateTodoResult(workspace, '2026-12-16', id, '  已经确认  ')
      expect(same).toEqual(saved)
      expect(writeSpy).not.toHaveBeenCalled()
    } finally {
      writeSpy.mockRestore()
    }
  })

  it('listTodoDates 目录不存在时应安全返回空数组', () => {
    expect(listTodoDates(workspace)).toEqual([])
    expect(listTodoDates('')).toEqual([])
  })

  it('listTodoDates 应只取 YYYY-MM-DD.json 文件并升序返回', () => {
    saveTodosByDate(workspace, '2026-12-16', [makeTodo('a')])
    saveTodosByDate(workspace, '2026-12-15', [makeTodo('b')])
    saveTodosByDate(workspace, '2027-01-02', [makeTodo('c')])

    // 噪声：非日期文件名、非 json、非补零日期、带前缀、同名目录
    fs.writeFileSync(path.join(todosDirOf(), 'notes.txt'), 'x', 'utf-8')
    fs.writeFileSync(path.join(todosDirOf(), 'foo.json'), '{}', 'utf-8')
    fs.writeFileSync(path.join(todosDirOf(), '2026-1-1.json'), '[]', 'utf-8')
    fs.writeFileSync(path.join(todosDirOf(), 'x2026-12-18.json'), '[]', 'utf-8')
    fs.mkdirSync(path.join(todosDirOf(), '2026-12-17.json'), { recursive: true })

    expect(listTodoDates(workspace)).toEqual(['2026-12-15', '2026-12-16', '2027-01-02'])
  })

  it('listTodoDates 在 readDir 抛错时应兜底返回空数组', () => {
    saveTodosByDate(workspace, '2026-12-16', [makeTodo('a')])
    const services = (globalThis as any).window.services
    const originalReadDir = services.readDir
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    services.readDir = () => {
      throw new Error('services 调不通')
    }
    try {
      expect(listTodoDates(workspace)).toEqual([])
    } finally {
      services.readDir = originalReadDir
      warnSpy.mockRestore()
    }
  })

  it('坏 JSON 或非数组内容应 warn 并返回空数组，且不覆盖磁盘原文件', () => {
    fs.mkdirSync(todosDirOf(), { recursive: true })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const brokenRaw = '{broken json'
      fs.writeFileSync(todoFileOf('2026-12-16'), brokenRaw, 'utf-8')
      expect(loadTodosByDate(workspace, '2026-12-16')).toEqual([])
      expect(fs.readFileSync(todoFileOf('2026-12-16'), 'utf-8')).toBe(brokenRaw)
      expect(warnSpy).toHaveBeenCalled()

      const objectRaw = JSON.stringify({ list: [] }, null, 2)
      fs.writeFileSync(todoFileOf('2026-12-17'), objectRaw, 'utf-8')
      expect(loadTodosByDate(workspace, '2026-12-17')).toEqual([])
      expect(fs.readFileSync(todoFileOf('2026-12-17'), 'utf-8')).toBe(objectRaw)
    } finally {
      warnSpy.mockRestore()
    }
  })
})

describe('todoRepository 日期纯函数（本地时区）', () => {
  it('formatLocalDate 与 parseLocalDate 应往返一致', () => {
    const dates = ['2026-12-16', '2026-01-01', '2026-12-31', '2027-02-28', '2028-02-29']
    dates.forEach((date) => {
      const parsed = parseLocalDate(date)
      expect(parsed.getHours()).toBe(0)
      expect(parsed.getMinutes()).toBe(0)
      expect(parsed.getSeconds()).toBe(0)
      expect(parsed.getMilliseconds()).toBe(0)
      expect(formatLocalDate(parsed)).toBe(date)
    })

    const parsed = parseLocalDate('2026-12-16')
    expect(parsed.getFullYear()).toBe(2026)
    expect(parsed.getMonth()).toBe(11)
    expect(parsed.getDate()).toBe(16)
  })

  it('formatLocalDate 应按本地日期取天，不受 UTC 影响', () => {
    expect(formatLocalDate(new Date(2026, 11, 16, 0, 30))).toBe('2026-12-16')
    expect(formatLocalDate(new Date(2026, 11, 15, 23, 59))).toBe('2026-12-15')
    expect(formatLocalDate(new Date(2026, 0, 5, 12, 0))).toBe('2026-01-05')
  })

  it('addDays 应跨月跨年正确', () => {
    expect(addDays('2026-12-16', 1)).toBe('2026-12-17')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('getWeekRange 应返回周一到周日（2026-12-16 周三 → 12-14..12-20）', () => {
    expect(getWeekRange('2026-12-16')).toEqual({ start: '2026-12-14', end: '2026-12-20' })
    // 周一 / 周日都落在同一周
    expect(getWeekRange('2026-12-14')).toEqual({ start: '2026-12-14', end: '2026-12-20' })
    expect(getWeekRange('2026-12-20')).toEqual({ start: '2026-12-14', end: '2026-12-20' })
    // 跨月
    expect(getWeekRange('2026-11-30')).toEqual({ start: '2026-11-30', end: '2026-12-06' })
    // 跨年
    expect(getWeekRange('2027-01-01')).toEqual({ start: '2026-12-28', end: '2027-01-03' })
  })

  it('getMonthRange 与 enumerateDates 应给出整月日期', () => {
    expect(getMonthRange('2026-12-16')).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(getMonthRange('2026-02-01')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(getMonthRange('2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' })

    const december = enumerateDates('2026-12-01', '2026-12-31')
    expect(december).toHaveLength(31)
    expect(december[0]).toBe('2026-12-01')
    expect(december[30]).toBe('2026-12-31')

    const february = enumerateDates('2026-02-01', '2026-02-28')
    expect(february).toHaveLength(28)
    expect(february[27]).toBe('2026-02-28')

    const leapFebruary = enumerateDates('2028-02-01', '2028-02-29')
    expect(leapFebruary).toHaveLength(29)
    expect(leapFebruary[28]).toBe('2028-02-29')

    expect(enumerateDates('2026-12-16', '2026-12-16')).toEqual(['2026-12-16'])
  })

  it('formatDateLabel 应输出本地月日与短周名', () => {
    expect(formatDateLabel('2026-12-16')).toBe('12月16日 周三')
    expect(formatDateLabel('2026-12-14')).toBe('12月14日 周一')
    expect(formatDateLabel('2027-01-01')).toBe('1月1日 周五')
  })

  it('formatTime 应输出本地 HH:mm', () => {
    expect(formatTime(new Date(2026, 11, 16, 9, 5).toISOString())).toBe('09:05')
    expect(formatTime(new Date(2026, 11, 16, 23, 59).toISOString())).toBe('23:59')
    expect(formatTime(new Date(2026, 11, 16, 0, 0).toISOString())).toBe('00:00')
    expect(formatTime('')).toBe('')
    expect(formatTime('not-a-date')).toBe('')
  })
})
