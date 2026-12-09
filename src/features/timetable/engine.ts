export type RecurrenceType = 'once' | 'daily' | 'weekdays' | 'twice' | 'specific' | 'weekly' | 'interval'
export type Recurrence = { type: RecurrenceType; weekdays?: number[]; interval?: number; exceptions?: string[] }
export type SlotState = 'Done' | 'Skipped' | 'Active' | 'Upcoming' | 'Flexible' | 'Grace'
export type ClockSlot = { startMinute: number | null; duration: number; done: boolean }

export const recurrenceLabels: Record<RecurrenceType, string> = {
  once: 'One time', daily: 'Daily', weekdays: 'Weekdays', twice: 'Twice a week',
  specific: 'Specific days', weekly: 'Weekly', interval: 'Custom interval',
}

export function localDateKey(date = new Date()) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  return parts.map((p, index) => String(p).padStart(index === 0 ? 4 : 2, '0')).join('-')
}

export function validDateKey(key: unknown): key is string {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const value = new Date(key + 'T00:00:00Z')
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === key
}

export function shiftDay(key: string, offset: number) {
  const day = new Date(key + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + offset)
  return day.toISOString().slice(0, 10)
}

export function occursOn(start: string, rule: Recurrence, day: string) {
  if (day < start || rule.exceptions?.includes(day)) return false
  const epoch = Date.parse(start + 'T00:00:00Z')
  const stamp = Date.parse(day + 'T00:00:00Z')
  const elapsed = Math.round((stamp - epoch) / 86400000)
  const weekday = new Date(stamp).getUTCDay()
  switch (rule.type) {
    case 'daily': return true
    case 'weekdays': return weekday > 0 && weekday < 6
    case 'weekly': return elapsed % 7 === 0
    case 'twice':
    case 'specific': return rule.weekdays?.includes(weekday) ?? false
    case 'interval': return elapsed % Math.max(1, rule.interval ?? 1) === 0
    default: return elapsed === 0
  }
}

export function clockMinute(date: Date) {
  return date.getHours() * 60 + date.getMinutes()
}

// A local start inside a DST gap advances by the gap; a repeated start uses its
// first occurrence. Durations and grace are elapsed minutes on both transition days.
export function slotBounds(date: string, minute: number, duration: number) {
  const [year, month, day] = date.split('-').map(Number)
  const start = new Date(year, month - 1, day, 0, minute)
  return { start, end: new Date(start.getTime() + duration * 60000) }
}

export function slotState(slot: ClockSlot, date: string, now = new Date(), grace = 0): SlotState {
  if (slot.done) return 'Done'
  const today = localDateKey(now)
  if (slot.startMinute == null) return date < today ? 'Skipped' : 'Flexible'
  const { start, end } = slotBounds(date, slot.startMinute, slot.duration)
  if (now.getTime() >= end.getTime() + Math.max(0, grace) * 60000) return 'Skipped'
  if (now >= end) return 'Grace'
  if (now >= start) return 'Active'
  return 'Upcoming'
}

export function formatClock(minute: number, format = '24h') {
  const normalized = ((minute % 1440) + 1440) % 1440
  const h = Math.floor(normalized / 60), m = String(normalized % 60).padStart(2, '0')
  return format === '12h' ? (h % 12 || 12) + ':' + m + (h < 12 ? ' am' : ' pm') : String(h).padStart(2, '0') + ':' + m
}

export function formatDuration(min: number) {
  if (min < 60) return min + 'm'
  return Math.floor(min / 60) + 'h' + (min % 60 ? ' ' + min % 60 + 'm' : '')
}

export function weekBounds(date: string, sunday = false) {
  const dow = new Date(date + 'T00:00:00Z').getUTCDay()
  const start = shiftDay(date, -((dow + (sunday ? 0 : 6)) % 7))
  return { start, end: shiftDay(start, 6) }
}

// Assign parallel columns within each contiguous group of overlapping tasks.
export function positionBlocks<T extends { startMinute: number; duration: number }>(slots: T[]) {
  const ordered = [...slots].sort((a, b) => a.startMinute - b.startMinute || b.duration - a.duration)
  const result: { slot: T; lane: number; count: number }[] = []
  let ends: number[] = [], groupStart = 0
  function finishGroup() {
    for (let i = groupStart; i < result.length; i++) result[i].count = ends.length
    groupStart = result.length
    ends = []
  }
  for (const slot of ordered) {
    if (ends.length && ends.every(end => end <= slot.startMinute)) finishGroup()
    let lane = ends.findIndex(end => end <= slot.startMinute)
    if (lane === -1) lane = ends.length
    ends[lane] = slot.startMinute + slot.duration
    result.push({ slot, lane, count: 1 })
  }
  finishGroup()
  return result
}
