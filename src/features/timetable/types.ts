export interface Slot {
  id: string
  date: string
  title: string
  category: string
  startMinute: number | null
  duration: number
  done: boolean
  activityId: string | null
  bookId: string | null
  ruleId: string | null
  notes: any
}
export interface TimetablePreferences {
  startMinute?: number; endMinute?: number; granularity?: number; skipGrace?: number
  timeFormat?: string; weekStart?: string; autoSync?: boolean
}
