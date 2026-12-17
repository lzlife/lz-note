import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { DayDatePicker } from '@/components/common/DatePickers';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  formatRepeatLabel,
  getRepeatOptions
} from '@/lib/scheduleRepository';
import type { ScheduleDraft, ScheduleRecord, ScheduleRepeat } from '@/lib/scheduleRepository';
import { addDays, formatLocalDate, parseLocalDate } from '@/lib/todoRepository';
import { useScheduleStore } from '@/store/useScheduleStore';
import { cn } from '@/lib/utils';

export interface ScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
  initial?: ScheduleRecord | null;
}

type RemindUnit = 'minute' | 'hour' | 'day';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 预设提醒：value 为提前的分钟数，null = 不提醒 */
const REMINDER_PRESETS: Array<{ value: number | null; label: string }> = [
  { value: null, label: '不提醒' },
  { value: 0, label: '开始时' },
  { value: 5, label: '提前 5 分钟' },
  { value: 10, label: '提前 10 分钟' },
  { value: 15, label: '提前 15 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 1440, label: '提前 1 天' }
];

/** 全天日程的提醒按「当天/提前 N 天 09:00」计算：remindAt = startAt(00:00) - remindBefore 分钟 */
const ALL_DAY_REMINDER_PRESETS: Array<{ value: number | null; label: string }> = [
  { value: null, label: '不提醒' },
  { value: -540, label: '当天 09:00' },
  { value: 900, label: '前一天 09:00' },
  { value: 2340, label: '提前 2 天 09:00' },
  { value: 9540, label: '提前 1 周 09:00' }
];
const ALL_DAY_REMIND_MARKER_MINUTES = -540;
const MINUTES_PER_DAY = 1440;

const REMIND_UNITS: Array<{ value: RemindUnit; label: string; minutes: number }> = [
  { value: 'minute', label: '分钟', minutes: 1 },
  { value: 'hour', label: '小时', minutes: 60 },
  { value: 'day', label: '天', minutes: 1440 }
];

const DEFAULT_START_TIME = '09:00';
const DEFAULT_END_TIME = '10:00';
const DEFAULT_REMIND_BEFORE = 15;

const TIME_INPUT_CLASS =
  'h-8 rounded-md border border-input bg-background px-2 text-sm tabular-nums transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [color-scheme:light] dark:[color-scheme:dark]';

const DROPDOWN_TRIGGER_CLASS =
  'inline-flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-background px-2.5 text-sm font-normal transition-colors hover:bg-accent/50 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const FIELD_LABEL_CLASS = 'text-xs text-muted-foreground';

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function isValidDateString(value: string): boolean {
  if (!value || !DATE_PATTERN.test(value)) {
    return false;
  }
  // parseLocalDate 会把 2026-02-31 顺延，回读比对不上即非法
  return formatLocalDate(parseLocalDate(value)) === value;
}

function formatClock(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function parseTimeValue(value: string): { hours: number; minutes: number } | null {
  if (!value) {
    return null;
  }
  const [rawHours, rawMinutes] = value.split(':');
  const hours = Number(rawHours);
  const minutes = Number(rawMinutes);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return null;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return { hours, minutes };
}

function getUnitMinutes(unit: RemindUnit): number {
  const found = REMIND_UNITS.find((item) => item.value === unit);
  return found ? found.minutes : 1;
}

function getUnitLabel(unit: RemindUnit): string {
  const found = REMIND_UNITS.find((item) => item.value === unit);
  return found ? found.label : '分钟';
}

/** 把已存的 remindBefore 分钟数拆成「自定义」数字 + 单位，尽量用最大单位整除 */
function splitCustomReminder(remindBefore: number): { amount: string; unit: RemindUnit } {
  if (remindBefore % 1440 === 0) {
    return { amount: String(remindBefore / 1440), unit: 'day' };
  }
  if (remindBefore % 60 === 0) {
    return { amount: String(remindBefore / 60), unit: 'hour' };
  }
  return { amount: String(remindBefore), unit: 'minute' };
}

function isPresetReminder(remindBefore: number | null, allDay: boolean): boolean {
  const presets = allDay ? ALL_DAY_REMINDER_PRESETS : REMINDER_PRESETS;
  return presets.some((preset) => preset.value === remindBefore);
}

/** 全天自定义提醒：拆成「提前 N 天 09:00」里的 N */
function splitAllDayCustomReminder(remindBefore: number): string {
  const offset = remindBefore + Math.abs(ALL_DAY_REMIND_MARKER_MINUTES);
  if (offset < 0 || offset % MINUTES_PER_DAY !== 0) {
    return '0';
  }
  return String(offset / MINUTES_PER_DAY);
}

interface FormState {
  title: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  repeat: ScheduleRepeat;
  remindBefore: number | null;
  remindCustomOpen: boolean;
  customAmount: string;
  customUnit: RemindUnit;
  note: string;
}

function buildInitialState(defaultDate: string | undefined, initial: ScheduleRecord | null | undefined): FormState {
  const fallbackDate = isValidDateString(defaultDate || '')
    ? (defaultDate as string)
    : formatLocalDate(new Date());

  if (!initial || !initial.item) {
    // 默认开始时间 = 当前时间，结束时间 = 1 小时后（跨天时结束日期顺延一天）
    const now = new Date();
    const startTime = formatClock(now);
    const endMinutesTotal = now.getHours() * 60 + now.getMinutes() + 60;
    const endDate = endMinutesTotal >= MINUTES_PER_DAY ? addDays(fallbackDate, 1) : fallbackDate;
    const endMinutes = endMinutesTotal % MINUTES_PER_DAY;
    const endTime = `${pad2(Math.floor(endMinutes / 60))}:${pad2(endMinutes % 60)}`;
    return {
      title: '',
      startDate: fallbackDate,
      startTime,
      endDate,
      endTime,
      allDay: false,
      repeat: 'none',
      remindBefore: DEFAULT_REMIND_BEFORE,
      remindCustomOpen: false,
      customAmount: '30',
      customUnit: 'minute',
      note: ''
    };
  }

  const item = initial.item;
  const startDateObj = new Date(item.startAt);
  const endDateObj = new Date(item.endAt);
  const hasValidStart = !Number.isNaN(startDateObj.getTime());
  const hasValidEnd = !Number.isNaN(endDateObj.getTime());
  const startDate = hasValidStart ? formatLocalDate(startDateObj) : fallbackDate;
  const endDate = hasValidEnd && formatLocalDate(endDateObj) >= startDate
    ? formatLocalDate(endDateObj)
    : startDate;

  const allDay = Boolean(item.allDay);
  const remindBefore = typeof item.remindBefore === 'number' ? item.remindBefore : null;
  const remindCustomOpen = remindBefore !== null && !isPresetReminder(remindBefore, allDay);
  const custom = remindCustomOpen && remindBefore !== null
    ? (allDay
        ? { amount: splitAllDayCustomReminder(remindBefore), unit: 'minute' as RemindUnit }
        : splitCustomReminder(remindBefore))
    : { amount: allDay ? '0' : '30', unit: 'minute' as RemindUnit };

  return {
    title: item.title ?? '',
    startDate,
    // 全天日程的起止时刻只是 00:00 / 23:59 的占位，取消勾选时给一组合理默认时间
    startTime: allDay || !hasValidStart ? DEFAULT_START_TIME : formatClock(startDateObj),
    endTime: allDay || !hasValidEnd ? DEFAULT_END_TIME : formatClock(endDateObj),
    endDate,
    allDay,
    repeat: item.repeat ?? 'none',
    remindBefore,
    remindCustomOpen,
    customAmount: custom.amount,
    customUnit: custom.unit,
    note: item.note ?? ''
  };
}

export function ScheduleDialog({ open, onOpenChange, defaultDate, initial }: ScheduleDialogProps) {
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(() => formatLocalDate(new Date()));
  const [startTime, setStartTime] = useState(DEFAULT_START_TIME);
  const [endDate, setEndDate] = useState(() => formatLocalDate(new Date()));
  const [endTime, setEndTime] = useState(DEFAULT_END_TIME);
  const [allDay, setAllDay] = useState(false);
  const [repeat, setRepeat] = useState<ScheduleRepeat>('none');
  const [remindBefore, setRemindBefore] = useState<number | null>(DEFAULT_REMIND_BEFORE);
  const [remindCustomOpen, setRemindCustomOpen] = useState(false);
  const [customAmount, setCustomAmount] = useState('30');
  const [customUnit, setCustomUnit] = useState<RemindUnit>('minute');
  const [note, setNote] = useState('');

  const isEdit = Boolean(initial && initial.item);
  // 父层每次渲染可能传入新的 initial 对象，用稳定 key 控制表单重置时机
  const initialRef = useRef<ScheduleRecord | null | undefined>(initial);
  initialRef.current = initial;
  const initialKey = initial && initial.item ? `${initial.fileDate}:${initial.item.id}` : '';

  useEffect(() => {
    if (!open) {
      return;
    }
    const next = buildInitialState(defaultDate, initialRef.current);
    setTitle(next.title);
    setStartDate(next.startDate);
    setStartTime(next.startTime);
    setEndDate(next.endDate);
    setEndTime(next.endTime);
    setAllDay(next.allDay);
    setRepeat(next.repeat);
    setRemindBefore(next.remindBefore);
    setRemindCustomOpen(next.remindCustomOpen);
    setCustomAmount(next.customAmount);
    setCustomUnit(next.customUnit);
    setNote(next.note);
  }, [open, defaultDate, initialKey]);

  const repeatOptions = useMemo(() => getRepeatOptions(startDate), [startDate]);
  const repeatLabel = useMemo(() => formatRepeatLabel(repeat, startDate), [repeat, startDate]);

  const reminderPresets = allDay ? ALL_DAY_REMINDER_PRESETS : REMINDER_PRESETS;

  const reminderLabel = useMemo(() => {
    if (remindCustomOpen) {
      const amount = customAmount.trim() || '0';
      if (allDay) {
        return Number(amount) === 0 ? '当天 09:00' : `提前 ${amount} 天 09:00`;
      }
      return `提前 ${amount} ${getUnitLabel(customUnit)}`;
    }
    const preset = reminderPresets.find((option) => option.value === remindBefore);
    return preset ? preset.label : '不提醒';
  }, [remindCustomOpen, customAmount, customUnit, remindBefore, allDay, reminderPresets]);

  const handleAllDayChange = (checked: boolean) => {
    setAllDay(checked);
    setRemindCustomOpen(false);
    setCustomUnit('minute');
    if (remindBefore === null) {
      return;
    }
    // 定时与全天的提醒口径不同，切换时给对应模式的默认值
    setRemindBefore(checked ? ALL_DAY_REMIND_MARKER_MINUTES : DEFAULT_REMIND_BEFORE);
    setCustomAmount(checked ? '0' : '30');
  };

  const handleSelectCustomReminder = () => {
    setRemindCustomOpen(true);
    if (allDay) {
      const days = remindBefore === null ? '0' : splitAllDayCustomReminder(remindBefore);
      setCustomAmount(days);
    }
  };

  const handleStartDateChange = (date: string) => {
    setStartDate(date);
    // 开始日大于结束日时把结束日拉到开始日
    if (endDate < date) {
      setEndDate(date);
    }
  };

  const handleEndDateChange = (date: string) => {
    if (date < startDate) {
      toast.error('结束日期不能早于开始日期');
      return;
    }
    setEndDate(date);
  };

  const buildDraft = (): ScheduleDraft | null => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error('请填写日程标题');
      return null;
    }

    const safeStartDate = isValidDateString(startDate) ? startDate : formatLocalDate(new Date());
    const safeEndDate = isValidDateString(endDate) && endDate >= safeStartDate ? endDate : safeStartDate;

    let startAtDate: Date;
    let endAtDate: Date;
    if (allDay) {
      const startDay = parseLocalDate(safeStartDate);
      const endDay = parseLocalDate(safeEndDate);
      startAtDate = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate(), 0, 0, 0, 0);
      endAtDate = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate(), 23, 59, 59, 999);
    } else {
      const startClock = parseTimeValue(startTime);
      const endClock = parseTimeValue(endTime);
      if (!startClock || !endClock) {
        toast.error('请填写合法的开始时间和结束时间');
        return null;
      }
      const startDay = parseLocalDate(safeStartDate);
      const endDay = parseLocalDate(safeEndDate);
      startAtDate = new Date(
        startDay.getFullYear(),
        startDay.getMonth(),
        startDay.getDate(),
        startClock.hours,
        startClock.minutes,
        0,
        0
      );
      endAtDate = new Date(
        endDay.getFullYear(),
        endDay.getMonth(),
        endDay.getDate(),
        endClock.hours,
        endClock.minutes,
        0,
        0
      );
      if (endAtDate.getTime() < startAtDate.getTime()) {
        toast.error('结束时间不能早于开始时间');
        return null;
      }
    }

    let resolvedRemindBefore: number | null = remindBefore;
    if (remindCustomOpen) {
      const raw = customAmount.trim();
      if (allDay) {
        if (!/^(0|[1-9]\d*)$/.test(raw)) {
          toast.error('请输入大于等于 0 的提醒天数');
          return null;
        }
        const days = Number(raw);
        if (!Number.isFinite(days) || days < 0) {
          toast.error('请输入大于等于 0 的提醒天数');
          return null;
        }
        resolvedRemindBefore = days * MINUTES_PER_DAY - Math.abs(ALL_DAY_REMIND_MARKER_MINUTES);
      } else {
        if (!/^[1-9]\d*$/.test(raw)) {
          toast.error('请输入大于 0 的提醒数字');
          return null;
        }
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount <= 0) {
          toast.error('请输入大于 0 的提醒数字');
          return null;
        }
        resolvedRemindBefore = amount * getUnitMinutes(customUnit);
      }
    }

    return {
      title: trimmedTitle,
      startAt: startAtDate.toISOString(),
      endAt: endAtDate.toISOString(),
      allDay,
      repeat,
      remindBefore: resolvedRemindBefore,
      note
    };
  };

  const handleSubmit = () => {
    const draft = buildDraft();
    if (!draft) {
      return;
    }
    try {
      const store = useScheduleStore.getState();
      const result = isEdit && initial
        ? store.updateSchedule(initial, draft)
        : store.createSchedule(draft);
      if (!result) {
        toast.error('保存日程失败，请检查工作区是否就绪');
        return;
      }
      toast.success(isEdit ? '日程已更新' : '日程已创建');
      onOpenChange(false);
    } catch (error) {
      toast.error(`保存日程失败：${(error as Error).message}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{isEdit ? '编辑日程' : '新建日程'}</DialogTitle>
          <DialogDescription className="sr-only">
            填写日程标题、起止时间、重复与提醒设置
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <Input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="日程标题"
            aria-label="日程标题"
          />

          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL_CLASS}>开始</span>
            <div className="flex flex-wrap items-center gap-2">
              <DayDatePicker value={startDate} onChange={handleStartDateChange} />
              <input
                type="time"
                aria-label="开始时间"
                value={startTime}
                disabled={allDay}
                onChange={(event) => setStartTime(event.target.value)}
                className={TIME_INPUT_CLASS}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL_CLASS}>结束</span>
            <div className="flex flex-wrap items-center gap-2">
              <DayDatePicker value={endDate} onChange={handleEndDateChange} />
              <input
                type="time"
                aria-label="结束时间"
                value={endTime}
                disabled={allDay}
                onChange={(event) => setEndTime(event.target.value)}
                className={TIME_INPUT_CLASS}
              />
            </div>
          </div>

          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md text-sm">
            <Checkbox
              checked={allDay}
              onCheckedChange={(checked) => handleAllDayChange(Boolean(checked))}
            />
            <span>全天</span>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className={FIELD_LABEL_CLASS}>重复</span>
              <DropdownMenu>
                <DropdownMenuTrigger type="button" className={DROPDOWN_TRIGGER_CLASS}>
                  <span className="truncate">{repeatLabel}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-[220px]">
                  {repeatOptions.map((option) => (
                    <DropdownMenuItem
                      key={option.value}
                      onClick={() => setRepeat(option.value)}
                      className="justify-between gap-2"
                    >
                      <span className="truncate">{option.label}</span>
                      {repeat === option.value && <Check className="h-4 w-4 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className={FIELD_LABEL_CLASS}>提醒</span>
              <DropdownMenu>
                <DropdownMenuTrigger type="button" className={DROPDOWN_TRIGGER_CLASS}>
                  <span className="truncate">{reminderLabel}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-[220px]">
                  {reminderPresets.map((option) => (
                    <DropdownMenuItem
                      key={String(option.value)}
                      onClick={() => {
                        setRemindBefore(option.value);
                        setRemindCustomOpen(false);
                      }}
                      className="justify-between gap-2"
                    >
                      <span className="truncate">{option.label}</span>
                      {!remindCustomOpen && remindBefore === option.value && (
                        <Check className="h-4 w-4 text-primary" />
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    onClick={handleSelectCustomReminder}
                    className="justify-between gap-2"
                  >
                    <span className="truncate">自定义…</span>
                    {remindCustomOpen && <Check className="h-4 w-4 text-primary" />}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {remindCustomOpen && (
            allDay ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className={FIELD_LABEL_CLASS}>提前</span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  aria-label="自定义提醒天数"
                  value={customAmount}
                  onChange={(event) => setCustomAmount(event.target.value)}
                  className="h-8 w-24 tabular-nums"
                />
                <span className="text-sm text-muted-foreground">天 09:00</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className={FIELD_LABEL_CLASS}>提前</span>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  aria-label="自定义提醒数字"
                  value={customAmount}
                  onChange={(event) => setCustomAmount(event.target.value)}
                  className="h-8 w-24 tabular-nums"
                />
                <DropdownMenu>
                  <DropdownMenuTrigger type="button" className={cn(DROPDOWN_TRIGGER_CLASS, 'w-24')}>
                    <span className="truncate">{getUnitLabel(customUnit)}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="min-w-[120px]">
                    {REMIND_UNITS.map((unit) => (
                      <DropdownMenuItem
                        key={unit.value}
                        onClick={() => setCustomUnit(unit.value)}
                        className="justify-between gap-2"
                      >
                        <span>{unit.label}</span>
                        {customUnit === unit.value && <Check className="h-4 w-4 text-primary" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )
          )}

          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL_CLASS}>正文</span>
            <Textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="补充说明（可选）"
              aria-label="日程正文"
              className="min-h-[76px] resize-y"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="inline-flex h-8 items-center rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isEdit ? '保存' : '添加'}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default ScheduleDialog;
