// Згортуваний блок, що пам’ятає свій стан: окремо для кожного акаунта, між вкладками й запусками.
// id — сталий ідентифікатор на зразок «kingdom.editor.history», а не назва: однакові назви не конфліктують.
import React, { useEffect } from 'react';
import { usePref } from '../ui';

export default function Fold({ id, initial = false, onOpen, summary, summaryClass, children, className, anchor }: {
  id: string; initial?: boolean; onOpen?: () => void; summary: React.ReactNode; summaryClass?: string; children: React.ReactNode; className?: string; anchor?: string;
}) {
  const [open, setOpen] = usePref<boolean>(`fold:${id}`, initial);
  useEffect(() => { if (open) onOpen?.(); }, [open]);
  return (
    <details className={className} id={anchor} data-fold={id} open={open}
      onToggle={(e) => { if (e.target === e.currentTarget && e.currentTarget.open !== open) setOpen(e.currentTarget.open); }}>
      <summary className={summaryClass}>{summary}</summary>
      {children}
    </details>
  );
}
