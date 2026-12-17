# lz-workbench → 个人工作台 改造计划（2026-12-16）

> 状态：待实施。本文件给新会话执行用，自包含。现状基于 2026-12-16 的代码（HEAD `127417d`），动手前先自己读一遍相关文件核实。
>
> 一句话：把笔记插件改成工作台——**默认首页**（时钟 + 日期点开月历看某天待办 + 待办/笔记卡片）、**待办页**；笔记迁到 `notes/`，待办放 `todos/`；现有 git 整目录同步原样复用。

## 1. 已确认口径（老李）

- 首页是默认视图：显示时钟和日期；**点日期弹出日期控件（月历），选中某一天就查看/操作这天的待办**（日程）。
- 首页下方卡片：**待办**、**笔记**，点击分别进待办页 / 现在的笔记页。
- 待办按「归属日」记录（一天一个 JSON 文件；默认今天，在某天视图里添加就落那一天）；每条记 `createdAt`、`completedAt`；要有「本周完成」「本月完成」查看类别。
- 不做周报功能、不做提醒；笔记继续 markdown（Vditor 现成的）。
- 目录：`notes/` 放笔记（侧栏根目录改读它，现有笔记连 `.resources` 一起迁进去），`todos/` 放待办（**就叫 `todos`，不是隐藏目录 `.todos`**）。工作区根下只剩 `.git`、`notes/`、`todos/`。
- 数据存本地文件 + 现有 git 同步，不引服务器/静态站。
- **不引入新依赖**；月历手写。
- 改完**不 commit**，留给老李审阅；只跑相关 vitest，别自行 commit/build 弹窗验证。代码/文案里的引号用中文引号“”。

## 2. 现状速查

- 技术栈：React 19 + Vite 6 + TS + Tailwind v4 + Zustand + Vditor，ESM（`"type": "module"`），`@/` → `src/`。shadcn/ui 组件只有 `ui/{button,context-menu,dialog,dropdown-menu,input,radio-group,resizable,scroll-area,sonner}`，**没有 popover/checkbox/calendar**。图标用 `lucide-react`。
- 命令：`npm run dev`（5173，ZTools dev 模式加载）、`npm run build`（`tsc && vite build`）、`npm run test`（`vitest run`，目前只有 `src/lib/gitSync.test.ts`）。无 lint/typecheck 脚本，手动 typecheck：`node node_modules/typescript/bin/tsc --noEmit --project tsconfig.json`。
- 宿主 API：`window.services`（fs + git）和 `window.ztools` 由 `public/preload/services.js`（CJS，`public/preload/package.json` 默认 CJS）注入；类型声明在 `src/env.d.ts`。`services.readDir/path` 等全是**同步** fs。`getWorkspace()` 默认 `Documents/ZToolsWorkbench`（旧 `Documents/ZToolsNotes` 自动迁移）。
- 工作区解析（`src/App.tsx`）：`readStorageValue('localWorkspacePath') || window.services.getWorkspace()`，`setWorkspace(workspace)` → `refreshFileTree()`（debounce 80ms，`window.services.readDir(workspace)`）→ 读 git 配置 → 已配置且策略非 `manual_only` 时跑启动同步：先 `runGitSync({precheckOnly:true})`，`requiresDecision` 则 `setPendingSyncPreviewReport(...)` 并 return（由 EditorTopBar 的确认 Dialog 弹）；否则正式 `runGitSync`。`window.services && window.ztools` 未就绪时 `setTimeout(init, 100)` 重试——**注意：此时 App 已经在渲染，新页面组件必须能在 `workspace === ''` / 无 services 时安全渲染**。
- Store：`src/store/useNoteStore.ts`——`workspace / fileTree / activeFile / fileContent / isSidebarOpen / isSettingsOpen / gitStatus / pendingSyncPreviewReport / fileTreeFilter ...`，`refreshFileTree` 读 `workspace` 根；`setActiveFile(path, content='')`。
- `src/App.tsx` 布局：`AppErrorBoundary` 内 `Sidebar`（`isSidebarOpen` 时）+ 右列 `EditorTopBar` + `MainEditor`；全局 `SettingsDialog`、`Toaster`。
- `EditorTopBar.tsx`（563 行）：左侧侧栏开关 + 文件图标/文件名/重命名；右侧 git 同步下拉（拉取并提交/仅拉取/仅提交）+ 设置按钮 + 同步确认 Dialog（`data`/`logic` 都在这个文件里，**别动右侧和 Dialog**）。初始化里解构 `activeFile, toggleSidebar, isSidebarOpen, setSettingsOpen, gitStatus, workspace, setActiveFile, refreshFileTree, pendingSyncPreviewReport, setPendingSyncPreviewReport`。
- `Sidebar.tsx`（159 行）：根路径用 `workspace` 的地方——`handleImport` → `importMarkdownFilesToTarget(workspace)`、`handleCreateRootFile` → `createNewMarkdownFileAndStartRename(workspace, ...)`、`handleDropToRoot` → `moveFileToDirectory(sourcePath, workspace, ...)`、`InlineCreator parentPath={workspace}`。
- `MainEditor.tsx`：图片上传写到 `dirname(activeFile)/.resources/<ts>_<name>`，相对路径 `.resources/xxx` 插 markdown——只要笔记搬进 `notes/`、`.resources` 一起搬，引用就不断，**不用改**。
- `preload/services.js`：`buildTree` 过滤 `!name.startsWith('.git')`；fs 方法：`getWorkspace/readDir/readFile/writeFile/writeFileBase64/copy/mkdir/rename/unlink/rmdir/exists/joinPath/basename/dirname/extname/getLogFilePath/readLogFile`；git：`gitPrepareWorkspaceForSync/gitPull/gitAddAll/gitCommit/gitPush/gitStatus`（isomorphic-git）。
- `src/lib/gitSync.ts`：`runGitSync({ workspace, mode, config, refreshFileTree, setPhase, action, dryRun, precheckOnly, decisions })`。`decisions: { remoteMissingTrackedAction: 'keep_local' | 'apply_remote_delete', localMissingTrackedAction: 'restore_local' | 'apply_local_delete' }`。precheck 把远程 clone 到 temp depth1 比对，产生 `remoteMissingTracked` / `localMissingTracked`（按本地 index 追踪集合 vs 本地目录/远程集合算），有任一就 `requiresDecision`。`gitPull`：clone 远程到 temp，把远程文件拷进本地（**同路径内容不同保留本地**）；`apply_remote_delete` 删本地「远程已没有」的已追踪文件；`apply_local_delete` 跳过恢复「本地已没有」的远程已追踪文件；最后把 temp 的 `.git` 覆盖回 workspace。`gitAddAll` 按 statusMatrix 全部 add/remove → `gitCommit` → `gitPush`。
- 同步策略：`manual_only | pull_only | full_sync`，`loadGitSyncConfigFromStorage` 默认 `pull_only`（只在启动拉、不推；**验收同步时记得在设置里切 `full_sync` 或手动点同步**）。
- `src/lib/storage.ts`：`readStorageValue/writeStorageValue`（异步，`window.ztools.dbStorage` 优先、localStorage 兜底）。
- `src/lib/utils.ts`：`getUniquePath(dir, baseName, isDir, ignorePath?)`（注意：对文件按最后一个 `.` 拆扩展名，无后缀文件会被补 `.md`——迁移时别用它）、`getNextIndexedName`、`cn`。

## 3. 目标目录结构

```
<workspace>/
  .git/
  notes/
    ...现有笔记、子文件夹、.resources（原样迁入）
  todos/
    2026-12-16.json
```

## 4. 设计

### 4.1 路径助手 `src/lib/workspacePaths.ts`（新增）

```ts
export const NOTES_DIR_NAME = 'notes'
export const TODOS_DIR_NAME = 'todos'
export function getNotesDir(workspace: string): string { return window.services.joinPath(workspace, NOTES_DIR_NAME) }
export function getTodosDir(workspace: string): string { return window.services.joinPath(workspace, TODOS_DIR_NAME) }
```

### 4.2 布局与一次性迁移 `src/lib/workspaceLayout.ts`（新增）

```ts
export function ensureWorkspaceLayout(workspace: string): { migrated: boolean }
```

同步函数，流程：
1. `notesExisted = services.exists(notesDir)`；`services.mkdir(notesDir)`、`services.mkdir(todosDir)`。
2. 若 `!notesExisted`：枚举 `services.readDir(workspace)` 顶层项（返回 `FileNode[]`，带 `name/path/isDirectory`，`.git` 已被 buildTree 过滤）；跳过 `name === 'notes' || name === 'todos'`；其余每一项（md、子文件夹、`.resources`）move 进 `notes/`：`dest = joinPath(notesDir, item.name)`，正常不存在冲突；若存在则手工循环 `name(2)` 追加后缀（**不要用 `getUniquePath`**，会把无后缀文件补 `.md`）；`services.rename(item.path, dest)`；`moved++`。只搬一层，子目录整棵跟着 rename 走。
3. 返回 `{ migrated: !notesExisted && moved > 0 }`。幂等：notes 已存在就不再搬。

单测 `src/lib/workspaceLayout.test.ts`（mock `window.services` 用真实临时目录 + node fs 适配，或直接实现一个 mini services 对象）：首次迁移搬走根下文件/目录/`.resources` 且不搬 `.git`/`notes`/`todos`；`notes` 已存在不重复搬；`migrated` 返回值；第二次调用幂等。

### 4.3 `src/App.tsx`：启动流程 + 迁移后首次同步

`init` 改为：
1. 解析 workspace（不变）。
2. `const { migrated } = ensureWorkspaceLayout(workspace)`。
3. 迁移标记 key：`layoutMigrationPending`（storage 值 `'1'`）。`migrated === true` → `await writeStorageValue('layoutMigrationPending', '1')`。
4. `setWorkspace(workspace)`；`useTodoStore.getState().reset()`；`refreshFileTree()`。
5. git 已配置时：
   - `const migrationPending = migrated || (await readStorageValue('layoutMigrationPending')) === '1'`
   - **migrationPending**：跳过 precheckOnly 确认流程，直接跑一次
     `runGitSync({ workspace, mode:'startup', config, refreshFileTree, setPhase, decisions: { remoteMissingTrackedAction: 'keep_local', localMissingTrackedAction: 'apply_local_delete' } })`；`ok` → `await writeStorageValue('layoutMigrationPending', '')`；失败 toast 报错并**保留标记**（下次打开重试）。这一步**不管 strategy 是不是 manual_only 都要跑**（迁移只发生一次）。
     - 为什么：笔记搬家后远程还追踪着旧路径（如根 `a.md`），本地已没有 → precheck 会判成 `localMissingTracked` 弹确认框（默认选项还会把旧文件恢复回来）。`apply_local_delete` 让 pull 跳过恢复旧路径，`keep_local` 保住新路径，随后 `gitAddAll` 把「删旧路径 + 加新路径」一起提交推送，远程一步完成迁移。
   - 否则：与现在**完全一致**（`strategy==='manual_only'` return；`precheckOnly`；`requiresDecision` → `setPendingSyncPreviewReport`；正式 `runGitSync`）。
6. git 未配置时清掉/忽略标记即可。
7. 视图：`const view = useNoteStore(s => s.view)`；JSX：
   ```tsx
   {view === 'notes' && isSidebarOpen && <Sidebar />}   // 外面那层 w-64 容器也只在 notes 渲染
   <div className="flex-1 flex flex-col min-w-0 h-full relative">
     <EditorTopBar />
     {view === 'home' && <HomePage />}
     {view === 'todo' && <TodoPage />}
     {view === 'notes' && <MainEditor />}
   </div>
```
`SettingsDialog`、`Toaster` 保持全局。`view` 直接用 `useNoteStore(s => s.view)` 订阅。

### 4.4 视图切换

- `useNoteStore.ts`：加 `view: 'home' | 'todo' | 'notes'`（默认 `'home'`）和 `setView`；`refreshFileTree` 改读 `readDir(getNotesDir(workspace))`（`workspace` 为空 / services 没就绪时保持原 guard）。
- `EditorTopBar.tsx` 变成全局顶栏（**右侧同步下拉、设置按钮、确认 Dialog 一行不改**）：
  - 解构加 `view, setView`。
  - 左侧 `view === 'notes'`：现有「侧栏开关 + 文件图标/文件名/重命名」不变；再加一个 `Button variant="ghost" size="icon"` 的 `House` 图标（`title="返回首页"`，onClick `setView('home')`），放在侧栏开关的左边或右边都可。
  - `view === 'home'`：`<div className="flex items-center gap-2 px-3 text-sm font-medium"><House className="w-4 h-4 text-muted-foreground" />工作台</div>`。
  - `view === 'todo'`：`House` 图标按钮（返回首页）+ `<div className="flex items-center gap-2 text-sm font-medium"><ListTodo className="w-4 h-4 text-muted-foreground" />待办</div>`。
- `Sidebar.tsx`：`const notesDir = getNotesDir(workspace)`，四处根路径 `workspace → notesDir`：`handleImport` 的 `importMarkdownFilesToTarget`、`handleCreateRootFile` 的 `createNewMarkdownFileAndStartRename`、`handleDropToRoot` 的 `moveFileToDirectory`、`InlineCreator parentPath`。
- `SettingsDialog.tsx`：`handleSave` 里 localPath 变化分支：`setWorkspace(localPath)` 后调 `const { migrated } = ensureWorkspaceLayout(localPath)`；`migrated` 为真时 `await writeStorageValue('layoutMigrationPending', '1')` 并 toast「笔记已移至 notes 目录，下次同步时同步到远程」；再 `useTodoStore.getState().reset()`、`refreshFileTree()`。
- `public/plugin.json`：`features[0].cmds` 追加 `"工作台", "待办", "todo"`。version 升 1.3.0 可选（要升就 `package.json` + `plugin.json` 同步）。

### 4.5 待办数据层 `src/lib/todoRepository.ts`（新增）

```ts
export interface TodoItem {
  id: string
  text: string
  done: boolean
  createdAt: string        // ISO
  completedAt: string | null
  updatedAt: string
}
```

- 文件：`todos/YYYY-MM-DD.json`，内容是 `TodoItem[]`，写盘 `JSON.stringify(list, null, 2) + '\n'`。**日期一律本地时区格式化**（手工 `getFullYear/getMonth+1/getDate` 补零），不要用 `toISOString().slice(0,10)` 切天。
- 读：文件不存在 → `[]`；JSON 坏 / 不是数组 → `console.warn` 返回 `[]`（**不弹 toast、不自动覆盖磁盘**，只有用户真的改那一天时才写）。
- 写与变更（全部同步、基于 `window.services`）：
  - `loadTodosByDate(workspace, date)`、`saveTodosByDate(workspace, date, list)`（写前 `mkdir(todosDir)`）
  - `addTodo(workspace, date, text)`：`text.trim()` 为空返回 `null`；新 id `` `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}` ``；`done:false, completedAt:null, createdAt=updatedAt=now`；返回新数组
  - `toggleTodo(workspace, date, id, done)`：done=true → `completedAt=now`；done=false → `completedAt=null`；`updatedAt=now`；返回新数组
  - `removeTodo(workspace, date, id)`；返回新数组
  - `listTodoDates(workspace): string[]`：`readDir(todosDir)`（不存在返回 `[]`），过滤文件且名字匹配 `/^\d{4}-\d{2}-\d{2}\.json$/`，去 `.json`，升序
- 纯函数（同文件导出，方便测）：
  - `formatLocalDate(d: Date)`、`parseLocalDate(s)`（本地 0 点）、`addDays(s, n)`、`getWeekRange(s)`（周一起到周日）、`getMonthRange(s)`、`enumerateDates(start, end)`、`formatDateLabel(s)`（`12月16日 周三`，短周名 `['周日','周一',...]`）、`formatTime(iso)`（本地 `HH:mm`）
  - `collectCompletedInRange(todosByDate, start, end)`：按 **`completedAt` 的本地日期** 落在 `[start, end]` 收集已完成项（**可能不在文件的归属日**），按完成日期分组降序返回，元素带 `fileDate` 方便回写。
- 单测 `src/lib/todoRepository.test.ts`（mock `window.services`：临时目录 + node fs）：缺文件 `[]`、add 落盘字段、toggle 写/清 `completedAt`、remove、`listTodoDates` 过滤非日期文件/目录、坏 JSON → `[]`、`formatLocalDate/parseLocalDate` 往返、`getWeekRange`（2026-12-16 周三 → 12-14..12-20）与跨月、月范围天数、`collectCompletedInRange` 按 `completedAt` 日期而非文件日期。

### 4.6 `src/store/useTodoStore.ts`（新增，zustand）

```ts
todosByDate: Record<string, TodoItem[]>
selectedDate: string          // 默认 formatLocalDate(new Date())
setSelectedDate(date)
loadDate(date)                // 读盘写缓存
loadDates(dates: string[])
loadAllDates()                // listTodoDates 全部读
addTodo(date, text) / toggleTodo(date, id, done) / removeTodo(date, id)   // 调 repo，成功后写回缓存
reset()                       // 清空缓存，selectedDate 回今天
```
- workspace 取 `useNoteStore.getState().workspace`，为空直接 no-op。
- 缓存只为同屏共享；页面 mount / date 变化 / 切 tab 时重新 `loadDate(s)`，**磁盘是唯一真相**。
- 「本周完成 / 本月完成」用 `loadAllDates`（`completedAt` 可能落在别的日期的文件里）。

### 4.7 组件

**`src/components/todo/MonthCalendar.tsx`（新增，纯前端手写，不引依赖）**
- props：`{ value: string; onSelect: (date: string) => void; markedDates?: string[] }`。
- 内部 `viewMonth`（`'YYYY-MM'`，初始取 `value`）；头部 `2026年12月` + `ChevronLeft/ChevronRight` 切月；星期行 `一 二 三 四 五 六 日`；6×7 共 42 格（周一开始；前后月格子 muted 色、可点并切月）；今天 = 细 ring；选中 = `bg-primary text-primary-foreground`；`markedDates` 里的日期数字下方一个 4px 小圆点。全部 `<button type="button">`。
- 样式只用 Tailwind token（`bg-background/text-foreground/text-muted-foreground/border-border/bg-primary/...`），暗色主题可看，不写死颜色。

**`src/components/todo/TodoDayList.tsx`（新增，首页日程 + 待办页共用）**
- props：`{ date: string; readonly?: boolean }`，内部 `useTodoStore` 读 `todosByDate[date]`，mount/date 变时 `loadDate(date)`；`readonly` 时不显示添加行（汇总视图也可不复用它、自己渲染）。
- 行：checkbox 按钮（`w-4 h-4 rounded border`，done 时 `bg-primary border-primary` + `<Check className="w-3 h-3 text-primary-foreground"/>`）+ 文本（done 加 `line-through text-muted-foreground`）+ done 项右侧 `完成于 {formatTime(completedAt)}`（`text-xs text-muted-foreground`）+ 删除 `Trash2` 小按钮（行 `group`，`opacity-0 group-hover:opacity-100`）。
- 添加行：`Input`，placeholder「添加一条待办，回车保存」；**回车先判 `e.nativeEvent.isComposing`**（中文输入法选词回车不能误提交）；`await addTodo(date, value)` 后清空。
- 空态：「这一天还没有待办」。

**`src/components/todo/TodoPage.tsx`（新增）**
- 外层 `h-full overflow-y-auto`，内容 `mx-auto w-full max-w-[880px] px-6 py-8 flex flex-col gap-5`。`workspace` 为空时先渲染空态。
- 顶部三 tab：`待办` | `本周完成` | `本月完成`（自己写一排按钮，选中用 primary 样式）。
- 「待办」tab：
  - 范围 `日 / 周 / 月` 分段按钮 + `← / →` + 「今天」；`anchor = useTodoStore.selectedDate`（从首页进来自带那天）。`←/→` 按所选跨度 减/加 1 天/周/月；「今天」回今天；切范围不动 anchor。
  - 日期集合：日 → `[anchor]`；周 → `enumerateDates(getWeekRange(anchor))`（7 天）；月 → `getMonthRange(anchor)` 全月。`loadDates(dates)`。
  - 渲染：日视图固定渲染一组 card（空也显示，含空态和添加框）；周/月视图只渲染有内容的日期分组，**降序**（最近在上，今天那组加「今天」badge）；组头 `formatDateLabel(date)` + `已完成 x/y`，内容 `<TodoDayList date={date}/>`。
  - 月视图：`md:grid md:grid-cols-[auto_1fr] md:gap-4`，左侧 `<MonthCalendar value={anchor} onSelect={(d)=>{ setSelectedDate(d); setRange('day') }} markedDates={有 todo 的日期}/>`（点某天切到那天的日视图），右侧按天分组列表。
- 「本周完成」tab：`loadAllDates()`；范围 = **今天**的 `getWeekRange(formatLocalDate(new Date()))`；`collectCompletedInRange(todosByDate, start, end)`；按完成日期降序分组，组头 `12月16日 周三 · 完成 n 项`；每行 checked checkbox（点击 `toggleTodo(item.fileDate, id, false)` 可撤销）+ 文本 + `完成于 HH:mm`。空态「本周还没有完成的待办」。
- 「本月完成」tab：同周末月，空态「本月还没有完成的待办」。

**`src/components/todo/TodoCard.tsx`（新增，首页卡片）**
- 挂载/日期变化时加载今天所在月的全部日期数据（`loadDates(enumerateDates(monthStart, monthEnd))`，覆盖本周）；统计：今日未完成 = 今天文件里 `!done` 数；本周完成 / 本月完成 = `collectCompletedInRange` 以今天所在周/月范围的长度。
- 整卡 `<button type="button">` 点击 `setView('todo')`；`rounded-xl border border-border bg-card p-5 text-left hover:border-primary/50 hover:bg-accent/40 transition-colors`；标题 `ListTodo` + 「待办」+ 右侧 `ChevronRight`；三个数字各一组（数字 + 小标签：今日未完成 / 本周完成 / 本月完成）。

**`src/components/home/HomePage.tsx`（新增）**
- `now` state 每秒 `setInterval(1000)` 更新（卸载清理）：大时钟 `HH:mm:ss`（`text-5xl font-semibold tracking-tight tabular-nums`）。
- 日期按钮：`{y}年{m}月{d}日 星期X`（长周名 `星期日…六`）+ `CalendarDays` + `ChevronDown`；点击开关 popover（外层 `relative inline-block`，面板 `absolute left-0 top-full mt-2 z-50 rounded-lg border border-border bg-card p-3 shadow-lg`，里面 `<MonthCalendar value={selectedDate} onSelect={handleSelectDate} markedDates={todoDates} />`）。打开时监听 `mousedown` 点外面关、`Escape` 关。
- `selectedDate` 来自 useTodoStore；`handleSelectDate(d)`：`setSelectedDate(d); loadDate(d); 关 popover`。挂载时 `listTodoDates(workspace)` 取 `todoDates`（有 todo 的日期，月历圆点），数据变化后重取即可。
- 「日程」卡片（`rounded-xl border border-border bg-card p-5`）：头部左边 `formatDateLabel(selectedDate)` + 若今天加「今天」badge；右边 `未完成 x · 已完成 y`（从 `todosByDate[selectedDate]` 算）；`selectedDate !== today` 时显示「回到今天」按钮（`setSelectedDate(today); loadDate(today)`）。内容 `<TodoDayList date={selectedDate} />`。
- 下方：`<div className="grid gap-4 md:grid-cols-2"><TodoCard /><NotesCard /></div>`。
- 外层：`h-full overflow-y-auto`，内容 `mx-auto w-full max-w-[880px] px-6 py-8 flex flex-col gap-6`。`workspace` 为空时渲染空态，不调 services（宿主 preload 未就绪时 App 已在渲染）。

**`src/components/home/NotesCard.tsx`（新增，首页卡片）**
- 笔记总数：递归 `services.readDir(getNotesDir(workspace))` 数 `.md` 文件（树结构 `children`）。
- 最近打开的 3 篇：storage key `recentNotes`，JSON 数组 `[{ path, name }]`（新在前）；mount 时 `readStorageValue` 异步读；渲染时用 `services.exists(path)` 过滤失效路径。行点击 → `const content = services.exists(path) ? services.readFile(path) : ''; setActiveFile(path, content); setView('notes')`。
- 记录时机：在 `useNoteStore.setActiveFile` 里，当 `path && /\.md$/i.test(path)` 时 fire-and-forget 更新 `recentNotes`（按 path 去重 unshift 截前 3，`writeStorageValue('recentNotes', JSON.stringify(list))`）。从侧栏/首页/任何入口打开都算。
- 「新建笔记」按钮：在 `notesDir` 根生成 `新建笔记 {formatLocalDate(new Date())}.md`（父目录已有同名用 `getNextIndexedName`，再 `getUniquePath` 兜底）→ `services.writeFile(path, '')` → `setActiveFile(path, '')` → `setView('notes')`。**不要用 `createNewMarkdownFileAndStartRename`**（它派发重命名事件，此时 MainEditor 还没挂载，事件会丢）。
- 整卡可点击进 `view='notes'`：用 `div role="button"` + onClick，内部按钮/行 `e.stopPropagation()`（别在 button 里套 button）。
- 标题 `NotebookPen` + 「笔记」+ 篇数；底部一行「新建笔记」。

## 5. 改动清单

**新增**：`src/lib/workspacePaths.ts`、`src/lib/workspaceLayout.ts` + `workspaceLayout.test.ts`、`src/lib/todoRepository.ts` + `todoRepository.test.ts`、`src/store/useTodoStore.ts`、`src/components/todo/MonthCalendar.tsx`、`TodoDayList.tsx`、`TodoPage.tsx`、`TodoCard.tsx`、`src/components/home/HomePage.tsx`、`NotesCard.tsx`

**修改**：
- `src/App.tsx`：视图分支、`ensureWorkspaceLayout`、迁移后首次同步 decisions、TodoStore reset
- `src/store/useNoteStore.ts`：`view/setView`；`refreshFileTree` 读 `notes/`；`setActiveFile` 记 `recentNotes`
- `src/components/layout/Sidebar.tsx`：四处根路径 `workspace → notesDir`
- `src/components/layout/EditorTopBar.tsx`：仅左侧按 view 分支 + 首页按钮
- `src/components/layout/SettingsDialog.tsx`：改路径后 `ensureWorkspaceLayout` + reset + 提示
- `public/plugin.json`：cmds 加别名（version 可选 1.3.0）

**不动**：`public/preload/services.js`（`todos` 在根下，侧栏只读 `notes/` 不会露出来；`collectPathEntries` 只跳过 `.git`，`todos/` 照常进 git 同步；`buildTree` 不用改）、`src/lib/gitSync.ts`、`src/components/editor/MainEditor.tsx`（`.resources` 跟随 activeFile 目录）、`noteWorkspaceService.ts`、`exportManager.ts`、`noteExportService.ts`、`gitSync.test.ts`。

## 6. 验证

- 单测：`npx vitest run src/lib/todoRepository.test.ts src/lib/workspaceLayout.test.ts src/lib/gitSync.test.ts` 全绿；`node node_modules/typescript/bin/tsc --noEmit --project tsconfig.json` 无新增错误。
- 手动验收（ZTools 开发者模式 `npm run dev`）：
  1. 首次打开默认进首页；时钟走秒、日期 `2026年12月16日 星期三`。
  2. 旧笔记已迁入 `notes/`，根下只剩 `.git`、`notes`、`todos`；笔记卡片篇数对；点卡片进笔记页：侧栏是 notes 内容，图片仍显示。
  3. 点日期弹月历；选昨天 → 日程切到昨天（出现「回到今天」）；添加一条 → `todos/2026-12-15.json` 落盘，字段齐全。
  4. 勾选 → `completedAt` 写入、显示 `完成于 HH:mm`；取消 → `completedAt` 为 null。
  5. 待办卡片数字正确，点击进待办页；日/周/月切换 + 前后翻页 + 今天；月视图点日历某天切到该日日视图；本周完成/本月完成只列 `completedAt` 落在当前周/月的。
  6. 顶栏三个视图都能点同步；设置里切 `full_sync`（或手动「拉取并提交」）同步一次：提交信息含 `todos/...json` 与 `notes/...` 迁移；检查远程仓库。
  7. **迁移后第一次同步不弹「本地缺少已追踪文件」确认框**，远程旧根路径被删、`notes/` 就位。
- 边界：跨天完成（12-15 创建、12-16 勾选 → 出现在「本周完成」的 12-16 分组）；周/月视图空日期组不显示、日视图空态 + 添加框；坏 JSON 不崩；中文输入法回车不误提交；`workspace` 为空时页面不报错。

## 7. 注意

- 日期一律本地时区，周起始周一。
- 不新增依赖；图标 `lucide-react`；shadcn 没 popover/checkbox/calendar，自己写简单按钮/浮层。
- 颜色全用 Tailwind token，暗色主题要能看；代码/文案引号用中文引号“”。
- `EditorTopBar` 的同步逻辑与确认 Dialog 不要动，只改左侧 JSX 分支 + 加解构。
- `useNoteStore.workspace` 变更后 `useTodoStore.reset()`，否则缓存还是旧工作区。
- 改完不 commit；只跑相关测试。
