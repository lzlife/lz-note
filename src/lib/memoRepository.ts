import { getMemosDir } from './workspacePaths'

const MEMO_FILE_PATTERN = /^\d{4}-\d{2}-\d{2}\.md$/;
const MEMO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function getServices() {
  return typeof window === 'undefined' ? undefined : window.services
}

function getMemoFilePath(workspace: string, date: string): string {
  return window.services.joinPath(getMemosDir(workspace), `${date}.md`)
}

/** 读取某天便签内容；文件不存在 / 读失败返回 '' */
export function loadMemo(workspace: string, date: string): string {
  const services = getServices()
  if (!workspace || !date || !services) {
    return ''
  }
  const filePath = getMemoFilePath(workspace, date)
  try {
    if (!services.exists(filePath)) {
      return ''
    }
    return services.readFile(filePath) || ''
  } catch (error) {
    console.warn(`读取便签文件失败：${filePath}`, error)
    return ''
  }
}

/** 写入某天便签内容（原样 UTF-8，不 trim） */
export function saveMemo(workspace: string, date: string, content: string): void {
  const services = getServices()
  if (!workspace || !date || !services) {
    return
  }
  const memosDir = getMemosDir(workspace)
  services.mkdir(memosDir)
  services.writeFile(services.joinPath(memosDir, `${date}.md`), content)
}

/** 删除某天便签文件；文件不存在、日期非法或删除失败返回 false */
export function deleteMemo(workspace: string, date: string): boolean {
  const services = getServices();
  if (!workspace || !date || !services || !MEMO_DATE_PATTERN.test(date)) {
    return false;
  }
  const filePath = getMemoFilePath(workspace, date);
  try {
    if (!services.exists(filePath)) {
      return false;
    }
    services.unlink(filePath);
    return true;
  } catch (error) {
    console.warn(`删除便签文件失败：${filePath}`, error);
    return false;
  }
}

/** 列出已存在的便签日期文件（YYYY-MM-DD，升序）；目录不存在/不可读时返回 [] */
export function listMemoDates(workspace: string): string[] {
  const services = getServices()
  if (!workspace || !services) {
    return []
  }
  const memosDir = getMemosDir(workspace)
  let entries: any[] = []
  try {
    if (!services.exists(memosDir)) {
      return []
    }
    entries = services.readDir(memosDir) || []
  } catch (error) {
    console.warn(`读取便签目录失败：${memosDir}`, error)
    return []
  }
  return entries
    .filter((entry) => entry && !entry.isDirectory && MEMO_FILE_PATTERN.test(entry.name))
    .map((entry) => String(entry.name).replace(/\.md$/, ''))
    .sort()
}

/** 统计有内容（trim 后非空）的便签篇数；逐个读取，单个文件出错跳过 */
export function countMemos(workspace: string): number {
  const services = getServices()
  if (!workspace || !services) {
    return 0
  }
  const memosDir = getMemosDir(workspace)
  let entries: any[] = []
  try {
    if (!services.exists(memosDir)) {
      return 0
    }
    entries = services.readDir(memosDir) || []
  } catch (error) {
    console.warn(`读取便签目录失败：${memosDir}`, error)
    return 0
  }
  let count = 0
  for (const entry of entries) {
    if (!entry || entry.isDirectory || !MEMO_FILE_PATTERN.test(entry.name)) {
      continue
    }
    try {
      const content = services.readFile(services.joinPath(memosDir, entry.name)) || ''
      if (content.trim().length > 0) {
        count++
      }
    } catch (error) {
      console.warn(`读取便签文件失败：${entry.path || entry.name}`, error)
    }
  }
  return count
}
