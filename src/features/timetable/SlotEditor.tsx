'use client'
import { useState } from 'react'
import { Check, Clock3, CalendarDays, Trash2 } from 'lucide-react'
import { useWorkspace } from '@/components/workspace'
import RichEditor from '@/components/rich-editor'
import LinkedItems from '@/components/linked-items'
import TimetableDialog from './dialog'
import { formatClock, recurrenceLabels, type RecurrenceType } from './engine'
import type { Slot } from './types'

const week = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function SlotEditor({ slot, day, minute, preselect, onClose }: {
  slot?: Slot; day: string; minute: number | null; preselect?: { kind: string; id: string }; onClose: () => void
}) {
  const { data, mutate } = useWorkspace()
  const step = Number(data.settings.granularity) || 30
  const habit = preselect?.kind === 'activity' ? data.activities.find(item => item.id === preselect.id) : undefined
  const book = preselect?.kind === 'book' ? data.books.find(item => item.id === preselect.id) : undefined
  const [title, setTitle] = useState(slot?.title ?? habit?.name ?? (book ? 'Read ' + book.title : ''))
  const [category, setCategory] = useState(slot?.category ?? habit?.category ?? (book ? 'Reading' : 'Personal'))
  const [flexible, setFlexible] = useState(slot ? slot.startMinute === null : minute === null)
  const [start, setStart] = useState(slot?.startMinute ?? minute ?? Number(data.settings.startMinute ?? 360))
  const [duration, setDuration] = useState(slot?.duration ?? step)
  const [repeat, setRepeat] = useState<RecurrenceType>('once')
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay()
  const [days, setDays] = useState<number[]>([weekday, (weekday + 3) % 7])
  const [interval, setIntervalDays] = useState(2)
  const [activityId, setActivity] = useState(slot?.activityId ?? (preselect?.kind === 'activity' ? preselect.id : ''))
  const [bookId, setBook] = useState(slot?.bookId ?? (preselect?.kind === 'book' ? preselect.id : ''))
  const [notes, setNotes] = useState(slot?.notes ?? { type: 'doc', content: [{ type: 'paragraph' }] })
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirmDelete, setConfirmDelete] = useState(false)
  const options = Array.from({length: 1440 / step}, (_, i) => i * step)
  if (!options.includes(start)) options.push(start)
  const durations = Array.from({length: 1440 / step}, (_, i) => (i + 1) * step)
  if (!durations.includes(duration)) durations.push(duration)
  async function save() {
    setError('')
    if (!title.trim()) { setError('Give this block a title.'); return }
    if (!flexible && start + duration > 1440) { setError('Choose a time and duration that fit within this day.'); return }
    if ((repeat === 'twice' && days.length !== 2) || (repeat === 'specific' && !days.length)) { setError('Select ' + (repeat === 'twice' ? 'exactly two days.' : 'at least one day.')); return }
    const payload = { id: slot?.id, date: day, title, category, startMinute: flexible ? null : start, duration, activityId: activityId || null, bookId: bookId || null, notes,
      recurrence: { type: repeat, weekdays: days, interval } }
    setBusy(true)
    try { await mutate(slot ? 'time.edit' : 'time.create', payload); onClose() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save the block.') }
    finally { setBusy(false) }
  }
  async function remove() {
    if (!slot) return
    setBusy(true)
    try { await mutate('time.delete', {id: slot.id}); onClose() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not remove the block.') }
    finally { setBusy(false) }
  }
  const sourceRule = data.rules.find(r => r.id === slot?.ruleId)
  const recurrenceType = (sourceRule?.recurrence as { type?: RecurrenceType } | null)?.type
  return <TimetableDialog title={slot ? 'Edit block' : 'Schedule a block'} onClose={onClose}>
    <div className="tt-form">
      <label>Block title<input autoFocus maxLength={180} value={title} placeholder="What would you like to do?" onChange={e=>setTitle(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter') void save() }}/></label>
      <label>Category<input maxLength={60} list="tt-categories" value={category} onChange={e=>setCategory(e.target.value)} /><datalist id="tt-categories">{Array.from(new Set<string>(['Personal','Work','Reading','Wellbeing',...data.slots.map((s:any)=>s.category)])).map(c=><option key={c} value={c}/>)}</datalist></label>
      <fieldset className="tt-fieldset"><legend>Time assignment</legend><div className="tt-choice">
        <button type="button" aria-pressed={!flexible} onClick={()=>setFlexible(false)}><Clock3 size={15}/> Scheduled</button>
        <button type="button" aria-pressed={flexible} onClick={()=>setFlexible(true)}><CalendarDays size={15}/> Flexible</button>
      </div></fieldset>
      <div className="tt-form-pair">{!flexible && <label>Start time<select value={start} onChange={e=>setStart(Number(e.target.value))}>{options.sort((a,b)=>a-b).map(n=><option value={n} key={n}>{formatClock(n,data.settings.timeFormat)}</option>)}</select></label>}
        <label>Duration<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{durations.sort((a,b)=>a-b).map(n=><option value={n} key={n}>{n} min</option>)}</select></label></div>
      {!slot ? <><label>Repeat<select value={repeat} onChange={e=>setRepeat(e.target.value as RecurrenceType)}>{Object.entries(recurrenceLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        {(repeat==='twice'||repeat==='specific') && <div className="tt-weekdays">{week.map((name,i)=><button key={name} aria-pressed={days.includes(i)} onClick={()=>setDays(d=>d.includes(i)?d.filter(x=>x!==i):[...d,i])}>{name}</button>)}</div>}
        {repeat==='interval' && <label>Repeat every (days)<input type="number" min={1} max={365} value={interval} onChange={e=>setIntervalDays(Number(e.target.value))}/></label>}</> :
        recurrenceType && recurrenceType !== 'once' && <p className="tt-hint">Repeats {recurrenceLabels[recurrenceType]?.toLowerCase()}. Edits apply to this date.</p>}
      <div className="tt-form-pair"><label>Linked habit<select value={activityId} onChange={e=>setActivity(e.target.value)}><option value="">None</option>{data.activities.filter((a:any)=>!a.archived||a.id===activityId).map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Linked book<select value={bookId} onChange={e=>setBook(e.target.value)}><option value="">None</option>{data.books.map((b:any)=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label></div>
      {slot && <><div className="tt-note"><div className="tt-label">Notes or reason for skipping</div><RichEditor value={notes} onChange={setNotes} sourceId={slot.id}/></div>
        <LinkedItems entityId={slot.id}/></>}
      {error && <p className="tt-error" role="alert">{error}</p>}
      <div className="tt-actions">
        {slot && <button className="tt-secondary tt-danger" disabled={busy} onClick={()=>confirmDelete?void remove():setConfirmDelete(true)}><Trash2 size={15}/>{confirmDelete?'Confirm removal':'Remove block'}</button>}
        <button className="tt-primary" disabled={busy} onClick={()=>void save()}><Check size={16}/>{busy?'Saving…':slot?'Save changes':'Create block'}</button>
      </div>
    </div>
  </TimetableDialog>
}
