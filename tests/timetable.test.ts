import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatClock, occursOn, positionBlocks, slotState, validDateKey, weekBounds } from '../src/features/timetable/engine'

test('recurrence uses civil days across leap days, interval cycles and exceptions', () => {
  assert.equal(validDateKey('2024-02-29'), true)
  assert.equal(validDateKey('2025-02-29'), false)
  assert.equal(occursOn('2024-02-28', { type:'interval', interval:2 }, '2024-03-01'), true)
  assert.equal(occursOn('2024-02-28', { type:'once' }, '2024-02-29'), false)
  assert.equal(occursOn('2024-02-28', { type:'weekly' }, '2024-03-06'), true)
  assert.equal(occursOn('2024-02-28', { type:'weekdays' }, '2024-03-02'), false)
  assert.equal(occursOn('2024-02-28', { type:'specific', weekdays:[1,3,5] }, '2024-03-04'), true)
  assert.equal(occursOn('2024-02-28', { type:'twice', weekdays:[2,5] }, '2024-03-01'), true)
  assert.equal(occursOn('2024-02-28', { type:'daily', exceptions:['2024-03-01'] }, '2024-03-01'), false)
  assert.equal(occursOn('2024-02-28', { type:'daily' }, '2024-02-27'), false)
})

test('grace, manual completion, flexible tasks and midnight use local-time boundaries', () => {
  const slot = { startMinute:540, duration:30, done:false }
  const time = (h:number,m:number)=>new Date(2026,11,9,h,m)
  assert.equal(slotState(slot,'2026-12-09',time(8,59)),'Upcoming')
  assert.equal(slotState(slot,'2026-12-09',time(9,0)),'Active')
  assert.equal(slotState(slot,'2026-12-09',time(9,30)),'Skipped')
  assert.equal(slotState(slot,'2026-12-09',time(9,44),15),'Active')
  assert.equal(slotState(slot,'2026-12-09',time(9,45),15),'Skipped')
  assert.equal(slotState({...slot,done:true},'2026-12-09',time(11,0)),'Done')
  assert.equal(slotState({...slot,startMinute:null},'2026-12-09',time(20,0)),'Flexible')
  assert.equal(slotState({...slot,startMinute:null},'2026-12-08',time(0,0)),'Skipped')
  assert.equal(slotState({...slot,startMinute:1410},'2026-12-08',time(0,5),10),'Active')
})

test('overlaps share lanes until the last overlapping block ends',()=>{
  const rows=[{startMinute:360,duration:90},{startMinute:390,duration:30},{startMinute:420,duration:60},{startMinute:480,duration:30}]
  assert.deepEqual(positionBlocks(rows).map(b=>[b.lane,b.count]),[[0,2],[1,2],[1,2],[0,1]])
  assert.deepEqual(weekBounds('2025-01-01'),{start:'2024-12-30',end:'2025-01-05'})
  assert.deepEqual(weekBounds('2025-01-01',true),{start:'2024-12-29',end:'2025-01-04'})
  assert.equal(formatClock(1440,'12h'),'12:00 am')
})
