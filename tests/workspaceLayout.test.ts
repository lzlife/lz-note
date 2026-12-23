import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ensureWorkspaceLayout, getConflictFreeMigrationDest } from '@/lib/workspaceLayout'
import { getMemosDir, getNotesDir, getSchedulesDir, getTodosDir } from '@/lib/workspacePaths'

interface MiniFileNode {
  name: string
  path: string
  isDirectory: boolean
  children: MiniFileNode[]
}

// 与 public/preload/services.js 的 buildTree 保持一致
function buildTree(dirPath: string): MiniFileNode[] | null {
  if (!fs.existsSync(dirPath)) {
    return []
  }
  if (!fs.statSync(dirPath).isDirectory()) {
    return null
  }
  return fs
    .readdirSync(dirPath)
    .filter((name) => !name.startsWith('.git'))
    .sort()
    .map((name) => {
      const fullPath = path.join(dirPath, name)
      const childStat = fs.statSync(fullPath)
      return {
        name,
        path: fullPath,
        isDirectory: childStat.isDirectory(),
        mtimeMs: childStat.mtimeMs,
        children: childStat.isDirectory() ? buildTree(fullPath) || [] : [],
      }
    })
}

// 真实临时目录上的 mini window.services（只实现本模块用到的同步 fs API）
function createMiniServices() {
  return {
    exists: (targetPath: string) => fs.existsSync(targetPath),
    mkdir: (dirPath: string) => {
      fs.mkdirSync(dirPath, { recursive: true })
      return dirPath
    },
    rename: (oldPath: string, newPath: string) => {
      fs.renameSync(oldPath, newPath)
      return newPath
    },
    readDir: (dirPath: string) => buildTree(dirPath),
    joinPath: (...paths: string[]) => path.join(...paths),
    basename: (filePath: string) => path.basename(filePath),
  }
}

const originalWindow = (globalThis as any).window
let tempRoot = ''

function installServices(): void {
  ;(globalThis as any).window = { ...(originalWindow || {}), services: createMiniServices() }
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content, 'utf-8')
}

function readFile(filePath: string): string {
  return fs.readFileSync(filePath, 'utf-8')
}

function listNames(dirPath: string): string[] {
  return fs.readdirSync(dirPath).sort()
}

beforeEach(() => {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-workbench-layout-'))
  installServices()
})

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as any).window
  } else {
    ;(globalThis as any).window = originalWindow
  }
  if (tempRoot && fs.existsSync(tempRoot)) {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
  tempRoot = ''
})

describe('workspacePaths', () => {
  it('应基于 joinPath 生成 notes / todos / memos / schedules 目录', () => {
    const workspace = path.join(tempRoot, 'ws')
    expect(getNotesDir(workspace)).toBe(path.join(workspace, 'notes'))
    expect(getTodosDir(workspace)).toBe(path.join(workspace, 'todos'))
    expect(getMemosDir(workspace)).toBe(path.join(workspace, 'memos'))
    expect(getSchedulesDir(workspace)).toBe(path.join(workspace, 'schedules'))
  })
})

describe('ensureWorkspaceLayout 首次迁移', () => {
  it('应把根下笔记、子目录、.resources 整棵搬进 notes/，并创建 todos / memos / schedules', () => {
    const workspace = path.join(tempRoot, 'ws')
    fs.mkdirSync(workspace, { recursive: true })
    writeFile(path.join(workspace, 'a.md'), 'root-a')
    writeFile(path.join(workspace, 'b.md'), 'root-b')
    writeFile(path.join(workspace, 'folder', 'c.md'), 'nested-c')
    writeFile(path.join(workspace, 'folder', 'deep', 'd.md'), 'deep-d')
    writeFile(path.join(workspace, '.resources', 'img.png'), 'png-data')
    writeFile(path.join(workspace, '.git', 'config'), 'git-config')

    const result = ensureWorkspaceLayout(workspace)

    expect(result).toEqual({ migrated: true })
    // 根下只剩 .git 与四个托管目录
    expect(listNames(workspace)).toEqual(['.git', 'memos', 'notes', 'schedules', 'todos'])
    // todos / memos / schedules 目录被创建（空目录）
    expect(fs.statSync(getTodosDir(workspace)).isDirectory()).toBe(true)
    expect(listNames(getTodosDir(workspace))).toEqual([])
    expect(fs.statSync(getMemosDir(workspace)).isDirectory()).toBe(true)
    expect(listNames(getMemosDir(workspace))).toEqual([])
    expect(fs.statSync(getSchedulesDir(workspace)).isDirectory()).toBe(true)
    expect(listNames(getSchedulesDir(workspace))).toEqual([])
    // 笔记内容与子目录结构原样迁入
    expect(readFile(path.join(workspace, 'notes', 'a.md'))).toBe('root-a')
    expect(readFile(path.join(workspace, 'notes', 'b.md'))).toBe('root-b')
    expect(readFile(path.join(workspace, 'notes', 'folder', 'c.md'))).toBe('nested-c')
    expect(readFile(path.join(workspace, 'notes', 'folder', 'deep', 'd.md'))).toBe('deep-d')
    expect(readFile(path.join(workspace, 'notes', '.resources', 'img.png'))).toBe('png-data')
    // 没有把 notes / todos / memos / schedules 自己搬进 notes/
    expect(listNames(getNotesDir(workspace))).toEqual(['.resources', 'a.md', 'b.md', 'folder'])
    // .git 没被动过
    expect(readFile(path.join(workspace, '.git', 'config'))).toBe('git-config')
  })

  it('第二次调用应幂等且返回 migrated:false', () => {
    const workspace = path.join(tempRoot, 'ws')
    fs.mkdirSync(workspace, { recursive: true })
    writeFile(path.join(workspace, 'a.md'), 'root-a')

    expect(ensureWorkspaceLayout(workspace)).toEqual({ migrated: true })
    const notesSnapshot = listNames(getNotesDir(workspace))

    expect(ensureWorkspaceLayout(workspace)).toEqual({ migrated: false })
    expect(listNames(workspace)).toEqual(['memos', 'notes', 'schedules', 'todos'])
    expect(listNames(getNotesDir(workspace))).toEqual(notesSnapshot)
    expect(readFile(path.join(workspace, 'notes', 'a.md'))).toBe('root-a')
  })

  it('notes 已存在时不应重复迁移，根下的新文件留在原地', () => {
    const workspace = path.join(tempRoot, 'ws')
    writeFile(path.join(workspace, 'notes', 'old.md'), 'already-inside')
    writeFile(path.join(workspace, 'new.md'), 'stay-at-root')
    writeFile(path.join(workspace, 'todos', '2026-12-16.json'), '[]')

    const result = ensureWorkspaceLayout(workspace)

    expect(result).toEqual({ migrated: false })
    expect(listNames(getNotesDir(workspace))).toEqual(['old.md'])
    expect(readFile(path.join(workspace, 'notes', 'old.md'))).toBe('already-inside')
    expect(listNames(workspace)).toEqual(['memos', 'new.md', 'notes', 'schedules', 'todos'])
    expect(readFile(path.join(workspace, 'new.md'))).toBe('stay-at-root')
    expect(readFile(path.join(workspace, 'todos', '2026-12-16.json'))).toBe('[]')
  })

  it('根下已有 memos / schedules 目录时首次迁移不应把它们搬进 notes/', () => {
    const workspace = path.join(tempRoot, 'ws')
    writeFile(path.join(workspace, 'a.md'), 'root-a')
    writeFile(path.join(workspace, 'memos', '2026-12-16.md'), '旧便签')
    writeFile(path.join(workspace, 'schedules', '2026-12-16.json'), '[]')

    const result = ensureWorkspaceLayout(workspace)

    expect(result).toEqual({ migrated: true })
    expect(listNames(workspace)).toEqual(['memos', 'notes', 'schedules', 'todos'])
    // notes/ 里只有被搬进来的笔记，没有 memos / schedules 目录
    expect(listNames(getNotesDir(workspace))).toEqual(['a.md'])
    // memos / schedules 的内容原样留在根下
    expect(readFile(path.join(workspace, 'memos', '2026-12-16.md'))).toBe('旧便签')
    expect(readFile(path.join(workspace, 'schedules', '2026-12-16.json'))).toBe('[]')
  })

  it('空根目录时应返回 migrated:false 但创建 notes / todos / memos / schedules', () => {
    const workspace = path.join(tempRoot, 'empty-ws')
    fs.mkdirSync(workspace, { recursive: true })

    const result = ensureWorkspaceLayout(workspace)

    expect(result).toEqual({ migrated: false })
    expect(listNames(workspace)).toEqual(['memos', 'notes', 'schedules', 'todos'])
  })
})

describe('ensureWorkspaceLayout 安全守卫', () => {
  it('workspace 为空时应安全返回 migrated:false', () => {
    expect(ensureWorkspaceLayout('')).toEqual({ migrated: false })
  })

  it('没有 window.services 时应安全返回 migrated:false', () => {
    const workspace = path.join(tempRoot, 'ws')
    fs.mkdirSync(workspace, { recursive: true })
    writeFile(path.join(workspace, 'a.md'), 'root-a')
    ;(globalThis as any).window = {}

    expect(ensureWorkspaceLayout(workspace)).toEqual({ migrated: false })
    expect(listNames(workspace)).toEqual(['a.md'])
  })
})

describe('getConflictFreeMigrationDest 同名冲突后缀', () => {
  it('应循环追加 (2)、(3) 且不把点开头的目录名当扩展名', () => {
    const destDir = path.join(tempRoot, 'notes')
    writeFile(path.join(destDir, 'a.md'), 'old-a')
    writeFile(path.join(destDir, 'a(2).md'), 'old-a2')
    writeFile(path.join(destDir, '.resources', 'img.png'), 'old-img')
    writeFile(path.join(destDir, 'README'), 'old-readme')

    // 已存在 a.md、a(2).md → 轮到 a(3).md
    expect(getConflictFreeMigrationDest(destDir, 'a.md')).toBe(path.join(destDir, 'a(3).md'))
    // `.resources` 整体当名称，不是扩展名
    expect(getConflictFreeMigrationDest(destDir, '.resources')).toBe(
      path.join(destDir, '.resources(2)')
    )
    // 无后缀文件不补 .md
    expect(getConflictFreeMigrationDest(destDir, 'README')).toBe(path.join(destDir, 'README(2)'))
    // 目标不存在时直接用原名称
    expect(getConflictFreeMigrationDest(destDir, 'fresh.md')).toBe(path.join(destDir, 'fresh.md'))
    // 只生成路径，不覆盖已有内容
    expect(readFile(path.join(destDir, 'a.md'))).toBe('old-a')
    expect(readFile(path.join(destDir, '.resources', 'img.png'))).toBe('old-img')
  })
})
