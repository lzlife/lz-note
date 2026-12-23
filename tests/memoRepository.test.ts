import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { countMemos, deleteMemo, listMemoDates, loadMemo, saveMemo } from '@/lib/memoRepository'

// mini window.services：按 public/preload/services.js 的同步 fs 契约用 node fs 实现
function buildTree(dirPath: string): any[] {
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((dirent) => !dirent.name.startsWith('.git'))
    .map((dirent) => {
      const fullPath = path.join(dirPath, dirent.name)
      const stat = fs.statSync(fullPath)
      return {
        name: dirent.name,
        path: fullPath,
        isDirectory: dirent.isDirectory(),
        mtimeMs: stat.mtimeMs,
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
    unlink: (filePath: string) => {
      fs.unlinkSync(filePath)
      return true
    },
    readDir: (dirPath: string) => buildTree(dirPath),
    joinPath: (...paths: string[]) => path.join(...paths),
    basename: (targetPath: string) => path.basename(targetPath)
  }
}

const originalWindow = (globalThis as any).window
let workspace = ''

function memosDirOf(): string {
  return path.join(workspace, 'memos')
}

function memoFileOf(date: string): string {
  return path.join(memosDirOf(), `${date}.md`)
}

beforeAll(() => {
  ;(globalThis as any).window = { services: createMiniServices() }
})

afterAll(() => {
  if (originalWindow === undefined) {
    delete (globalThis as any).window
  } else {
    ;(globalThis as any).window = originalWindow
  }
})

beforeEach(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-workbench-memo-'))
})

afterEach(() => {
  fs.rmSync(workspace, { recursive: true, force: true })
})

describe('memoRepository 读写', () => {
  it('便签文件不存在时应返回空字符串', () => {
    expect(loadMemo(workspace, '2026-12-17')).toBe('')
    // memos 目录本身不存在
    expect(fs.existsSync(memosDirOf())).toBe(false)
  })

  it('saveMemo 应建 memos 目录并按 UTF-8 原样落盘，loadMemo 能读回', () => {
    const content = '# 今天的便签\n\n- 一行“中文引号”\n- 缩进与空行保留\n\n'
    saveMemo(workspace, '2026-12-17', content)

    expect(fs.existsSync(memosDirOf())).toBe(true)
    expect(fs.readFileSync(memoFileOf('2026-12-17'), 'utf-8')).toBe(content)
    expect(loadMemo(workspace, '2026-12-17')).toBe(content)
  })

  it('saveMemo 应覆盖已有内容', () => {
    saveMemo(workspace, '2026-12-17', '旧内容')
    saveMemo(workspace, '2026-12-17', '新内容')
    expect(loadMemo(workspace, '2026-12-17')).toBe('新内容')
  })

  it('loadMemo 在读文件抛错时应 warn 并返回空字符串', () => {
    saveMemo(workspace, '2026-12-17', '有点内容')
    const services = (globalThis as any).window.services
    const originalReadFile = services.readFile
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    services.readFile = () => {
      throw new Error('services 调不通')
    }
    try {
      expect(loadMemo(workspace, '2026-12-17')).toBe('')
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      services.readFile = originalReadFile
      warnSpy.mockRestore()
    }
  })
})

describe('memoRepository deleteMemo', () => {
  it('删除存在的便签文件并返回 true，再列为空', () => {
    saveMemo(workspace, '2026-12-17', '内容')
    expect(deleteMemo(workspace, '2026-12-17')).toBe(true)
    expect(fs.existsSync(memoFileOf('2026-12-17'))).toBe(false)
    expect(listMemoDates(workspace)).toEqual([])
  })

  it('文件不存在、日期非法、workspace 为空或没有 services 时返回 false 且不抛错', () => {
    saveMemo(workspace, '2026-12-17', '内容')
    expect(deleteMemo(workspace, '2026-12-18')).toBe(false)
    expect(deleteMemo(workspace, '../2026-12-17')).toBe(false)
    expect(deleteMemo('', '2026-12-17')).toBe(false)
    expect(listMemoDates(workspace)).toEqual(['2026-12-17'])

    const backupWindow = (globalThis as any).window
    ;(globalThis as any).window = {}
    try {
      expect(deleteMemo(workspace, '2026-12-17')).toBe(false)
    } finally {
      ;(globalThis as any).window = backupWindow
    }
  })
})

describe('memoRepository listMemoDates', () => {
  it('memos 目录不存在时返回空数组', () => {
    expect(listMemoDates(workspace)).toEqual([])
  })

  it('只取日期命名的 .md 文件并升序返回，忽略噪声文件', () => {
    saveMemo(workspace, '2026-12-17', 'c')
    saveMemo(workspace, '2026-12-15', 'a')
    saveMemo(workspace, '2027-01-02', 'd')
    fs.writeFileSync(path.join(memosDirOf(), 'foo.md'), 'x', 'utf-8')
    fs.writeFileSync(path.join(memosDirOf(), '2026-1-1.md'), 'x', 'utf-8')
    fs.mkdirSync(path.join(memosDirOf(), '2026-12-16.md'), { recursive: true })

    expect(listMemoDates(workspace)).toEqual(['2026-12-15', '2026-12-17', '2027-01-02'])
  })

  it('workspace 为空 / 无 services 时安全返回空数组', () => {
    expect(listMemoDates('')).toEqual([])
    const backupWindow = (globalThis as any).window
    ;(globalThis as any).window = {}
    try {
      expect(listMemoDates(workspace)).toEqual([])
    } finally {
      ;(globalThis as any).window = backupWindow
    }
  })
})

describe('memoRepository countMemos', () => {
  it('memos 目录不存在时应返回 0', () => {
    expect(countMemos(workspace)).toBe(0)
  })

  it('只统计 trim 后非空的日期便签文件', () => {
    expect(countMemos(workspace)).toBe(0)

    saveMemo(workspace, '2026-12-15', '有内容')
    saveMemo(workspace, '2026-12-16', '')
    saveMemo(workspace, '2026-12-17', '   \n\t  ')
    saveMemo(workspace, '2026-12-18', '\n\n# 只有标题\n')

    // 噪声：非日期文件、同名目录、空日期文件不算
    fs.writeFileSync(path.join(memosDirOf(), 'scratch.md'), '不算', 'utf-8')
    fs.writeFileSync(path.join(memosDirOf(), 'foo.txt'), '不算', 'utf-8')
    fs.mkdirSync(path.join(memosDirOf(), '2026-12-19.md'), { recursive: true })

    expect(countMemos(workspace)).toBe(2)
  })

  it('单个文件读失败应跳过而不是整体失败', () => {
    saveMemo(workspace, '2026-12-15', '有内容')
    saveMemo(workspace, '2026-12-16', '也有内容')
    const services = (globalThis as any).window.services
    const originalReadFile = services.readFile
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    services.readFile = (filePath: string) => {
      if (filePath.includes('2026-12-15')) {
        throw new Error('单个文件读不了')
      }
      return originalReadFile(filePath)
    }
    try {
      expect(countMemos(workspace)).toBe(1)
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      services.readFile = originalReadFile
      warnSpy.mockRestore()
    }
  })
})

describe('memoRepository 安全守卫', () => {
  it('workspace 为空时应安全返回默认值且不写盘', () => {
    expect(loadMemo('', '2026-12-17')).toBe('')
    expect(() => saveMemo('', '2026-12-17', '内容')).not.toThrow()
    expect(countMemos('')).toBe(0)
    expect(fs.existsSync(memosDirOf())).toBe(false)
  })

  it('date 为空时应安全返回默认值且不写盘', () => {
    expect(loadMemo(workspace, '')).toBe('')
    expect(() => saveMemo(workspace, '', '内容')).not.toThrow()
    expect(deleteMemo(workspace, '')).toBe(false)
    expect(fs.existsSync(memosDirOf())).toBe(false)
  })

  it('没有 window.services 时应安全返回默认值且不写盘', () => {
    saveMemo(workspace, '2026-12-15', '已存在的内容')
    const backupWindow = (globalThis as any).window
    ;(globalThis as any).window = {}
    try {
      expect(loadMemo(workspace, '2026-12-15')).toBe('')
      expect(() => saveMemo(workspace, '2026-12-17', '内容')).not.toThrow()
      expect(countMemos(workspace)).toBe(0)
      expect(fs.existsSync(memoFileOf('2026-12-17'))).toBe(false)
    } finally {
      ;(globalThis as any).window = backupWindow
    }
  })
})
