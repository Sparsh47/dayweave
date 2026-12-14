import { createHash } from 'node:crypto'
import { Prisma, type TaskRule } from '@prisma/client'
import { db } from '@/lib/db'
import { setHabitCompletion, ensureDateEntity } from '@/features/habits/server'
import { syncInlineLinks } from '@/features/links/server'
import { occursOn, recurrenceLabels, validDateKey, type Recurrence } from './engine'

import { builtInTemplates } from './templates'

type Tx = Prisma.TransactionClient
type Block = { title: string; category: string; startMinute: number | null; duration: number; activityId: string | null; bookId: string | null }
const slotChangeFields = { id: true, startMinute: true, duration: true, done: true, updatedAt: true } as const
const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] }

function dateValue(value: unknown) {
  if (!validDateKey(value)) throw new Error('Choose a valid calendar day.')
  return value
}

function stringValue(value: unknown, max = 180) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Enter a shorter, non-empty name.')
  return value.trim()
}

function blockValues(input: any): Block {
  const title = stringValue(input.title)
  const category = stringValue(input.category || 'Personal', 60)
  const { startMinute, duration } = input
  if (!Number.isInteger(duration) || duration < 15 || duration > 1440 || duration % 15 !== 0) throw new Error('Choose a duration in quarter-hour increments.')
  if (startMinute !== null && (!Number.isInteger(startMinute) || startMinute < 0 || startMinute % 15 !== 0 || startMinute + duration > 1440)) throw new Error('The scheduled block must fit within the day.')
  return { title, category, startMinute, duration, activityId: input.activityId || null, bookId: input.bookId || null }
}

function recurrenceValue(input: any): Recurrence {
  if (!input || !Object.hasOwn(recurrenceLabels, input.type)) throw new Error('Choose a recurrence.')
  if (input.type === 'specific' || input.type === 'twice') {
    if (!Array.isArray(input.weekdays)) throw new Error('Choose the days to repeat.')
    const weekdays = [...new Set<number>(input.weekdays)].sort()
    if (!weekdays.length || weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6) || (input.type === 'twice' && weekdays.length !== 2)) throw new Error('Choose the required days to repeat.')
    return { type: input.type, weekdays }
  }
  if (input.type === 'interval') {
    if (!Number.isInteger(input.interval) || input.interval < 1 || input.interval > 365) throw new Error('Choose an interval of 1 to 365 days.')
    return { type: input.type, interval: input.interval }
  }
  return { type: input.type }
}

function validateNotes(value: any): Prisma.InputJsonObject {
  if (!value || value.type !== 'doc' || !Array.isArray(value.content) || JSON.stringify(value).length > 9_000_000) throw new Error('Enter a valid note.')
  return value
}

function docText(node: any): string {
  if (!node || typeof node !== 'object') return ''
  return [typeof node.text === 'string' ? node.text : '', ...(Array.isArray(node.content) ? node.content.map(docText) : [])].filter(Boolean).join(' ')
}

async function lockDayWrites(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${'schedule:' + userId}, 0))`
}

async function verifyTargets(tx: Tx, userId: string, block: Block) {
  if (block.activityId && !(await tx.activity.findFirst({ where: { userId, id: block.activityId }, select: { id: true } }))) throw new Error('That habit is unavailable.')
  if (block.bookId && !(await tx.book.findFirst({ where: { userId, id: block.bookId }, select: { id: true } }))) throw new Error('That book is unavailable.')
}

async function scheduleLinks(tx: Tx, userId: string, sourceId: string, targets: (string | null)[]) {
  await tx.entityLink.deleteMany({ where: { userId, sourceId, origin: 'schedule' } })
  const rows = targets.filter((target): target is string => Boolean(target)).map(targetId => ({ userId, sourceId, targetId, origin: 'schedule' }))
  if (rows.length) await tx.entityLink.createMany({ data: rows, skipDuplicates: true })
}

async function makeDay(tx: Tx, userId: string, day: string, rules?: TaskRule[]) {
  const due = (rules ?? await tx.taskRule.findMany({ where: { userId, archived: false, startDate: { lte: day } } }))
    .filter(rule => occursOn(rule.startDate, rule.recurrence as Recurrence, day))
  if (!due.length) return
  const existing = await tx.timeSlot.findMany({ where: { userId, date: day, ruleId: { in: due.map(rule => rule.id) } }, select: { ruleId: true } })
  const keys = new Set(existing.map(slot => slot.ruleId))
  const fresh = due.filter(rule => !keys.has(rule.id))
  if (!fresh.length) return
  const dateEntity = await ensureDateEntity(tx, userId, day)
  const slots = fresh.map(rule => {
    const id = 'slot_' + createHash('sha256').update([userId, rule.id, day].join('/')).digest('hex').slice(0, 40)
    return { id, userId, ruleId: rule.id, date: day, title: rule.title, category: rule.category, startMinute: rule.startMinute, duration: rule.duration, activityId: rule.activityId, bookId: rule.bookId }
  })
  await tx.entity.createMany({ data: slots.map(({ id, title, category }) => ({ id, userId, kind: 'slot', date: day, title, summary: category })) })
  await tx.timeSlot.createMany({ data: slots })
  await tx.entityLink.createMany({ data: slots.flatMap(slot => [dateEntity.id, slot.activityId, slot.bookId]
    .filter((target): target is string => Boolean(target)).map(targetId => ({ userId, sourceId: slot.id, targetId, origin: 'schedule' }))), skipDuplicates: true })
}

export async function materializeDay(userId: string, date: string) {
  const day = dateValue(date)
  await db.$transaction(async tx => {
    await lockDayWrites(tx, userId)
    await makeDay(tx, userId, day)
  })
}

export async function timetableAction(userId: string, action: string, payload: any) {
  return db.$transaction(async tx => {
    await lockDayWrites(tx, userId)
    if (action === 'time.create') {
      const date = dateValue(payload.date)
      const values = blockValues(payload)
      await verifyTargets(tx, userId, values)
      const recurrence = recurrenceValue(payload.recurrence ?? { type: 'once' })
      const rule = await tx.taskRule.create({ data: { userId, startDate: date, ...values, recurrence } })
      await makeDay(tx, userId, date, [rule])
      return { id: rule.id }
    }
    if (action === 'time.template.save') {
      const date = dateValue(payload.date)
      const name = stringValue(payload.name, 80)
      const rows = await tx.timeSlot.findMany({ where: { userId, date }, orderBy: { startMinute: 'asc' } })
      if (!rows.length) throw new Error('Schedule at least one block before saving a template.')
      return tx.dayTemplate.create({ data: { userId, name, blocks: rows.map(blockValues) } })
    }
    if (action === 'time.template.apply') {
      const date = dateValue(payload.date)
      const templateId = stringValue(payload.id)
      const template = builtInTemplates.find(t => t.id === templateId) ?? await tx.dayTemplate.findFirstOrThrow({ where: { userId, id: templateId } })
      if (!Array.isArray(template.blocks)) throw new Error('This template is invalid.')
      const dateEntity = await ensureDateEntity(tx, userId, date)
      // A stable per-template block key makes a retried application idempotent.
      for (const [index, entry] of template.blocks.entries()) {
        const block = blockValues(entry)
        const id = 'tpl_' + createHash('sha256').update([userId, template.id, date, index].join('/')).digest('hex').slice(0, 40)
        if (await tx.timeSlot.findFirst({ where: { id, userId } })) continue
        if (block.bookId && !await tx.book.findFirst({ where: { userId, id: block.bookId } })) block.bookId = null
        if (block.activityId && !await tx.activity.findFirst({ where: { userId, id: block.activityId } })) block.activityId = null
        await tx.entity.create({ data: { id, userId, kind: 'slot', date, title: block.title, summary: block.category } })
        await tx.timeSlot.create({ data: { id, userId, date, ...block } })
        await scheduleLinks(tx, userId, id, [dateEntity.id, block.activityId, block.bookId])
      }
      return
    }
    if (action === 'time.template.delete') {
      await tx.dayTemplate.deleteMany({ where: { userId, id: stringValue(payload.id) } })
      return
    }
    const id = stringValue(payload.id)
    if (action === 'time.done') {
      if (typeof payload.done !== 'boolean') throw new Error('Choose a completion state.')
      const { activityId, date, ...updated } = await tx.timeSlot.update({
        where: { id, userId }, data: { done: payload.done }, select: { ...slotChangeFields, activityId: true, date: true },
      })
      let logId: string | undefined
      if (payload.done && activityId) {
        const prefs = (await tx.settings.findUnique({ where: { userId } }))?.preferences as { autoSync?: boolean } | null
        if (prefs?.autoSync !== false) logId = (await setHabitCompletion(tx, userId, activityId, date, true)).id
      }
      return { slot: updated, logId }
    }
    const slot = await tx.timeSlot.findFirstOrThrow({ where: { id, userId } })
    if (action === 'time.move') {
      const { startMinute, duration } = blockValues({ ...slot, ...payload })
      const updated = await tx.timeSlot.update({ where: { id }, data: { startMinute, duration }, select: slotChangeFields })
      return { slot: updated }
    }
    if (action === 'time.edit') {
      const values = blockValues({ ...slot, ...payload })
      await verifyTargets(tx, userId, values)
      const notes = validateNotes(payload.notes ?? slot.notes ?? emptyDoc)
      await tx.timeSlot.update({ where: { id }, data: { ...values, notes } })
      await tx.entity.update({ where: { id }, data: { title: values.title, summary: [values.category, docText(notes)].join(' ').slice(0, 100000) } })
      if (payload.notes) await syncInlineLinks(tx, userId, id, notes)
      const dateEntity = await ensureDateEntity(tx, userId, slot.date)
      await scheduleLinks(tx, userId, id, [dateEntity.id, values.activityId, values.bookId])
      return
    }
    if (action === 'time.delete') {
      if (slot.ruleId) {
        const rule = await tx.taskRule.findFirstOrThrow({ where: { id: slot.ruleId, userId } })
        const recurrence = rule.recurrence as Recurrence
        await tx.taskRule.update({ where: { id: rule.id }, data: recurrence.type === 'once' ? { archived: true } : {
          recurrence: { ...recurrence, exceptions: [...new Set([...(recurrence.exceptions ?? []), slot.date])] },
        } })
      }
      await tx.entity.delete({ where: { id } })
      return
    }
    throw new Error('Unknown timetable action.')
  }, { timeout: 20000 })
}
