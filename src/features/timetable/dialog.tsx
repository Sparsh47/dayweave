'use client'
import { type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'

export default function TimetableDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <Dialog.Root open onOpenChange={value => { if (!value) onClose() }}>
    <Dialog.Portal><Dialog.Overlay className="tt-overlay" />
      <Dialog.Content className="tt-dialog" aria-describedby={undefined}>
        <div className="tt-dialog-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="tt-icon" aria-label="Close"><X size={18}/></Dialog.Close></div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
