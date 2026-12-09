'use client'
import { useRef, useState, type PointerEvent } from 'react'
import { Check, GripVertical, MoveVertical, Plus } from 'lucide-react'
import { motion } from 'framer-motion'
import { clockMinute, formatClock, localDateKey, positionBlocks, slotBounds, slotState } from './engine'
import type { Slot } from './types'

type Drag = { id: string; mode:'move'|'resize'; y:number; start:number; duration:number; offset:number }
const rowHeight = 46

export default function Timeline({ slots, date, now, step, start, end, grace, clock, onAdd, onEdit, onDone, onMove }: {
  slots: Slot[]; date:string; now:Date; step:number; start:number; end:number; grace:number; clock:string
  onAdd:(minute:number)=>void; onEdit:(slot:Slot)=>void; onDone:(slot:Slot)=>void; onMove:(slot:Slot,startMinute:number,duration:number)=>void
}) {
  const [drag, setDrag] = useState<Drag|null>(null)
  const liveDrag = useRef<Drag|null>(null)
  const today = localDateKey(now)===date, minute=clockMinute(now)+now.getSeconds()/60
  type Scheduled = Slot & { startMinute: number }
  const scheduled = slots.filter((s):s is Scheduled=>s.startMinute!==null)
  const top=Math.max(0,Math.floor(Math.min(start,...scheduled.map(s=>s.startMinute))/step)*step)
  const bottom=Math.min(1440,Math.max(top+step,Math.ceil(Math.max(end,...scheduled.map(s=>s.startMinute+s.duration))/step)*step))
  const ticks = Array.from({length:(bottom-top)/step},(_,i)=>top+i*step)
  const scale=rowHeight/step, y=(n:number)=>(n-top)*scale
  function begin(event:PointerEvent<HTMLButtonElement>,slot:Scheduled,mode:Drag['mode']) {
    if(event.button!==0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const next={id:slot.id,mode,y:event.clientY,start:slot.startMinute,duration:slot.duration,offset:0}
    liveDrag.current=next; setDrag(next)
  }
  function move(event:PointerEvent<HTMLButtonElement>) {
    const current=liveDrag.current
    if(!current) return
    let offset=Math.round((event.clientY-current.y)/rowHeight)*step
    offset=current.mode==='move'?Math.max(top-current.start,Math.min(bottom-current.start-current.duration,offset)):
      Math.max(step-current.duration,Math.min(bottom-current.start-current.duration,offset))
    liveDrag.current={...current,offset};setDrag(liveDrag.current)
  }
  function finish(slot:Scheduled,cancel=false) {
    const current=liveDrag.current
    liveDrag.current=null;setDrag(null)
    if(!cancel && current?.offset) onMove(slot, current.start+(current.mode==='move'?current.offset:0),current.duration+(current.mode==='resize'?current.offset:0))
  }
  return <div className="tt-timeline-scroll" aria-label="Time grid"><div className="tt-timeline" style={{height:ticks.length*rowHeight}}>
    {ticks.map(t=><div className="tt-tick" key={t} style={{top:y(t),height:rowHeight}}>
      <span className="tt-tick-label">{formatClock(t,clock)}</span>
      <button className="tt-free" aria-label={'Schedule a block at '+formatClock(t,clock)} onClick={()=>onAdd(t)}><Plus size={15}/></button>
    </div>)}
    <div className="tt-lanes">{positionBlocks(scheduled).map(({slot,lane,count})=>{
      const state=slotState(slot,date,now,grace), current=drag?.id===slot.id?drag:null
      const minute=slot.startMinute+(current?.mode==='move'?current.offset:0), duration=slot.duration+(current?.mode==='resize'?current.offset:0)
      const compact=duration*scale<62
      const bounds=slotBounds(date,minute,duration)
      return <article key={slot.id} className={'tt-block tt-'+state.toLowerCase()+(compact?' tt-short':'')+(current?' tt-dragging':'')}
        style={{top:y(minute)+1,height:Math.max(17,duration*scale-3),left:(lane*100/count)+'%',width:'calc('+100/count+'% - 5px)'}}>
        <button className="tt-check" aria-label={(slot.done?'Mark incomplete: ':'Complete: ')+slot.title} aria-pressed={slot.done} onClick={()=>onDone(slot)}>{slot.done&&<motion.span initial={{scale:.7}} animate={{scale:1}}><Check size={13}/></motion.span>}</button>
        <button className="tt-block-body" onClick={()=>onEdit(slot)} aria-label={'Edit '+slot.title}>
          <strong>{slot.title}</strong><small>{formatClock(clockMinute(bounds.start),clock)}–{formatClock(clockMinute(bounds.end),clock)} · {slot.category} · {state}</small></button>
        <div className="tt-drag-controls">{(['move','resize'] as const).map(mode=><button key={mode} className="tt-handle" title={mode==='move'?'Drag to move; open block to set time':'Drag to resize; open block to set duration'} aria-label={(mode==='move'?'Move ':'Resize ')+slot.title}
          onPointerDown={e=>begin(e,slot,mode)} onPointerMove={move} onPointerUp={()=>finish(slot)} onPointerCancel={()=>finish(slot,true)}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onEdit(slot)}}}>{mode==='move'?<GripVertical size={13}/>:<MoveVertical size={13}/>}</button>)}</div>
      </article>
    })}</div>
    {today&&minute>=top&&minute<bottom&&<div className="tt-now" style={{top:y(minute)}}><span/></div>}
  </div></div>
}
