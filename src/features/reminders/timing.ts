import { validDateKey } from '@/features/timetable/engine'

export const reminderLeadMs = 10 * 60_000
const dayMs = 86_400_000

type ZonedClock = { year: number; month: number; day: number; hour: number; minute: number; second: number }

function parts(formatter: Intl.DateTimeFormat, instant: number): ZonedClock {
  const fields = Object.fromEntries(formatter.formatToParts(instant)
    .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]))
  return fields as ZonedClock
}

function wallStamp(clock: ZonedClock) {
  return Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second)
}

export function deviceClock(timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const offsets = new Map<string, number[]>()
  function dateAt(instant: number) {
    const {year, month, day} = parts(formatter, instant)
    return [year, month, day].map((value, i) => String(value).padStart(i === 0 ? 4 : 2, '0')).join('-')
  }
  function startAt(date: string, minute: number) {
    if (!validDateKey(date) || !Number.isInteger(minute) || minute < 0 || minute >= 1440) throw new Error('Invalid scheduled time.')
    const midnight = Date.parse(date + 'T00:00:00Z')
    let dayOffsets = offsets.get(date)
    if (!dayOffsets) {
      // Probe both sides of a transition. Subtracting each candidate offset
      // finds both instances of a repeated wall time, including half-hour shifts.
      const probes = [midnight - dayMs * 2, midnight, midnight + dayMs * 2]
      dayOffsets = [...new Set(probes.map(t => wallStamp(parts(formatter, t)) - t))]
      offsets.set(date, dayOffsets)
    }
    const wall = midnight + minute * 60_000
    const choices = dayOffsets.map(offset => {
      const instant = wall - offset
      return { instant, difference: wallStamp(parts(formatter, instant)) - wall }
    })
    // Match the timetable's Date constructor: earlier instant in a fold; advance
    // by the offset change if the requested local time falls inside a spring gap.
    const compatible = choices.filter(c => c.difference >= 0).sort((a, b) => a.difference - b.difference || a.instant - b.instant)
    if (!compatible.length) throw new Error('Could not resolve this local timetable start.')
    return new Date(compatible[0].instant)
  }
  function candidateDates(now: Date) {
    return [...new Set([dateAt(now.getTime()), dateAt(now.getTime() + reminderLeadMs)])]
  }
  return { startAt, candidateDates }
}

export function reminderIsDue(start: Date, now: Date) {
  const remaining = start.getTime() - now.getTime()
  return remaining > 0 && remaining <= reminderLeadMs
}
