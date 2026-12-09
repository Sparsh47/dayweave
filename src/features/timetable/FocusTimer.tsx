'use client'
import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw, Timer } from 'lucide-react'
import type { Slot } from './types'
import { useWorkspace } from '@/components/workspace'

type TimerState = { id: string; phase: 'focus'|'break'; end: number | null; seconds: number }
const fresh = (): TimerState => ({ id: '', phase: 'focus', end: null, seconds: 1500 })


export default function FocusTimer({ slots, active, now }: { slots: Slot[]; active?: Slot; now: Date }) {
  const { email } = useWorkspace()
  const storageKey = 'dayweave.focus.v1.' + email
  const [state, setState] = useState<TimerState>(fresh)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    function read() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || 'null')
        if (saved && typeof saved.id === 'string' && ['focus','break'].includes(saved.phase) && typeof saved.seconds === 'number' && (saved.end===null||Number.isFinite(saved.end))) setState(saved)
        else setState(fresh())
      } catch { setState(fresh()) }
    }
    read(); setReady(true)
    const listener = (event: StorageEvent) => { if(event.key === storageKey) read() }
    window.addEventListener('storage', listener)
    return () => window.removeEventListener('storage', listener)
  }, [storageKey])
  function update(next: TimerState) {
    setState(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* The timer still runs when storage is unavailable. */ }
  }
  const seconds = state.end === null ? state.seconds : Math.max(0, Math.ceil((state.end-now.getTime())/1000))
  const options = slots.filter(s=>!s.done || s.id===state.id)
  const id = options.some(s=>s.id===state.id) ? state.id : active?.id ?? options[0]?.id ?? ''
  const workingElsewhere = Boolean(state.end && state.id && !options.some(s=>s.id===state.id))
  const display = Math.floor(seconds/60).toString().padStart(2,'0')+':'+(seconds%60).toString().padStart(2,'0')
  function toggle() {
    if (state.end && seconds > 0) return update({...state, end:null, seconds})
    if (!seconds) {
      const phase = state.phase==='focus'?'break':'focus'
      const next = phase==='focus'?1500:300
      return update({id,phase,end:Date.now()+next*1000,seconds:next})
    }
    update({...state,id,end:Date.now()+seconds*1000})
  }
  return <section className="tt-focus">
    <h3><Timer size={17}/> Focus timer</h3>
    {workingElsewhere ? <small>Timer on another date</small> : <select aria-label="Focus block" value={id} disabled={!!state.end} onChange={e=>update({...fresh(),id:e.target.value})}>
      {!options.length && <option value="">No available blocks</option>}
      {options.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>}
    <div className="tt-timer-count">{display}</div>
    <div className="tt-focus-buttons"><button className="tt-primary" disabled={!ready||(!id&&!workingElsewhere)} onClick={toggle}>
      {state.end && seconds>0 ? <Pause size={14}/> : <Play size={14}/>}
      {state.end&&seconds>0?'Pause':!seconds?state.phase==='focus'?'Start break':'Start focus':state.phase==='focus'?'Start focus':'Start break'}</button>
      <button aria-label="Reset timer" className="tt-icon" onClick={()=>update({...fresh(),id})}><RotateCcw size={15}/></button></div>
    <small>{state.phase==='focus'?'25-minute focus session':'5-minute break'}</small>
  </section>
}
