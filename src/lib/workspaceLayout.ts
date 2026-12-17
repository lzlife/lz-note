import {
  MEMOS_DIR_NAME,
  NOTES_DIR_NAME,
  SCHEDULES_DIR_NAME,
  TODOS_DIR_NAME,
  getMemosDir,
  getNotesDir,
  getSchedulesDir,
  getTodosDir
} from './workspacePaths'

/** 工作区根下由本应用托管的目录名，首次迁移时不会把自身搬进 notes/ */
const MANAGED_DIR_NAMES = [
  NOTES_DIR_NAME,
  TODOS_DIR_NAME,
  MEMOS_DIR_NAME,
  SCHEDULES_DIR_NAME
]

export interface EnsureWorkspaceLayoutResult {
  migrated: boolean
}

interface DirEntry {
  name: string
  path: string
  isDirectory?: boolean
}

function getServices() {
  if (typeof window === 'undefined') {
    return undefined
  }
  return window.services
}

/**
 * 拆出“基础名 + 扩展名”。只有 lastIndexOf('.') > 0 才算扩展名，
 * 这样 `.resources` 这类点开头的目录/文件会整体当作名称，不会把 `.resources` 当扩展名。
 * （不使用 getUniquePath：它会给无后缀文件补上 .md）
 */
function splitFileName(fileName: string): { base: string; ext: string } {
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex > 0) {
    return { base: fileName.slice(0, dotIndex), ext: fileName.slice(dotIndex) }
  }
  return { base: fileName, ext: '' }
}

/**
 * 迁移目标路径：目标目录里已有同名项时，循环追加 `(2)`、`(3)`… 直到不冲突；
 * 不冲突时直接用原名称。
 */
export function getConflictFreeMigrationDest(dir: string, targetName: string): string {
  const services = getServices()
  if (!services) {
    return ''
  }
  const directPath = services.joinPath(dir, targetName)
  if (!services.exists(directPath)) {
    return directPath
  }
  const { base, ext } = splitFileName(targetName)
  let counter = 2
  let candidatePath = services.joinPath(dir, `${base}(${counter})${ext}`)
  while (services.exists(candidatePath)) {
    counter++
    candidatePath = services.joinPath(dir, `${base}(${counter})${ext}`)
  }
  return candidatePath
}

/**
 * 确保工作区具备 `notes/`、`todos/`、`memos/`、`schedules/` 布局；并在首次建立 `notes/` 时
 * 把根下原有内容（笔记、子目录、`.resources` 等）整棵搬进 `notes/`。同步执行、幂等。
 */
export function ensureWorkspaceLayout(workspace: string): EnsureWorkspaceLayoutResult {
  const services = getServices()
  if (!workspace || !services) {
    return { migrated: false }
  }

  const notesDir = getNotesDir(workspace)

  const notesExisted = services.exists(notesDir)
  services.mkdir(notesDir)
  services.mkdir(getTodosDir(workspace))
  services.mkdir(getMemosDir(workspace))
  services.mkdir(getSchedulesDir(workspace))

  let moved = 0
  if (!notesExisted) {
    const entries: DirEntry[] = services.readDir(workspace) || []
    for (const item of entries) {
      // 托管目录自身不搬；.git 已由 readDir 过滤
      if (MANAGED_DIR_NAMES.includes(item.name)) {
        continue
      }
      const dest = getConflictFreeMigrationDest(notesDir, item.name)
      // 只搬一层，子目录整棵随 rename 走
      services.rename(item.path, dest)
      moved++
    }
  }

  return { migrated: !notesExisted && moved > 0 }
}
