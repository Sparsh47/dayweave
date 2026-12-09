import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceClock, reminderIsDue } from '../src/features/reminders/timing'

test('device local time supports non-hour offsets and arbitrary slot minutes across midnight', () => {
  const clock = deviceClock('Asia/Kathmandu')
  const now = new Date('2026-12-09T18:10:00Z')
  assert.deepEqual(clock.candidateDates(now), ['2026-12-09','2026-12-10'])
  assert.equal(clock.startAt('2026-12-10', 0).toISOString(), '2026-12-09T18:15:00.000Z')
  assert.equal(clock.startAt('2026-12-10', 7).toISOString(), '2026-12-09T18:22:00.000Z')
  assert.throws(() => deviceClock('MadeUp/Zone'))
})

test('ten-minute window admits delayed runs but excludes past or distant starts', () => {
  const start = new Date('2026-12-09T09:30:00Z')
  assert.equal(reminderIsDue(start, new Date('2026-12-09T09:19:59.999Z')), false)
  assert.equal(reminderIsDue(start, new Date('2026-12-09T09:20:00Z')), true)
  assert.equal(reminderIsDue(start, new Date('2026-12-09T09:29:59Z')), true)
  assert.equal(reminderIsDue(start, start), false)
  assert.equal(reminderIsDue(start, new Date('2026-12-09T09:31:00Z')), false)
})

test('spring gaps move forward and fall folds use their first occurrence in the subscription timezone', () => {
  const ny = deviceClock('America/New_York')
  assert.equal(ny.startAt('2026-03-08', 150).toISOString(), '2026-03-08T07:30:00.000Z')
  assert.equal(ny.startAt('2026-11-01', 90).toISOString(), '2026-11-01T05:30:00.000Z')
  assert.equal(reminderIsDue(ny.startAt('2026-11-01', 90), new Date('2026-11-01T06:20:00Z')), false)
  const lordHowe = deviceClock('Australia/Lord_Howe')
  assert.equal(lordHowe.startAt('2026-10-04', 135).toISOString(), '2026-10-03T15:45:00.000Z')
  assert.equal(lordHowe.startAt('2026-04-05', 105).toISOString(), '2026-04-04T14:45:00.000Z')
})
