import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  collectDueReminders,
  collectOccurrences,
  createSchedule,
  expandOccurrences,
  formatRepeatLabel,
  getOccurrenceStatus,
  getRepeatOptions,
  getScheduleDate,
  listScheduleDates,
  loadAllSchedules,
  loadSchedulesByDate,
  removeSchedule,
  saveSchedulesByDate,
  updateSchedule
} from '@/lib/scheduleRepository'
import type {
  ScheduleDraft,
  ScheduleItem,
  ScheduleRecord,
  ScheduleRepeat
} from '@/lib/scheduleRepository'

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

/** 本地时刻 → ISO 字符串 */
function localIso(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0
): string {
  return new Date(year, month - 1, day, hour, minute, second, ms).toISOString()
}

function makeItem(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 's_seed_1',
    title: '日程',
    startAt: localIso(2026, 12, 17, 9, 0),
    endAt: localIso(2026, 12, 17, 10, 0),
    allDay: false,
    repeat: 'none',
    remindBefore: null,
    note: '',
    createdAt: localIso(2026, 12, 15, 8, 0),
    updatedAt: localIso(2026, 12, 15, 8, 0),
    ...overrides
  }
}

function makeRecord(item: ScheduleItem, fileDate?: string): ScheduleRecord {
  return { fileDate: fileDate ?? getScheduleDate(item.startAt) ?? '2026-12-17', item }
}

function makeDraft(overrides: Partial<ScheduleDraft> = {}): ScheduleDraft {
  return {
    title: '周会',
    startAt: localIso(2026, 12, 17, 9, 0),
    endAt: localIso(2026, 12, 17, 10, 0),
    allDay: false,
    repeat: 'none',
    remindBefore: null,
    note: '',
    ...overrides
  }
}

let workspace = ''

function schedulesDirOf(): string {
  return path.join(workspace, 'schedules')
}

function scheduleFileOf(date: string): string {
  return path.join(schedulesDirOf(), `${date}.json`)
}

beforeAll(() => {
  ;(globalThis as any).window = { services: createMiniServices() }
})

afterAll(() => {
  delete (globalThis as any).window
})

beforeEach(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-workbench-schedule-'))
})

afterEach(() => {
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('scheduleRepository 读盘与落盘', () => {
  it('文件不存在时 loadSchedulesByDate 返回空数组', () => {
    expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual([])
  })

  it('saveSchedulesByDate 会建 schedules 目录并按 2 空格缩进 + 换行写盘', () => {
    const list = [makeItem({ id: 's_a' }), makeItem({ id: 's_b', title: '第二条', repeat: 'daily' })]
    saveSchedulesByDate(workspace, '2026-12-17', list)

    expect(fs.existsSync(schedulesDirOf())).toBe(true)
    const raw = fs.readFileSync(scheduleFileOf('2026-12-17'), 'utf-8')
    expect(raw).toBe(`${JSON.stringify(list, null, 2)}\n`)
    expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual(list)
  })

  it('坏 JSON 或非数组内容应 warn 并返回空数组，且不覆盖磁盘原文件', () => {
    fs.mkdirSync(schedulesDirOf(), { recursive: true })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const brokenRaw = '{broken json'
      fs.writeFileSync(scheduleFileOf('2026-12-17'), brokenRaw, 'utf-8')
      expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual([])
      expect(fs.readFileSync(scheduleFileOf('2026-12-17'), 'utf-8')).toBe(brokenRaw)
      expect(warnSpy).toHaveBeenCalled()

      const objectRaw = JSON.stringify({ list: [] }, null, 2)
      fs.writeFileSync(scheduleFileOf('2026-12-18'), objectRaw, 'utf-8')
      expect(loadSchedulesByDate(workspace, '2026-12-18')).toEqual([])
      expect(fs.readFileSync(scheduleFileOf('2026-12-18'), 'utf-8')).toBe(objectRaw)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('workspace 为空或 services 缺失时应安全 no-op / 返回空', () => {
    expect(loadSchedulesByDate('', '2026-12-17')).toEqual([])
    expect(() => saveSchedulesByDate('', '2026-12-17', [makeItem()])).not.toThrow()
    expect(createSchedule('', makeDraft())).toBeNull()
    expect(updateSchedule('', makeRecord(makeItem()), makeDraft())).toBeNull()
    expect(listScheduleDates('')).toEqual([])
    expect(loadAllSchedules('')).toEqual([])

    const original = (globalThis as any).window.services
    try {
      ;(globalThis as any).window.services = undefined
      expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual([])
      expect(listScheduleDates(workspace)).toEqual([])
      expect(loadAllSchedules(workspace)).toEqual([])
      expect(() => saveSchedulesByDate(workspace, '2026-12-17', [makeItem()])).not.toThrow()
    } finally {
      ;(globalThis as any).window.services = original
    }
  })
})

describe('scheduleRepository CRUD', () => {
  it('createSchedule 落盘到 startAt 本地日期对应文件，字段 / id / 时间戳正确', () => {
    const draft = makeDraft({ title: '周会', repeat: 'weekly', remindBefore: 15, note: '带电脑' })
    const item = createSchedule(workspace, draft)
    expect(item).not.toBeNull()

    expect(item!.id).toMatch(/^s_[a-z0-9]+_[a-z0-9]{1,4}$/)
    expect(item!.title).toBe('周会')
    expect(item!.startAt).toBe(draft.startAt)
    expect(item!.endAt).toBe(draft.endAt)
    expect(item!.allDay).toBe(false)
    expect(item!.repeat).toBe('weekly')
    expect(item!.remindBefore).toBe(15)
    expect(item!.note).toBe('带电脑')
    expect(item!.createdAt).toBe(item!.updatedAt)
    expect(Number.isNaN(Date.parse(item!.createdAt))).toBe(false)

    // 归属日 = startAt 的本地日
    expect(fs.existsSync(scheduleFileOf('2026-12-17'))).toBe(true)
    const onDisk = JSON.parse(fs.readFileSync(scheduleFileOf('2026-12-17'), 'utf-8')) as ScheduleItem[]
    expect(onDisk).toEqual([item])
    expect(Object.keys(onDisk[0]).sort()).toEqual(
      [
        'allDay',
        'createdAt',
        'endAt',
        'id',
        'note',
        'remindBefore',
        'repeat',
        'startAt',
        'title',
        'updatedAt'
      ].sort()
    )
  })

  it('createSchedule 追加到已有文件末尾，深夜日程仍归属本地日', () => {
    const first = createSchedule(workspace, makeDraft({ title: '早会' }))!
    const lateNight = createSchedule(
      workspace,
      makeDraft({
        title: '深夜值班',
        startAt: localIso(2026, 12, 17, 23, 30),
        endAt: localIso(2026, 12, 18, 0, 30)
      })
    )!
    expect(lateNight.id).not.toBe(first.id)

    const list = loadSchedulesByDate(workspace, '2026-12-17')
    expect(list.map((entry) => entry.title)).toEqual(['早会', '深夜值班'])
    expect(loadSchedulesByDate(workspace, '2026-12-18')).toEqual([])
  })

  it('createSchedule 对非法 startAt 返回 null 且不落盘', () => {
    expect(createSchedule(workspace, makeDraft({ startAt: 'not-a-date' }))).toBeNull()
    expect(fs.existsSync(schedulesDirOf())).toBe(false)
  })

  it('updateSchedule 同一天时原地替换，保留 id / createdAt，刷新 updatedAt', () => {
    const created = createSchedule(workspace, makeDraft({ title: '周会' }))!
    const other = createSchedule(
      workspace,
      makeDraft({
        title: '午饭',
        startAt: localIso(2026, 12, 17, 12, 0),
        endAt: localIso(2026, 12, 17, 13, 0)
      })
    )!

    const updated = updateSchedule(
      workspace,
      { fileDate: '2026-12-17', item: created },
      makeDraft({
        title: '周会（改）',
        startAt: localIso(2026, 12, 17, 9, 30),
        endAt: localIso(2026, 12, 17, 11, 0),
        repeat: 'monthly',
        remindBefore: 30,
        note: '换会议室'
      })
    )!

    expect(updated.id).toBe(created.id)
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).not.toBe(created.updatedAt)
    expect(Number.isNaN(Date.parse(updated.updatedAt))).toBe(false)
    expect(updated.title).toBe('周会（改）')
    expect(updated.startAt).toBe(localIso(2026, 12, 17, 9, 30))
    expect(updated.repeat).toBe('monthly')
    expect(updated.remindBefore).toBe(30)
    expect(updated.note).toBe('换会议室')

    // 原地替换：顺序不变、条数不变、别的日程没被动过
    const list = loadSchedulesByDate(workspace, '2026-12-17')
    expect(list).toHaveLength(2)
    expect(list[0]).toEqual(updated)
    expect(list[1]).toEqual(other)
    expect(loadSchedulesByDate(workspace, '2026-12-18')).toEqual([])
  })

  it('updateSchedule 换天后从旧文件移除并写入新文件', () => {
    saveSchedulesByDate(workspace, '2026-12-17', [
      makeItem({ id: 's_keep', title: '保留' }),
      makeItem({ id: 's_move', title: '要搬走', startAt: localIso(2026, 12, 17, 15, 0), endAt: localIso(2026, 12, 17, 16, 0) })
    ])
    saveSchedulesByDate(workspace, '2026-12-20', [makeItem({ id: 's_target', title: '目标日已有' })])

    const original: ScheduleRecord = {
      fileDate: '2026-12-17',
      item: loadSchedulesByDate(workspace, '2026-12-17')[1]
    }
    const updated = updateSchedule(
      workspace,
      original,
      makeDraft({
        title: '搬到了 20 号',
        startAt: localIso(2026, 12, 20, 15, 0),
        endAt: localIso(2026, 12, 20, 16, 0)
      })
    )!

    expect(updated.id).toBe('s_move')
    expect(updated.createdAt).toBe(original.item.createdAt)

    const oldList = loadSchedulesByDate(workspace, '2026-12-17')
    expect(oldList.map((item) => item.id)).toEqual(['s_keep'])

    const newList = loadSchedulesByDate(workspace, '2026-12-20')
    expect(newList.map((item) => item.id)).toEqual(['s_target', 's_move'])
    expect(newList[1]).toEqual(updated)
  })

  it('updateSchedule 换天后旧文件为空时只留下空列表', () => {
    const created = createSchedule(workspace, makeDraft({ title: '只有一条' }))!
    const updated = updateSchedule(
      workspace,
      { fileDate: '2026-12-17', item: created },
      makeDraft({
        title: '换到明天',
        startAt: localIso(2026, 12, 18, 9, 0),
        endAt: localIso(2026, 12, 18, 10, 0)
      })
    )!

    expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual([])
    expect(loadSchedulesByDate(workspace, '2026-12-18')).toEqual([updated])
  })

  it('removeSchedule 按 id 移除并写回', () => {
    saveSchedulesByDate(workspace, '2026-12-17', [
      makeItem({ id: 's_a' }),
      makeItem({ id: 's_b', title: '第二条' })
    ])

    const next = removeSchedule(workspace, '2026-12-17', 's_a')
    expect(next.map((item) => item.id)).toEqual(['s_b'])
    expect(loadSchedulesByDate(workspace, '2026-12-17').map((item) => item.id)).toEqual(['s_b'])

    const emptied = removeSchedule(workspace, '2026-12-17', 's_b')
    expect(emptied).toEqual([])
    expect(loadSchedulesByDate(workspace, '2026-12-17')).toEqual([])
  })

  it('listScheduleDates 目录不存在时安全返回空数组', () => {
    expect(listScheduleDates(workspace)).toEqual([])
  })

  it('listScheduleDates 只取 YYYY-MM-DD.json 文件并升序返回', () => {
    saveSchedulesByDate(workspace, '2026-12-17', [makeItem()])
    saveSchedulesByDate(workspace, '2026-12-05', [makeItem()])
    saveSchedulesByDate(workspace, '2027-01-02', [makeItem()])

    // 噪声：非日期文件名、非 json、非补零日期、带前缀、同名目录
    fs.writeFileSync(path.join(schedulesDirOf(), 'notes.txt'), 'x', 'utf-8')
    fs.writeFileSync(path.join(schedulesDirOf(), 'foo.json'), '{}', 'utf-8')
    fs.writeFileSync(path.join(schedulesDirOf(), '2026-1-1.json'), '[]', 'utf-8')
    fs.writeFileSync(path.join(schedulesDirOf(), 'x2026-12-18.json'), '[]', 'utf-8')
    fs.mkdirSync(path.join(schedulesDirOf(), '2026-12-19.json'), { recursive: true })

    expect(listScheduleDates(workspace)).toEqual(['2026-12-05', '2026-12-17', '2027-01-02'])
  })

  it('listScheduleDates 在 readDir 抛错时兜底返回空数组', () => {
    saveSchedulesByDate(workspace, '2026-12-17', [makeItem()])
    const services = (globalThis as any).window.services
    const originalReadDir = services.readDir
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    services.readDir = () => {
      throw new Error('services 调不通')
    }
    try {
      expect(listScheduleDates(workspace)).toEqual([])
    } finally {
      services.readDir = originalReadDir
      warnSpy.mockRestore()
    }
  })

  it('loadAllSchedules 平铺所有日程并带 fileDate，跳过空列表与坏文件', () => {
    saveSchedulesByDate(workspace, '2026-12-17', [makeItem({ id: 's_a' })])
    saveSchedulesByDate(workspace, '2026-12-18', [])
    saveSchedulesByDate(workspace, '2026-12-19', [
      makeItem({ id: 's_b' }),
      makeItem({ id: 's_c', title: '第三条' })
    ])
    fs.writeFileSync(scheduleFileOf('2026-12-20'), '{broken', 'utf-8')

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const records = loadAllSchedules(workspace)
      expect(records.map((record) => `${record.fileDate}:${record.item.id}`)).toEqual([
        '2026-12-17:s_a',
        '2026-12-19:s_b',
        '2026-12-19:s_c'
      ])
      expect(records[0].item.id).toBe('s_a')
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('getScheduleDate 取 startAt 的本地日，非法值返回 null', () => {
    expect(getScheduleDate(localIso(2026, 12, 17, 23, 30))).toBe('2026-12-17')
    expect(getScheduleDate(localIso(2026, 12, 17, 0, 0))).toBe('2026-12-17')
    expect(getScheduleDate('')).toBeNull()
    expect(getScheduleDate('not-a-date')).toBeNull()
  })
})

describe('重复规则文案', () => {
  it('getRepeatOptions 按 2026-12-17（周四）生成图二文案', () => {
    const options = getRepeatOptions('2026-12-17')
    expect(options.map((option) => option.value)).toEqual([
      'none',
      'daily',
      'weekday',
      'weekly',
      'monthly',
      'yearly'
    ])
    expect(options.map((option) => option.label)).toEqual([
      '不重复',
      '每天',
      '每个工作日',
      '每周四',
      '每月 17 日',
      '每年 12月17日'
    ])
  })

  it('formatRepeatLabel 随开始日期变化（周日 / 跨年）', () => {
    expect(formatRepeatLabel('weekly', '2027-01-03')).toBe('每周日')
    expect(formatRepeatLabel('weekly', '2026-12-21')).toBe('每周一')
    expect(formatRepeatLabel('monthly', '2027-01-03')).toBe('每月 3 日')
    expect(formatRepeatLabel('yearly', '2027-01-03')).toBe('每年 1月3日')
    expect(formatRepeatLabel('none', '2027-01-03')).toBe('不重复')
    expect(formatRepeatLabel('daily', '2027-01-03')).toBe('每天')
    expect(formatRepeatLabel('weekday', '2027-01-03')).toBe('每个工作日')
    // 非法日期不抛错
    expect(formatRepeatLabel('none', 'bad-date')).toBe('不重复')
  })
})

describe('expandOccurrences 重复展开', () => {
  it('none 只在原开始日出现，范围外返回空', () => {
    const record = makeRecord(makeItem({ startAt: localIso(2026, 12, 17, 9, 0), endAt: localIso(2026, 12, 17, 10, 0) }))

    const hit = expandOccurrences(record, '2026-12-16', '2026-12-18')
    expect(hit).toHaveLength(1)
    expect(hit[0].date).toBe('2026-12-17')
    expect(hit[0].fileDate).toBe('2026-12-17')
    expect(hit[0].startAt.getTime()).toBe(new Date(2026, 11, 17, 9, 0).getTime())
    expect(hit[0].endAt.getTime()).toBe(new Date(2026, 11, 17, 10, 0).getTime())
    expect(hit[0].item.id).toBe(record.item.id)

    expect(expandOccurrences(record, '2026-12-18', '2026-12-20')).toEqual([])
    expect(expandOccurrences(record, '2026-12-01', '2026-12-16')).toEqual([])
  })

  it('daily 在范围内每天一次，且不早于原开始日', () => {
    const record = makeRecord(makeItem({ repeat: 'daily' }))

    const dates = expandOccurrences(record, '2026-12-17', '2026-12-20').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])

    // 范围起点早于原开始日：不从原开始日之前补出来
    const clipped = expandOccurrences(record, '2026-12-10', '2026-12-18')
    expect(clipped.map((occ) => occ.date)).toEqual([
      '2026-12-17',
      '2026-12-18'
    ])

    // 时刻沿用原开始时刻
    clipped.forEach((occ) => {
      expect(occ.startAt.getHours()).toBe(9)
      expect(occ.startAt.getMinutes()).toBe(0)
    })
  })

  it('weekday 只落在周一~周五', () => {
    // 2026-12-17 周四 → 12-19 周六 / 12-20 周日 跳过
    const record = makeRecord(makeItem({ repeat: 'weekday' }))
    const dates = expandOccurrences(record, '2026-12-17', '2026-12-23').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'])
  })

  it('weekly 每 7 天一次并跨年', () => {
    const record = makeRecord(makeItem({ repeat: 'weekly' }))
    const dates = expandOccurrences(record, '2026-12-17', '2027-01-08').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-17', '2026-12-24', '2026-12-31', '2027-01-07'])
  })

  it('monthly 按同「日」号，31 号在没有 31 号的月份跳过', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'monthly',
        startAt: localIso(2026, 12, 31, 9, 0),
        endAt: localIso(2026, 12, 31, 10, 0)
      }),
      '2026-12-31'
    )
    const dates = expandOccurrences(record, '2026-12-01', '2027-04-30').map((occ) => occ.date)
    // 2027-02 只有 28 天，跳过
    expect(dates).toEqual(['2026-12-31', '2027-01-31', '2027-03-31'])
  })

  it('monthly 跨年范围从范围起点所在月开始，不早于原开始日', () => {
    const record = makeRecord(makeItem({ repeat: 'monthly' }))
    const dates = expandOccurrences(record, '2026-11-01', '2027-02-28').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-17', '2027-01-17', '2027-02-17'])
  })

  it('yearly 同月同日，2 月 29 日只在闰年出现', () => {
    const leap = makeRecord(
      makeItem({
        repeat: 'yearly',
        startAt: localIso(2028, 2, 29, 8, 0),
        endAt: localIso(2028, 2, 29, 9, 0)
      }),
      '2028-02-29'
    )
    const dates = expandOccurrences(leap, '2028-01-01', '2033-12-31').map((occ) => occ.date)
    expect(dates).toEqual(['2028-02-29', '2032-02-29'])

    const yearly = makeRecord(makeItem({ repeat: 'yearly' }))
    expect(expandOccurrences(yearly, '2026-12-17', '2028-12-17').map((occ) => occ.date)).toEqual([
      '2026-12-17',
      '2027-12-17',
      '2028-12-17'
    ])
  })

  it('跨月跨年范围的 daily 正确逐日展开', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'daily',
        startAt: localIso(2026, 12, 30, 9, 0),
        endAt: localIso(2026, 12, 30, 10, 0)
      }),
      '2026-12-30'
    )
    const dates = expandOccurrences(record, '2026-12-30', '2027-01-02').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })

  it('duration 每次保留（含跨零点）', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'daily',
        startAt: localIso(2026, 12, 17, 23, 30),
        endAt: localIso(2026, 12, 18, 0, 30)
      })
    )
    const occurrences = expandOccurrences(record, '2026-12-18', '2026-12-19')
    expect(occurrences).toHaveLength(2)

    const first = occurrences[0]
    expect(first.date).toBe('2026-12-18')
    expect(first.startAt.getTime()).toBe(new Date(2026, 11, 18, 23, 30).getTime())
    expect(first.endAt.getTime()).toBe(new Date(2026, 11, 19, 0, 30).getTime())
    expect(first.endAt.getTime() - first.startAt.getTime()).toBe(60 * 60 * 1000)

    occurrences.forEach((occ) => {
      expect(occ.endAt.getTime() - occ.startAt.getTime()).toBe(60 * 60 * 1000)
    })
  })

  it('全天日程按天展开，保留 00:00 ~ 23:59:59.999 与 allDay 标记', () => {
    const record = makeRecord(
      makeItem({
        allDay: true,
        repeat: 'daily',
        startAt: localIso(2026, 12, 17, 0, 0),
        endAt: localIso(2026, 12, 17, 23, 59, 59, 999)
      })
    )
    const occurrences = expandOccurrences(record, '2026-12-17', '2026-12-19')
    expect(occurrences.map((occ) => occ.date)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19'])
    occurrences.forEach((occ) => {
      expect(occ.item.allDay).toBe(true)
      expect(occ.startAt.getHours()).toBe(0)
      expect(occ.startAt.getMinutes()).toBe(0)
      expect(occ.endAt.getHours()).toBe(23)
      expect(occ.endAt.getMinutes()).toBe(59)
      expect(occ.endAt.getMilliseconds()).toBe(999)
    })
  })

  it('非法 / 反向范围、非法 startAt 返回空数组', () => {
    const record = makeRecord(makeItem({ repeat: 'daily' }))
    expect(expandOccurrences(record, '2026-12-20', '2026-12-10')).toEqual([])
    expect(expandOccurrences(record, 'not-a-date', '2026-12-10')).toEqual([])
    expect(expandOccurrences(record, '', '')).toEqual([])
    expect(expandOccurrences(record, '2026-02-31', '2026-03-05')).toEqual([])

    const broken = makeRecord(makeItem({ startAt: 'not-a-date', endAt: 'not-a-date' }), '2026-12-17')
    expect(expandOccurrences(broken, '2026-12-17', '2026-12-20')).toEqual([])
  })

  it('超长范围有循环保护上限（daily 101 年只产出 5000 条）', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'daily',
        startAt: localIso(2000, 1, 1, 9, 0),
        endAt: localIso(2000, 1, 1, 10, 0)
      }),
      '2000-01-01'
    )
    const occurrences = expandOccurrences(record, '2000-01-01', '2100-12-31')
    expect(occurrences).toHaveLength(5000)
    expect(occurrences[0].date).toBe('2000-01-01')
  })

  it('从很久以前的重复日程在窄范围里也能高效定位', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'daily',
        startAt: localIso(2000, 1, 1, 9, 0),
        endAt: localIso(2000, 1, 1, 10, 0)
      }),
      '2000-01-01'
    )
    const dates = expandOccurrences(record, '2026-12-17', '2026-12-19').map((occ) => occ.date)
    expect(dates).toEqual(['2026-12-17', '2026-12-18', '2026-12-19'])
  })
})

describe('collectOccurrences 汇总排序', () => {
  it('平铺多条日程后按 startAt 升序，同时间按标题稳定排序', () => {
    const records: ScheduleRecord[] = [
      makeRecord(makeItem({ id: 's_b', title: 'B 日程', repeat: 'daily' })),
      makeRecord(
        makeItem({
          id: 's_a',
          title: 'A 日程',
          startAt: localIso(2026, 12, 17, 9, 0),
          endAt: localIso(2026, 12, 17, 9, 30)
        })
      ),
      makeRecord(
        makeItem({
          id: 's_c',
          title: 'C 日程',
          startAt: localIso(2026, 12, 17, 8, 0),
          endAt: localIso(2026, 12, 17, 8, 30)
        })
      )
    ]

    const occurrences = collectOccurrences(records, '2026-12-17', '2026-12-18')
    expect(occurrences).toHaveLength(4)
    expect(occurrences.map((occ) => `${occ.date} ${occ.item.title}`)).toEqual([
      '2026-12-17 C 日程',
      '2026-12-17 A 日程',
      '2026-12-17 B 日程',
      '2026-12-18 B 日程'
    ])
    // 升序校验
    for (let i = 1; i < occurrences.length; i++) {
      expect(occurrences[i].startAt.getTime()).toBeGreaterThanOrEqual(occurrences[i - 1].startAt.getTime())
    }
  })

  it('空记录或非法范围返回空数组', () => {
    expect(collectOccurrences([], '2026-12-17', '2026-12-18')).toEqual([])
    const records = [makeRecord(makeItem({ repeat: 'daily' }))]
    expect(collectOccurrences(records, '2026-12-18', '2026-12-17')).toEqual([])
  })
})

describe('collectDueReminders', () => {
  const remindAt = (year: number, month: number, day: number, hour: number, minute: number) =>
    new Date(year, month - 1, day, hour, minute).getTime()

  it('remindBefore 为 null 的日程跳过', () => {
    const record = makeRecord(makeItem({ remindBefore: null }))
    const startMs = new Date(2026, 11, 17, 9, 0).getTime()
    expect(collectDueReminders([record], startMs - 60000, startMs + 60000)).toEqual([])
  })

  it('提前 15 分钟：提醒时间落在 (windowStart, windowEnd]', () => {
    const record = makeRecord(makeItem({ remindBefore: 15 }))
    // 09:00 开始、提前 15 分钟 → 08:45 提醒
    const due = remindAt(2026, 12, 17, 8, 45)

    const hit = collectDueReminders([record], due - 1, due)
    expect(hit).toHaveLength(1)
    expect(hit[0].remindAtMs).toBe(due)
    expect(hit[0].occurrence.date).toBe('2026-12-17')
    expect(hit[0].occurrence.startAt.getHours()).toBe(9)
    expect(hit[0].occurrence.item.id).toBe(record.item.id)

    // 起点不含（== windowStart 不算命中）
    expect(collectDueReminders([record], due, due + 10000)).toEqual([])
    // 终点不含（提醒时间落在窗口之后）
    expect(collectDueReminders([record], due - 10000, due - 1)).toEqual([])
  })

  it('开始时提醒（remindBefore = 0）在 startAt 命中', () => {
    const record = makeRecord(makeItem({ remindBefore: 0 }))
    const startMs = new Date(2026, 11, 17, 9, 0).getTime()

    expect(collectDueReminders([record], startMs - 1000, startMs)).toHaveLength(1)
    expect(collectDueReminders([record], startMs - 1000, startMs - 1)).toEqual([])
    expect(collectDueReminders([record], startMs, startMs + 1000)).toEqual([])
  })

  it('提前 1 天（1440 分钟）在次日日程的前一天命中', () => {
    const record = makeRecord(
      makeItem({
        startAt: localIso(2026, 12, 18, 10, 0),
        endAt: localIso(2026, 12, 18, 11, 0),
        remindBefore: 1440
      })
    )
    const due = remindAt(2026, 12, 17, 10, 0)

    const hit = collectDueReminders([record], due - 1, due)
    expect(hit).toHaveLength(1)
    expect(hit[0].occurrence.date).toBe('2026-12-18')
    expect(hit[0].remindAtMs).toBe(due)
  })

  it('全天日程「当天 09:00」（remindBefore = -540）在当天 09:00 命中', () => {
    const record = makeRecord(
      makeItem({
        allDay: true,
        startAt: localIso(2026, 12, 17, 0, 0),
        endAt: localIso(2026, 12, 17, 23, 59, 59, 999),
        remindBefore: -540
      })
    )
    const due = remindAt(2026, 12, 17, 9, 0)

    const hit = collectDueReminders([record], due - 1, due)
    expect(hit).toHaveLength(1)
    expect(hit[0].remindAtMs).toBe(due)
    expect(hit[0].occurrence.date).toBe('2026-12-17')
  })

  it('全天日程「前一天 09:00」（remindBefore = 900）在前一天 09:00 命中', () => {
    const record = makeRecord(
      makeItem({
        allDay: true,
        startAt: localIso(2026, 12, 17, 0, 0),
        endAt: localIso(2026, 12, 17, 23, 59, 59, 999),
        remindBefore: 900
      })
    )
    const due = remindAt(2026, 12, 16, 9, 0)

    const hit = collectDueReminders([record], due - 1, due)
    expect(hit).toHaveLength(1)
    expect(hit[0].remindAtMs).toBe(due)
    expect(hit[0].occurrence.date).toBe('2026-12-17')
  })

  it('重复日程从很久以前开始也能命中当日提醒', () => {
    const record = makeRecord(
      makeItem({
        repeat: 'daily',
        startAt: localIso(2000, 1, 1, 10, 0),
        endAt: localIso(2000, 1, 1, 11, 0),
        remindBefore: 15
      }),
      '2000-01-01'
    )
    const due = remindAt(2026, 12, 17, 9, 45)

    const hit = collectDueReminders([record], due - 1, due)
    expect(hit).toHaveLength(1)
    expect(hit[0].occurrence.date).toBe('2026-12-17')
    expect(hit[0].occurrence.startAt.getHours()).toBe(10)
  })

  it('跨日窗口能同时命中两天的提醒，并按 remindAt 升序', () => {
    const records: ScheduleRecord[] = [
      makeRecord(
        makeItem({
          id: 's_late',
          title: '深夜',
          startAt: localIso(2026, 12, 17, 23, 55),
          endAt: localIso(2026, 12, 18, 0, 0),
          remindBefore: 0
        })
      ),
      makeRecord(
        makeItem({
          id: 's_early',
          title: '凌晨',
          startAt: localIso(2026, 12, 18, 0, 5),
          endAt: localIso(2026, 12, 18, 0, 30),
          remindBefore: 0
        })
      ),
      makeRecord(
        makeItem({
          id: 's_out',
          title: '窗口外',
          startAt: localIso(2026, 12, 18, 0, 30),
          endAt: localIso(2026, 12, 18, 1, 0),
          remindBefore: 0
        })
      )
    ]

    const hits = collectDueReminders(
      records,
      new Date(2026, 11, 17, 23, 50).getTime(),
      new Date(2026, 11, 18, 0, 10).getTime()
    )
    expect(hits.map((hit) => hit.occurrence.item.title)).toEqual(['深夜', '凌晨'])
    expect(hits[0].remindAtMs).toBeLessThan(hits[1].remindAtMs)
    expect(hits.map((hit) => hit.occurrence.date)).toEqual(['2026-12-17', '2026-12-18'])
  })

  it('多条日程命中时按 remindAt 升序（不同提前量穿插）', () => {
    const records: ScheduleRecord[] = [
      makeRecord(
        makeItem({
          id: 's_1030',
          title: '十点半',
          startAt: localIso(2026, 12, 17, 10, 30),
          endAt: localIso(2026, 12, 17, 11, 0),
          remindBefore: 30
        })
      ),
      makeRecord(
        makeItem({
          id: 's_1000',
          title: '十点',
          startAt: localIso(2026, 12, 17, 10, 0),
          endAt: localIso(2026, 12, 17, 10, 30),
          remindBefore: 0
        })
      ),
      makeRecord(
        makeItem({
          id: 's_1100',
          title: '十一点',
          startAt: localIso(2026, 12, 17, 11, 0),
          endAt: localIso(2026, 12, 17, 11, 30),
          remindBefore: 60
        })
      )
    ]

    const hits = collectDueReminders(
      records,
      new Date(2026, 11, 17, 9, 59).getTime(),
      new Date(2026, 11, 17, 10, 0).getTime()
    )
    expect(hits.map((hit) => hit.occurrence.item.title)).toEqual(['十点半', '十点', '十一点'])
    hits.forEach((hit) => expect(hit.remindAtMs).toBe(new Date(2026, 11, 17, 10, 0).getTime()))
  })

  it('空记录、反向窗口返回空数组', () => {
    const record = makeRecord(makeItem({ remindBefore: 15 }))
    expect(collectDueReminders([], 0, 1000)).toEqual([])
    expect(collectDueReminders([record], 1000, 1000)).toEqual([])
    expect(collectDueReminders([record], 2000, 1000)).toEqual([])
  })
})

describe('getOccurrenceStatus', () => {
  it('按时间给出未开始 / 进行中 / 已结束', () => {
    const [occ] = expandOccurrences(
      makeRecord(makeItem({ startAt: localIso(2026, 12, 17, 9, 0), endAt: localIso(2026, 12, 17, 10, 0) })),
      '2026-12-17',
      '2026-12-17'
    )

    expect(getOccurrenceStatus(occ, new Date(2026, 11, 17, 8, 0))).toEqual({
      status: 'upcoming',
      label: '未开始',
      minutesLeft: null
    })
    expect(getOccurrenceStatus(occ, new Date(2026, 11, 17, 9, 20))).toEqual({
      status: 'ongoing',
      label: '进行中 · 还剩 40 分钟',
      minutesLeft: 40
    })
    expect(getOccurrenceStatus(occ, new Date(2026, 11, 17, 10, 1))).toEqual({
      status: 'ended',
      label: '已结束',
      minutesLeft: null
    })
  })
})

// 确保 ScheduleRepeat 类型在测试里被用到（枚举值全覆盖）
describe('ScheduleRepeat 取值', () => {
  it('六种重复规则都能展开', () => {
    const repeats: ScheduleRepeat[] = ['none', 'daily', 'weekday', 'weekly', 'monthly', 'yearly']
    repeats.forEach((repeat) => {
      const record = makeRecord(makeItem({ repeat }))
      const occurrences = expandOccurrences(record, '2026-12-17', '2026-12-17')
      expect(occurrences).toHaveLength(1)
      expect(occurrences[0].date).toBe('2026-12-17')
    })
  })
})
