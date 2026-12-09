import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { materializeDay } from '@/features/timetable/server'
import { deviceClock, reminderIsDue, reminderLeadMs } from './timing'
import { sendReminder } from './push'

const pageSize = 64
const parallelSends = 4
const maxAttempts = 4
const leaseMs = 60_000
type Clock = () => Date
type Device = { id: string; userId: string; timezone: string }
type Candidate = { id: string; dueAt: Date }
type Counts = { subscriptions: number; queued: number; sent: number; retried: number; expired: number; removed: number; failed: number }
type Transport = (subscription: { endpoint: string; p256dh: string; auth: string }, payload: {title: string; body: string; url: string; tag: string}, ttlSeconds: number) => Promise<unknown>

async function collectCandidates(device: Device, now: Date, materialized: Set<string>) {
  const clock = deviceClock(device.timezone)
  const dates = clock.candidateDates(now)
  for (const date of dates) {
    const key = JSON.stringify([device.userId, date])
    if (!materialized.has(key)) {
      // A repeated task needs an occurrence even when no browser has opened this day.
      await materializeDay(device.userId, date)
      materialized.add(key)
    }
  }
  const candidates: Candidate[] = []
  let cursor: string | undefined
  do {
    const slots = await db.timeSlot.findMany({
      where: { userId: device.userId, date: { in: dates }, done: false, startMinute: { not: null }, ...(cursor ? { id: { gt: cursor } } : {}) },
      select: { id: true, date: true, startMinute: true }, orderBy: { id: 'asc' }, take: pageSize,
    })
    for (const slot of slots) {
      const dueAt = clock.startAt(slot.date, slot.startMinute!)
      if (reminderIsDue(dueAt, now)) candidates.push({ id: slot.id, dueAt })
    }
    cursor = slots.length === pageSize ? slots[slots.length - 1].id : undefined
  } while (cursor)
  return candidates
}

async function enqueue(now: Date, counts: Counts) {
  const seenDays = new Set<string>()
  const cache = new Map<string, Candidate[]>()
  let cursor: string | undefined
  do {
    const devices: Device[] = await db.pushSubscription.findMany({
      where: cursor ? { id: { gt: cursor } } : {}, select: { id: true, userId: true, timezone: true },
      orderBy: { id: 'asc' }, take: pageSize,
    })
    for (const device of devices) {
      counts.subscriptions++
      const key = JSON.stringify([device.userId, device.timezone])
      let candidates = cache.get(key)
      if (!candidates) {
        try { candidates = await collectCandidates(device, now, seenDays) }
        catch (error) { if (error instanceof RangeError) { counts.failed++; continue } throw error }
        cache.set(key, candidates)
      }
      for (let i = 0; i < candidates.length; i += pageSize) {
        const values = candidates.slice(i, i + pageSize).map(item => Prisma.sql`(${randomUUID()}, ${item.id}, ${item.dueAt}::timestamp)`)
        // Joining live rows allows a subscription or slot to disappear during enumeration.
        counts.queued += await db.$executeRaw`
          INSERT INTO "ReminderDelivery" ("id", "subscriptionId", "slotId", "dueAt", "updatedAt")
          SELECT v.id, d.id, s.id, v.due_at, ${now}
          FROM (VALUES ${Prisma.join(values)}) AS v(id, slot_id, due_at)
          JOIN "TimeSlot" s ON s.id = v.slot_id AND s."userId" = ${device.userId} AND NOT s.done
          JOIN "PushSubscription" d ON d.id = ${device.id} AND d."userId" = s."userId"
          ON CONFLICT ("subscriptionId", "slotId", "dueAt") DO NOTHING`
      }
    }
    cursor = devices.length === pageSize ? devices[devices.length - 1].id : undefined
  } while (cursor)
}

const eligible = (now: Date): Prisma.ReminderDeliveryWhereInput => ({
  state: { in: ['pending', 'sending'] }, attempts: { lt: maxAttempts },
  dueAt: { gt: now, lte: new Date(now.getTime() + reminderLeadMs) },
  OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
})

function retryDelay(attempt: number, error: unknown, now: Date) {
  const headers = (error as {headers?: Record<string, string>} | null)?.headers
  const header = headers?.['retry-after']
  const seconds = header ? Number(header) : NaN
  const providerDelay = Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - now.getTime() : 0
  return Math.max(30_000 * 2 ** (attempt - 1), Number.isFinite(providerDelay) ? providerDelay : 0)
}

async function deliver(id: string, now: Clock, send: Transport, counts: Counts) {
  const claimedAt = now()
  const [claim] = await db.reminderDelivery.updateManyAndReturn({
    select: { attempts: true },
    where: { id, ...eligible(claimedAt) },
    data: { state: 'sending', attempts: { increment: 1 }, leaseUntil: new Date(claimedAt.getTime() + leaseMs) },
  })
  if (!claim) return
  const job = await db.reminderDelivery.findUnique({ where: { id }, include: { subscription: true, slot: true } })
  if (!job || job.state !== 'sending' || job.attempts !== claim.attempts) return
  const { slot, subscription } = job
  const token = { id, attempts: claim.attempts, state: 'sending' }
  const current = now()
  // Re-evaluate edits, completion, timezone changes and expiry immediately before sending.
  if (slot.userId !== subscription.userId || slot.done || slot.startMinute === null ||
    !reminderIsDue(job.dueAt, current) || deviceClock(subscription.timezone).startAt(slot.date, slot.startMinute).getTime() !== job.dueAt.getTime()) {
    await db.reminderDelivery.deleteMany({ where: token })
    counts.expired++
    return
  }
  const left = job.dueAt.getTime() - current.getTime()
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: subscription.timezone }).format(job.dueAt)
  const query = new URLSearchParams({ view: 'timetable', date: slot.date, item: slot.id })
  try {
    await send(subscription, {
      title: slot.title, body: 'Starts at ' + time + ' · ' + slot.category,
      url: '/?' + query.toString(), tag: 'dayweave-block-' + slot.id,
    }, Math.floor(left / 1000))
  } catch (error) {
    const status = Number((error as {statusCode?: number} | null)?.statusCode)
    if (status === 404 || status === 410) {
      // If the browser replaced its credentials while this request was in flight, keep the new registration.
      const removed = await db.pushSubscription.deleteMany({ where: { id: subscription.id, updatedAt: subscription.updatedAt } })
      counts.removed += removed.count
      if (!removed.count) await db.reminderDelivery.deleteMany({ where: token })
      return
    }
    const finished = now()
    const nextTry = new Date(finished.getTime() + retryDelay(job.attempts, error, finished))
    const retryable = !status || status >= 500 || [408, 425, 429].includes(status)
    const retry = retryable && job.attempts < maxAttempts && nextTry < job.dueAt
    await db.reminderDelivery.updateMany({ where: token, data: { state: retry ? 'pending' : 'failed', leaseUntil: retry ? nextTry : null } })
    if (retry) counts.retried++
    else counts.failed++
    return
  }
  await db.reminderDelivery.updateMany({ where: token, data: { state: 'sent', sentAt: now(), leaseUntil: null } })
  counts.sent++
}

export async function dispatchReminders(options: { now?: Clock; send?: Transport } = {}) {
  const now = options.now ?? (() => new Date())
  const send = options.send ?? sendReminder
  const counts: Counts = { subscriptions: 0, queued: 0, sent: 0, retried: 0, expired: 0, removed: 0, failed: 0 }
  const initial = now()
  await db.reminderDelivery.deleteMany({ where: { dueAt: { lt: new Date(initial.getTime() - 30 * 86_400_000) } } })
  const expired = await db.reminderDelivery.updateMany({
    where: { dueAt: { lte: initial }, OR: [{ state: 'pending' }, { state: 'sending', leaseUntil: { lte: initial } }] },
    data: { state: 'expired', leaseUntil: null },
  })
  counts.expired += expired.count
  await enqueue(initial, counts)
  // Limit outgoing traffic per invocation. Later scheduler ticks pick up pending work.
  const deadline = Date.now() + 30_000
  for (let handled = 0; handled < pageSize && Date.now() < deadline; handled += parallelSends) {
    const jobs = await db.reminderDelivery.findMany({ where: eligible(now()), orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: parallelSends, select: { id: true } })
    if (!jobs.length) break
    await Promise.all(jobs.map(job => deliver(job.id, now, send, counts)))
  }
  return counts
}
