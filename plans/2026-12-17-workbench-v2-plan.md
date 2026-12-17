# lz-workbench 工作台 v2 改版计划（2026-12-17）

> 基于 2026-12-16 已落地的工作台版本继续改（未 commit，HEAD 127417d + 工作区改动）。
> 本文件自包含，供实施代理阅读。**不 commit、不跑 build 弹窗、不新增依赖。**

## 1. 老李确认的新设计口径

1. **公共顶栏**：所有页面共用一条。左 = 面包屑（首页「工作台」；其它页「工作台 / 待办」等，点「工作台」回首页；笔记文件名不进面包屑）；右 = git 同步下拉 + 设置按钮 + 同步确认 Dialog（逻辑从现 EditorTopBar 原样搬走）。
   笔记页：公共顶栏下再保留原来的笔记页头（侧栏开关 + 文件图标/文件名/重命名），去掉 git、设置、回首页按钮（面包屑已负责）。
2. **首页**：时钟 + 日期**居中**。点日期弹出「月历 + 当天详情」浮层（图一）：左月历；右上方「M月D日 周X 今天」+ 三个 tab「日程 / 待办 / 便签」（带数量），下方是选中日期对应的内容；切换日期右侧全部跟着切。
   下面卡片：**待办整行铺满**；下一行三列 **便签、日程、笔记**。卡片头 = 左 图标+标题（**只有标题可点进内页**）+ 右 总数量 + 右箭头；卡片体不出现滚动条。
   卡片头右侧总数：待办=所有待办总条数；便签=总篇数（有内容文件数）；日程=总条数；笔记=总篇数（.md 文件数）。全站卡片固定。
3. **待办**
   - 首页卡：四个数字「今日未完成 / 今日已完成 / 今日待办 / 所有待办」+ 下面快捷添加待办输入框（回车添加今天的待办），不展示列表。「今日待办」= 今天未完成+已完成；「所有待办」= 全部日期总条数。
   - 待办页：公共头下，**日/周/月** 切换（不再有 待办/本周完成/本月完成 三 tab，不要前进后退和顶部今天按钮）。
     每个范围下是「对应日期控件 + 按钮」：日 = 选到日的日期控件 + 「今天」按钮；周 = 选周的控件 + 「本周」；月 = 选月的控件 + 「本月」。
     日模式下面有「添加待办」输入框（加到所选日期），周/月没有。
     再下面一张卡片：左「未完成」右「已完成」两栏，各自列表、各自滚动（固定高度内滚动）。周/月范围按归属日落在本周/本月的待办分到两栏。
4. **便签**（新增）：一天一个，`memos/YYYY-MM-DD.md`，Markdown / Vditor。
   - 首页卡片体 = 今天的 Vditor，直接编辑自动保存；卡片体本身不滚动，Vditor 铺满卡片体、编辑器内部自己滚。
   - 便签页：公共头 + 日期控件（选日）+「今天」按钮 + 当天便签的 Vditor（占满剩余高度，自动保存）。
   - 日期浮层的「便签」tab 也是当天便签 Vditor。
   - 便签页「也是和待办一样的交互」：按天选日期、一天一个。
5. **日程**（新增）：一天多个，`schedules/YYYY-MM-DD.json`（归属日 = 开始日期本地日）。
   - 首页卡：三数字「今日 / 本周 / 本月」的**未到时间**日程数（已到时间不计数）+ 下面「添加日程」入口。总数=所有日程条数。
   - 新建/编辑日程弹窗（图二）：标题；开始日期 + 开始时间 – 结束日期 + 结束时间；「全天」勾选；重复下拉；提醒下拉；正文 textarea。新建顶部「取消 / 添加」，编辑有「删除」。
   - 重复选项（图二，以所选开始日期生成文案）：不重复 / 每天 / 每个工作日 / 每周{周X} / 每月{日}日 / 每年{M}月{D}日。
   - 提醒选项（图三）：不提醒 / 开始时 / 提前 5 分钟 / 提前 10 分钟 / 提前 15 分钟 / 提前 30 分钟 / 提前 1 小时 / 提前 1 天 / 自定义…（自定义 = 数字 + 分钟/小时/天）。
   - **提醒必须是 Windows 系统通知**：用 `window.ztools.showNotification(body, featureName?)`（ZTools API_STATUS 标注已完全实现），不是页面 toast。ZTools 常驻后台、插件页面在后台跑时由前端定时轮询触发。限制：ZTools 完全退出期间不补发；启动时以当前时刻为基线不补发历史。
   - 日程内页：公共头 + 日/周/月视图（**内页也要周、月视图**）。日 = 时间线（如图三：左侧起止时间、竖条、标题、正文/状态「进行中 · 还剩 X 分钟」等）+「添加日程」；周 = 周一~周日 7 列按天展示；月 = 月历格子展示每天日程标题。点击日程可打开编辑弹窗（含删除）；点击某天可切到日视图。也配日期控件 + 今天/本周/本月按钮。
   - 日期浮层的「日程」tab：当天日程列表（紧凑时间线）+「添加日程」（默认日期=选中日）。
6. **笔记**
   - 首页卡：今日编辑 / 本周编辑 / 本月编辑 三个数字（按文件**修改时间 mtime**落在今天/本周/本月区间的 .md 篇数，按篇去重）。总数=所有 .md 篇数。
   - 拿 mtime 的改动：`public/preload/services.js` 的 `buildTree` 节点补 `mtimeMs: childStats.mtimeMs`；`FileNode` 类型加 `mtimeMs?: number`。不自己做编辑日志。
   - 笔记页：公共顶栏 + 原笔记页头（只剩侧栏开关、文件图标/文件名/重命名）+ MainEditor。侧栏仍读 `notes/`。
7. **日期控件**：UI 框架 base-ui 无 calendar/date-picker，项目无 react-day-picker/date-fns。**不新增依赖**，复用现有手写 `MonthCalendar` 自绘一套：
   - 日选择（点开月历选一天）
   - 周选择（点开月历选一天 → 该天所在周，显示 `M月D日 - M月D日`，点选后回调该天）
   - 月选择（点开年月面板：年切换 + 12 月网格，显示 `YYYY年M月`，回调该月任一天如 1 号或保留锚点）
   弹层用绝对定位 + 点外面/Escape 关闭，token 配色。日程弹窗里的日期也用同一套日选择控件；时间用原生 `<input type="time">` 或等价自绘。
8. **图一右下「今天 ▾」不用做**；添加待办就是加当前所选日期/今天，不做选日期那个按钮。

## 2. 目录与数据约定

```
<workspace>/
  notes/       笔记（现有）
  todos/       待办 JSON（现有）
  memos/       便签 YYYY-MM-DD.md（新）
  schedules/   日程 YYYY-MM-DD.json（新）
```

- `workspacePaths.ts` 增加 `MEMOS_DIR_NAME='memos'`、`SCHEDULES_DIR_NAME='schedules'`、`getMemosDir`、`getSchedulesDir`。
- `workspaceLayout.ensureWorkspaceLayout` 同时 mkdir 四个目录；迁移跳过名单扩为 `notes/todos/memos/schedules`（否则全新机器首次会把新建的 memos/schedules 搬进 notes）。测试补相应断言。
- `AppView = 'home' | 'todo' | 'memo' | 'schedule' | 'notes'`，默认 `'home'`。

### 便签仓库 `src/lib/memoRepository.ts`
- `loadMemo(workspace, date): string`（缺失/读失败→''，读失败 console.warn）
- `saveMemo(workspace, date, content): void`（mkdir memosDir + writeFile，UTF-8）
- `listMemoDates(workspace): string[]`（`memos/` 下匹配 `YYYY-MM-DD.md` 的文件日期升序）
- `countMemos(workspace): number`（有内容 `trim().length > 0` 的便签篇数；逐个读内容，容错）
- 单测 `memoRepository.test.ts`（临时目录 + node fs mini window.services）。

### 日程仓库 `src/lib/scheduleRepository.ts`
```ts
export type ScheduleRepeat = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly'
export interface ScheduleItem {
  id: string; title: string; startAt: string; endAt: string; allDay: boolean
  repeat: ScheduleRepeat; remindBefore: number | null; note: string
  createdAt: string; updatedAt: string
}
export interface ScheduleDraft { title: string; startAt: string; endAt: string; allDay: boolean; repeat: ScheduleRepeat; remindBefore: number | null; note: string }
export interface ScheduleRecord { fileDate: string; item: ScheduleItem }
export interface ScheduleOccurrence { fileDate: string; item: ScheduleItem; date: string; startAt: Date; endAt: Date }
```
- 文件 `schedules/YYYY-MM-DD.json`，归属日 = `formatLocalDate(new Date(startAt))`（本地）；JSON `ScheduleItem[]`，坏数据 warn→[] 不覆盖。
- CRUD：`loadSchedulesByDate` / `saveSchedulesByDate` / `createSchedule(ws, draft): ScheduleItem` / `updateSchedule(ws, original: ScheduleRecord, draft): ScheduleItem`（开始日期换天则从旧文件移到新文件）/ `removeSchedule(ws, fileDate, id)` / `listScheduleDates(ws)` / `loadAllSchedules(ws): ScheduleRecord[]`。
- 重复规则（全部锚定开始日期/时间，duration=endAt-startAt 保留）：
  - none 仅开始日；daily 每天；weekday 周一~周五；weekly 每周同星期；monthly 每月同「日」号（该月无此日则跳过）；yearly 每年同月同日。
  - `getRepeatOptions(startDate: string): { value: ScheduleRepeat; label: string }[]`（按图二文案：不重复/每天/每个工作日/每周X/每月D日/每年M月D日）
  - `formatRepeatLabel(repeat, startDate): string`
  - `expandOccurrences(record, startDate, endDate): ScheduleOccurrence[]`（包含端点；高效地从范围起点算起，别从很久以前逐日空走；设上限保护）
  - `collectOccurrences(records, startDate, endDate): ScheduleOccurrence[]` 按 startAt 升序
  - `isOccurrenceUpcoming(occ, now): boolean`：定时日程 = `startAt > now`；全天日程 = 结束日期的本地日 >= 今天（当天全天算未到/进行中）。
  - `collectDueReminders(records, windowStartMs, windowEndMs): Array<{ occurrence: ScheduleOccurrence; remindAtMs: number }>`：`remindBefore === null` 跳过；remindAt = startAt - remindBefore*60000；命中 `(windowStartMs, windowEndMs]` 返回。
  - 状态辅助 `getOccurrenceStatus(occ, now)` 可放组件里（未开始 / 进行中·还剩 X 分钟 / 已结束）。
- 单测 `scheduleRepository.test.ts`：CRUD/跨日移动/坏 JSON/list 过滤；各重复规则跨月跨年、monthly 31 日跳过、yearly 闰年；occurrences 范围与排序；upcoming；collectDueReminders 窗口边界与提前 1 天。

### `src/store/useScheduleStore.ts`
仿 `useTodoStore`：`schedulesByDate: Record<string, ScheduleItem[]>`、`loadDate/loadDates/loadAllDates`、`createSchedule(draft)`、`updateSchedule(original, draft)`、`removeSchedule(fileDate, id)`、`reset()`。workspace 为空 no-op；写后更新缓存（跨日编辑重载新旧两天）。磁盘唯一真相。

### 提醒 `src/hooks/useScheduleReminders.ts`
- `export function useScheduleReminders(): void`；在 App 根调用一次。
- 挂载后 `lastCheck = Date.now()`，`setInterval` 每 10s：workspace 存在且 `window.ztools?.showNotification` 时 `loadAllSchedules` → `collectDueReminders(records, lastCheck, now)` → 每条调 `window.ztools.showNotification(body, 'lz-workbench')`；body 形如 `日程提醒：{标题}（{全天|HH:mm 开始}）`。try/finally 更新 lastCheck；卸载 clearInterval。不弹页面 toast。

## 3. 组件与页面

### 布局
- `src/components/layout/PublicHeader.tsx`（新）：公共顶栏（h-12）。左面包屑：home 显示「工作台」；其它 `工作台 / 待办|便签|日程|笔记`（工作台是 button → setView('home')）。右：git 同步下拉 + 设置按钮 + 同步确认 Dialog（把现 `EditorTopBar.tsx` 右侧全部逻辑/状态/JSX 原样迁过来，行为不变）。
- `src/components/layout/EditorTopBar.tsx`（改写为笔记页第二行头）：只留侧栏开关 + 文件图标/文件名/重命名（含 start-rename 事件监听、renameInputRef、handleRename 等），去掉 git/设置/Dialog/回首页按钮/同步逻辑。
- `src/App.tsx`：结构改为 `h-screen flex flex-col`：`<PublicHeader />` 在上；下面 `flex-1 min-h-0`：
  - `view === 'notes'`：`flex` 行 = 侧栏（`isSidebarOpen` 时 w-64）+ 右列（EditorTopBar + MainEditor）。
  - 其它 view：整宽渲染对应页面（home/todo/memo/schedule）。
  - 调用 `useScheduleReminders()`；init 成功后 `useScheduleStore.getState().reset()`（与 todo reset 并列）；保留全部迁移同步逻辑与 error/rejection 处理器、Toaster、SettingsDialog。
- `SettingsDialog.tsx`：换目录时同时 `useScheduleStore.getState().reset()`。
- `public/plugin.json`：cmds 追加 `"便签", "memo", "日程", "schedule"`。

### 日期控件 `src/components/common/DatePickers.tsx`
- 导出 `DayDatePicker`、`WeekDatePicker`、`MonthDatePicker`，props 均为 `{ value: string; onChange: (date: string) => void; className?: string }`（value 是 YYYY-MM-DD 锚点日期）。
- Day：按钮显示 `YYYY年M月D日`，弹 MonthCalendar，选日 onChange(day)。
- Week：按钮显示 `getWeekRange(value)` 的 `M月D日 - M月D日`（跨年带年份），弹 MonthCalendar，选某天 onChange(该天)（父层自行算周范围）。
- Month：按钮显示 `YYYY年M月`，弹年月面板（←/→ 切年、12 个月格），选月 onChange(该月 1 号)。
- 用 ref + mousedown 外部关闭 + Escape；token 配色。

### 首页
- `src/components/home/HomePage.tsx`（重写）：时钟/日期居中；日期按钮点开浮层（外层 relative；浮层 `absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50`，宽约 `760px` max-w 防溢出）。浮层 = 左 MonthCalendar（value=selectedDate，标记有待办的日期可选）+ 右 `DayDetailPanel`。选中日期 → setSelectedDate + loadDate。下方 `grid gap-4 md:grid-cols-3`：`TodoCard` 外层 `md:col-span-3`，然后 `MemoCard`、`ScheduleCard`、`NotesCard`。
- `src/components/home/DayDetailPanel.tsx`（新）：props `{ date: string }`。头部 `formatDateLabel(date)` + 今天 badge + tabs「日程 n / 待办 n / 便签 n」（便签 n = 当天有内容?1:0，图一里是「便签 ·」圆点，可用数量/圆点）。默认 tab=待办；切日期保留 tab。内容：
  - 待办：`TodoDayList date={date}`（现有组件：列表 + 添加输入框）。
  - 便签：`<MemoEditor date={date} variant="compact" />`（固定高度如 320px）。
  - 日程：`<ScheduleDayTimeline date={date} compact showAdd />`（日程代理提供，含当天列表 + 添加日程按钮）。
- `src/components/todo/TodoCard.tsx`（重写）：卡片头左 `ListTodo + 待办`（button → setView('todo')），右 `所有待办条数`（总条数）+ ChevronRight；体 = 四个统计（今日未完成/今日已完成/今日待办/所有待办，从 todosByDate 算，loadAllDates on mount/workspace）+ 底部快捷添加 Input（回车加今天，isComposing 守卫，成功后清空）。整卡只有标题可点。
- `src/components/home/MemoCard.tsx`（新）：头 `StickyNote + 便签`（button → setView('memo')），右 `countMemos` + 箭头；体 = `<MemoEditor date={今天} variant="card" />`，铺满剩余高度，卡片体不滚动。
- `src/components/home/NotesCard.tsx`（重写）：头 `NotebookPen + 笔记`（button → setView('notes')），右 `.md` 总数 + 箭头；体 = 三统计「今日编辑 / 本周编辑 / 本月编辑」。数据：`readDir(getNotesDir(workspace))` 递归收集 `.md` 节点，按 `mtimeMs` 本地日期落在今天/本周/本月分别计数（同一篇只属于其最后修改日所在区间），并算总数。保留空 workspace 安全渲染。
- `src/components/schedule/ScheduleCard.tsx`（日程代理提供）：同卡片规范，头右总条数，体三统计「今日 / 本周 / 本月」未到时间日程数 + 「+ 添加日程」按钮（打开弹窗默认今天）；标题 → setView('schedule')。

### 待办页（重写 `src/components/todo/TodoPage.tsx`）
- 顶部：日/周/月分段按钮；下一行：对应日期控件 + 按钮（今天/本周/本月）——「日」用 DayDatePicker / WeekDatePicker / MonthDatePicker，对应按钮把 anchor 重置为今天（周/月也重置到今天，派生范围即本周/本月）。
- anchor = useTodoStore.selectedDate（初始今天）。范围日期集合：日 `[anchor]`；周 `enumerateDates(getWeekRange(anchor))`；月 `getMonthRange(anchor)`。用 `loadDates` 加载。
- 日模式在卡片上方有添加输入框（回车加到 anchor，isComposing 守卫）。
- 卡片：左右两栏（`grid-cols-2` 或 flex），各栏带标题「未完成 n」「已完成 n」+ 固定高度（如 `h-[calc(100vh-340px)] min-h-[280px]`）内部独立 `overflow-y-auto`。未完成 = 范围内 `!done`；已完成 = 范围内 `done`。按日期升序、同日按 createdAt；周/月每条显示小日期标签（`M月D日`）。行可勾选（toggle）、删除、文本 done 划线；空态文案「没有未完成的待办」「没有已完成的待办」。
- 去掉旧的 3 tab / 前进后退 / 今天按钮 / collectCompletedInRange 用法。
- 公共头部由 App 的 PublicHeader 提供，本页不重复渲染头部。

### 便签 UI
- `src/components/memo/MemoEditor.tsx`：props `{ date: string; variant: 'page' | 'card' | 'compact' }`。用 Vditor（`import Vditor from 'vditor'; import 'vditor/dist/index.css'`），`mode: 'wysiwyg'`, `height: '100%'`, `cache:{enable:false}`, theme 跟 `useTheme().resolvedTheme`（对齐 MainEditor 的 getEditorThemeConfig：dark→dark/dark/github-dark，否则 classic/light/github）。挂载时从 `memoRepository.loadMemo(workspace, date)` 取初始值；`input` 回调防抖 600ms `saveMemo`（**只在用户实际输入后才写盘，避免空文件**；内容 trim 为空且文件原本不存在时可不写）；卸载/切日期时 flush 未保存内容；`key={date}${workspace}` 或 effect 重建保证切日期重载。区分 variant：`page` 默认工具栏、`card`/`compact` 精简工具栏（可 `toolbar: []` 或少量）以适配小区域。外层容器 `h-full min-h-0`，Vditor 内部滚动，页面/卡片自身不出现滚动条。用 ref 保存最新值/脏标记防止 React 闭包过期。
- `src/components/memo/MemoPage.tsx`：公共头由 App 提供；本页内容 `h-full flex flex-col`：顶部工具条（DayDatePicker + 今天 button）+ 下面圆角卡片 `flex-1 min-h-0` 内 `<MemoEditor date={anchor} variant="page" />`。anchor 可复用 useTodoStore.selectedDate + setSelectedDate（也可本地 state 初始 selectedDate；进入便签页默认今天或上次选中日都行，保持简单用 selectedDate）。空 workspace 空态。

### 日程 UI
- `src/components/schedule/ScheduleDialog.tsx`：props `{ open: boolean; onOpenChange: (o: boolean) => void; defaultDate?: string; initial?: ScheduleRecord | null }`。用现有 shadcn Dialog。表单按图二：
  - 标题 Input（autoFocus）
  - 开始：DayDatePicker + `<input type="time">`；结束：DayDatePicker + time；起止校验（end >= start；全天时可禁用/隐藏时间并置本地 00:00~次日? 约定：全天 startAt=当天 00:00 本地，endAt=结束日 00:00 或 23:59? 采用结束日次日 00:00 表示包含结束日更简单？为兼容显示与 upcoming 判断，建议全天 startAt=开始日 00:00，endAt=结束日 23:59:59.999 本地）。日期没有时间时默认 09:00–10:00。
  - 全天 checkbox（自绘 button / role=checkbox 或原生 checkbox 样式）
  - 重复 DropdownMenu（图二 options 带 Check）；提醒 DropdownMenu（图三 options：不提醒/开始时/提前5/10/15/30分钟/提前1小时/提前1天/自定义…；自定义展开数字输入+单位 分钟/小时/天）
  - 正文 textarea
  - 底部：取消 + 添加（新建）/ 保存（编辑）；编辑模式有红色「删除」按钮（confirm 或直接删 + toast）。创建调 store.createSchedule，编辑 store.updateSchedule(initial, draft)。
  - 表单状态在 open/defaultDate/initial 变化时重置。
- `src/components/schedule/ScheduleDayTimeline.tsx`：props `{ date: string; compact?: boolean; showAdd?: boolean }`（内部自己管 Add Dialog 状态即可，便于首页浮层直接用）。加载该日日程（loadDate），用 `expandOccurrences`（范围 [date,date]）显示：时间列（开始、结束，全天显示「全天」）+ 左侧竖色条 + 标题 + 状态（`进行中 · 还剩 X 分钟` / `未开始` / `已结束`）/ 正文摘要；点击条目打开 ScheduleDialog 编辑（带删除）。showAdd 时底部「+ 添加日程」按钮，默认日期 = date。空态「这一天没有日程」。
- `src/components/schedule/SchedulePage.tsx`：公共头由 App 提供；内容：顶部 日/周/月 分段 + 对应日期控件 + 今天/本周/本月按钮（同待办页交互）；下面：
  - 日视图：`ScheduleDayTimeline date={anchor} showAdd`（时间线，占满）。
  - 周视图：`grid-cols-7`（窄屏可横向滚动），列头星期+日期（今天高亮），每列当天 occurrence 卡片（时间 + 标题），点列头切到该日日视图，底部添加日程按钮（默认 anchor）。
  - 月视图：月历格子 6×7（周一开头），每格日号 + 前 2~3 条日程小标题（超出显示 +n），今天 ring、选中；点某天切到日视图（setAnchor(day) + view='day'）；底部/顶部添加日程按钮（默认 anchor）。
  - anchor 本地 state（初始今天），只有本页使用。
- `src/components/schedule/ScheduleCard.tsx`：见上。

### 提醒接入
- `src/hooks/useScheduleReminders.ts`（如 §2）。

## 4. 验证
- 新增/更新单测：memoRepository.test.ts、scheduleRepository.test.ts、workspaceLayout.test.ts（跳过 memos/schedules）、其余既有测试不删（如不再使用的纯函数按死代码清理时同步调整测试）。
- `node node_modules/typescript/bin/tsc --noEmit --project tsconfig.json` 0 错；`npx vitest run` 全绿。
- 不改 preload 除 buildTree mtimeMs 外的逻辑；不动 gitSync.ts/MainEditor 逻辑（MainEditor 只可能因类型被引用，无需改）。
- 不 commit。中文引号“”；不新增依赖；workspace 为空时页面安全渲染、不调 services；清理无用旧代码。

## 5. 默认取舍（老李未反对即采用）
- 日期控件为自绘弹层（不引 react-day-picker）。
- 便签页 = 日期控件 + 今天 + 当天 Vditor；首页卡片 Vditor 精简工具栏、页面默认工具栏。
- 日程周视图 = 7 列按天；月视图 = 月历格子；点击天切日视图；重复/删除作用于整条规则（不拆单次）。
- 所有日程/待办/便签写盘后其它页面挂载/切页重新读盘（磁盘唯一真相）。
