'use client'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, LayoutTemplate, ListChecks, Maximize2, Plus, Timer, Trash2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { useWorkspace } from '@/components/workspace'
import { clockMinute, formatClock, formatDuration, localDateKey, shiftDay, slotBounds, slotState, weekBounds, type SlotState } from './engine'
import Timeline from './Timeline'
import DocumentLoader from '@/components/document-loader'
import SlotEditor from './SlotEditor'
import TimetableDialog from './dialog'
import FocusTimer from './FocusTimer'
import { builtInTemplates } from './templates'
import type { Slot } from './types'
import './timetable.css'

const dateLabel=(key:string, options:Intl.DateTimeFormatOptions)=>new Date(key+'T12:00:00').toLocaleDateString(undefined,options)
type Tool = 'templates'|'recap'|'analytics'
type Editor = { minute: number | null } | { slot: Slot }

export default function Timetable() {
  const { data, mutate, selection, navigate, date, setDate } = useWorkspace()
  const [now,setNow]=useState(()=>new Date()), [full,setFull]=useState(false)
  const [localEditor,setEditor]=useState<Editor|null>(null), [tool,setTool]=useState<Tool|null>(null)
  const [templateName,setTemplateName]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('')
  const touch=useRef<{x:number;y:number}|null>(null)
  useEffect(()=>{const id=window.setInterval(()=>setNow(new Date()),1000);return ()=>window.clearInterval(id)},[])
  const prefs=data.settings
  const step=[15,30,60].includes(prefs.granularity)?prefs.granularity:30
  const grace=prefs.skipGrace??0, clock=prefs.timeFormat??'24h'
  const start=Number(prefs.startMinute??360),end=Math.min(1440,Number(prefs.endMinute??1410)+step)
  const all:Slot[]=data.slots, slots=all.filter(s=>s.date===date)
  const state=(s:Slot):SlotState=>slotState(s,s.date,now,grace)
  const active=slots.filter(s=>state(s)==='Active').sort((a,b)=>(b.startMinute??0)-(a.startMinute??0))[0]
  const until=active?Math.max(0,Math.ceil((slotBounds(date,active.startMinute??0,active.duration).end.getTime()-now.getTime())/1000)):0
  const countdown=Math.floor(until/60)+':'+String(until%60).padStart(2,'0')
  const done=slots.filter(s=>s.done),skipped=slots.filter(s=>state(s)==='Skipped'),remaining=slots.length-done.length-skipped.length
  const booked=slots.reduce((n,s)=>n+s.duration,0)
  const flexible=slots.filter(s=>s.startMinute===null)
  const selected=all.find(s=>s.id===selection)
  useEffect(()=>{if(selected&&selected.date!==date)setDate(selected.date)},[selected?.date,selected?.id,date,setDate])
  const externalNew=selection==='new'||selection?.startsWith('new:')
  const firstStart=Math.min(1440-step,Math.ceil(start/step)*step)
  const nextStart=Math.min(1440-step,Math.max(firstStart,Math.ceil(clockMinute(now)/step)*step))
  const editor:Editor|null=externalNew?{minute:date===localDateKey(now)?nextStart:firstStart}:selected?{slot:selected}:localEditor
  const parts=selection?.split(':')??[]
  function closeEditor(){setEditor(null);if(selection)navigate('timetable')}
  function changeDay(key:string){if(!key)return;if(selection)navigate('timetable');setEditor(null);setDate(key)}
  function show(t:Tool){setError('');setTool(t)}
  async function toggle(slot:Slot){
    try{await mutate('time.done',{id:slot.id,done:!slot.done},snapshot=>({...snapshot,slots:snapshot.slots.map(s=>s.id===slot.id?{...s,done:!slot.done}:s)}))}
    catch(e){setError(e instanceof Error?e.message:'Could not update this block.')}
  }
  async function move(slot:Slot,startMinute:number,duration:number){
    try{await mutate('time.move',{id:slot.id,startMinute,duration},snapshot=>({...snapshot,slots:snapshot.slots.map(s=>s.id===slot.id?{...s,startMinute,duration}:s)}))}
    catch(e){setError(e instanceof Error?e.message:'Could not reschedule this block.')}
  }
  async function template(action:string,payload:Record<string,unknown>){
    setBusy(true);setError('')
    try{await mutate('time.template.'+action,payload);if(action==='apply')setTool(null);if(action==='save')setTemplateName('')}
    catch(e){setError(e instanceof Error?e.message:'Could not update the template.')}
    finally{setBusy(false)}
  }
  const bounds=weekBounds(date,prefs.weekStart==='sunday')
  const spent=new Map<string,number>()
  for(const s of all)if(s.date>=bounds.start&&s.date<=bounds.end&&s.done)spent.set(s.category,(spent.get(s.category)??0)+s.duration)
  const categories=[...spent].sort((a,b)=>b[1]-a[1])
  const total=categories.reduce((n,[,minutes])=>n+minutes,0)
  return <div className="tt-page" onTouchStart={e=>{if((e.target as HTMLElement).closest('button,input,select,.tt-timeline-scroll'))return;const p=e.touches[0];touch.current={x:p.clientX,y:p.clientY}}} onTouchEnd={e=>{if(!touch.current)return;const p=e.changedTouches[0],dx=p.clientX-touch.current.x,dy=p.clientY-touch.current.y;touch.current=null;if(Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*2)changeDay(shiftDay(date,dx>0?-1:1))}}>
    <header className="tt-header"><div><h1>Daily timetable</h1></div><button className="tt-primary" onClick={()=>setEditor({minute:date===localDateKey(now)?nextStart:firstStart})}><Plus size={17}/> Add block</button></header>
    <section className="tt-progress" aria-label="Daily progress">
      <div className="tt-live-clock"><Clock3 size={17}/><strong>{formatClock(clockMinute(now),clock)}</strong><span>Local time</span></div>
      <div className="tt-progress-main"><div className="tt-progress-labels"><span><i className="tt-swatch done"/>{done.length} done</span><span><i className="tt-swatch skipped"/>{skipped.length} skipped</span><span><i className="tt-swatch remaining"/>{remaining} remaining</span></div>
        <div className="tt-progress-bar"><motion.span className="done" animate={{width:(slots.length?done.length/slots.length*100:0)+'%'}}/><motion.span className="skipped" animate={{width:(slots.length?skipped.length/slots.length*100:0)+'%'}}/></div></div>
      <div className="tt-active-clock"><Timer size={16}/><span>{active?<><strong>{countdown}</strong> · {active.title}</>:'No active block'}</span></div>
    </section>
    <div className="tt-workarea"><main className="tt-schedule-card">
      <div className="tt-day-heading"><div><small>{dateLabel(date,{weekday:'long'})}</small><h2>{dateLabel(date,{month:'long',day:'numeric',year:'numeric'})}</h2></div>
        <div className="tt-navigation"><button className="tt-icon" aria-label="Previous day" onClick={()=>changeDay(shiftDay(date,-1))}><ChevronLeft size={17}/></button>
          <button className="tt-today" onClick={()=>changeDay(localDateKey(now))}>Today</button><label className="tt-date-picker"><CalendarDays size={16}/><input aria-label="Choose timetable date" type="date" value={date} onChange={e=>changeDay(e.target.value)}/></label>
          <button className="tt-icon" aria-label="Next day" onClick={()=>changeDay(shiftDay(date,1))}><ChevronRight size={17}/></button></div></div>
      <div className="tt-calendar-tools"><span>{slots.length} {slots.length===1?'block':'blocks'} · {formatDuration(booked)} planned</span><button aria-pressed={full} onClick={()=>setFull(!full)}><Maximize2 size={13}/>{full?'Waking hours':'Full day'}</button></div>
      <Timeline slots={slots} date={date} now={now} step={step} start={full?0:start} end={full?1440:end} grace={grace} clock={clock} onAdd={minute=>setEditor({minute})} onEdit={slot=>setEditor({slot})} onDone={slot=>void toggle(slot)} onMove={(s,t,d)=>void move(s,t,d)}/>
    </main><aside className="tt-aside">
      <section className="tt-flexible"><h3><ListChecks size={17}/> Flexible tasks</h3>
        {!flexible.length && <p>No flexible tasks for this day.</p>}
        {flexible.map(s=><div className="tt-flex-item" key={s.id}><button aria-label={(s.done?'Mark incomplete: ':'Complete: ')+s.title} aria-pressed={s.done} className="tt-check" onClick={()=>void toggle(s)}>{s.done&&<Check size={13}/>}</button><button onClick={()=>setEditor({slot:s})}>{s.title}<small>{s.category} · {formatDuration(s.duration)}</small></button></div>)}
        <button className="tt-inline" onClick={()=>setEditor({minute:null})}><Plus size={15}/> Add flexible task</button></section>
      <FocusTimer slots={slots} active={active} now={now}/>
      <section className="tt-tool-list">{([{kind:'templates',icon:LayoutTemplate,name:'Day templates'},{kind:'recap',icon:ListChecks,name:'Daily recap'},{kind:'analytics',icon:BarChart3,name:'Weekly analytics'}] as const).map(({kind,icon:Icon,name})=><button key={kind} onClick={()=>show(kind)}><Icon size={16}/>{name}<ArrowRight size={14}/></button>)}</section>
    </aside></div>
    {!tool&&error&&<p role="alert" className="tt-error">{error}</p>}
    {editor && ('slot' in editor
      ? <DocumentLoader key={editor.slot.id} kind="slot" id={editor.slot.id} notes={editor.slot.notes}
          fallback={status => <TimetableDialog title={editor.slot.title} onClose={closeEditor}>{status}</TimetableDialog>}>
          {notes => <SlotEditor slot={{...editor.slot, notes}} day={editor.slot.date} minute={null} onClose={closeEditor}/>}
        </DocumentLoader>
      : <SlotEditor key={date+':'+editor.minute} day={date} minute={editor.minute} preselect={parts.length===3?{kind:parts[1],id:parts[2]}:undefined} onClose={closeEditor}/>)}
    {tool&&<TimetableDialog title={tool==='templates'?'Day templates':tool==='analytics'?'Weekly time by category':'Daily recap'} onClose={()=>setTool(null)}>
      {tool==='templates'&&<div className="tt-form"><div className="tt-templates">{[...builtInTemplates,...data.templates].map(t=><div key={t.id}><span><strong>{t.name}</strong><small>{Array.isArray(t.blocks)?t.blocks.length:0} blocks</small></span><button className="tt-secondary" disabled={busy} onClick={()=>void template('apply',{id:t.id,date})}>Apply</button>{!t.id.startsWith('builtin-')&&<button aria-label={'Delete template '+t.name} className="tt-icon" disabled={busy} onClick={()=>void template('delete',{id:t.id})}><Trash2 size={14}/></button>}</div>)}</div>
        <label>Save this day as a template<input value={templateName} onChange={e=>setTemplateName(e.target.value)} maxLength={80} placeholder="Template name"/></label><button className="tt-primary" disabled={busy||!templateName.trim()||!slots.length} onClick={()=>void template('save',{date,name:templateName})}>Save template</button></div>}
      {tool==='recap'&&<div className="tt-form"><p>{dateLabel(date,{weekday:'long',month:'long',day:'numeric'})} · {formatDuration(done.reduce((n,s)=>n+s.duration,0))} completed</p>
        <div className="tt-recap-stats">{[[done.length,'Done'],[skipped.length,'Skipped'],[remaining,'Remaining']].map(([n,label])=><div key={label}><strong>{n}</strong><small>{label}</small></div>)}</div>
        {!slots.length&&<p>No blocks scheduled.</p>}{[...slots].sort((a,b)=>(a.startMinute??1440)-(b.startMinute??1440)).map(s=><button className="tt-recap-row" key={s.id} onClick={()=>{setTool(null);setEditor({slot:s})}}><span>{s.title}</span><small>{state(s)} · {formatDuration(s.duration)}</small></button>)}</div>}
      {tool==='analytics'&&<div className="tt-form"><p>{dateLabel(bounds.start,{month:'short',day:'numeric'})} – {dateLabel(bounds.end,{month:'short',day:'numeric'})} · {formatDuration(total)} completed</p>
        {!categories.length&&<p>Complete a block to see time spent by category.</p>}{categories.map(([name,min])=><div className="tt-category" key={name}><div><strong>{name}</strong><small>{formatDuration(min)}</small></div><div className="tt-progress-bar"><span className="done" style={{width:min/Math.max(1,total)*100+'%'}}/></div></div>)}</div>}
      {error&&<p role="alert" className="tt-error">{error}</p>}
    </TimetableDialog>}
  </div>
}
