export const NOTES_DIR_NAME = 'notes'
export const TODOS_DIR_NAME = 'todos'
export const MEMOS_DIR_NAME = 'memos'
export const SCHEDULES_DIR_NAME = 'schedules'

export function getNotesDir(workspace: string): string {
  return window.services.joinPath(workspace, NOTES_DIR_NAME)
}

export function getTodosDir(workspace: string): string {
  return window.services.joinPath(workspace, TODOS_DIR_NAME)
}

export function getMemosDir(workspace: string): string {
  return window.services.joinPath(workspace, MEMOS_DIR_NAME)
}

export function getSchedulesDir(workspace: string): string {
  return window.services.joinPath(workspace, SCHEDULES_DIR_NAME)
}
