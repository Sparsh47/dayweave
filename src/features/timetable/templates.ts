export const builtInTemplates = [
  { id: 'builtin-weekday', name: 'Weekday', blocks: [
    { title:'Morning planning', category:'Personal', startMinute:480, duration:30 },
    { title:'Deep work', category:'Work', startMinute:540, duration:90 },
    { title:'Daily review', category:'Personal', startMinute:1020, duration:30 },
  ] },
  { id: 'builtin-deep-work', name: 'Deep work', blocks: [
    { title:'Choose a focus', category:'Work', startMinute:510, duration:30 },
    { title:'First focus session', category:'Work', startMinute:540, duration:90 },
    { title:'Walk and reflect', category:'Wellbeing', startMinute:630, duration:30 },
    { title:'Second focus session', category:'Work', startMinute:660, duration:90 },
  ] },
  { id: 'builtin-weekend', name:'Weekend', blocks: [
    { title:'Morning walk', category:'Wellbeing', startMinute:540, duration:30 },
    { title:'Read and take notes', category:'Reading', startMinute:600, duration:60 },
  ] },
]
