import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { todayTaskSource } from '@/components/adaptive/TodayTaskLink';
import { taskRow } from '@/components/tasks/assignedTaskQueries';

const dateLabel = due => {
  if (!due) return 'No due date';
  const date = new Date(due.length === 10 ? `${due}T12:00:00Z` : due);
  return Number.isNaN(date.getTime()) ? due : new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', ...(due.length > 10 && { timeStyle: 'short' }), timeZone: 'Europe/London' }).format(date);
};
const label = value => String(value || '').replaceAll('_', ' ').replace(/^./, ch => ch.toUpperCase());

export default function TodayTaskDialog({ selection, userId, onClose, onComplete }) {
  const { item, to, trigger } = selection;
  const source = todayTaskSource(item), id = item.id || item.key.slice(source.entity.length + 1);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const record = useQuery({ queryKey: ['today-task-detail', userId, source.entity, id], enabled: !item.taskEntity, retry: false, queryFn: async () => taskRow(source, await base44.entities[source.entity].get(id)) });
  const task = item.taskEntity ? item : record.data;
  const canComplete = item.taskEntity && task?.status && !source.done.includes(task.status);
  const notes = task?.comments || task?.description || task?.notes;
  async function complete() {
    setBusy(true); setError('');
    try { await onComplete(task); onClose(); }
    catch (e) { setError(e.response?.data?.error || e.message || 'Unable to complete this task.'); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-y-auto break-words bg-card" onCloseAutoFocus={event => { if (trigger?.isConnected) { event.preventDefault(); trigger.focus({ preventScroll: true }); } }}>
      <DialogTitle className="pr-6">{task?.title || item.title}</DialogTitle>
      <DialogDescription>{source.label}{(item.projectName || item.project?.name) && ` · ${item.projectName || item.project.name}`}</DialogDescription>
      {!task && (record.isError ? <p role="alert" className="text-sm text-destructive">The task details could not be loaded. <button type="button" className="underline" onClick={() => record.refetch()}>Try again</button></p> : <p role="status" className="text-sm text-muted-foreground">Loading task details…</p>)}
      {task && <><dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted-foreground">Deadline</dt><dd>{dateLabel(task.due)}</dd></div>
        {task.status && <div><dt className="text-muted-foreground">Status</dt><dd>{label(task.status)}</dd></div>}
        {task.priority && <div><dt className="text-muted-foreground">Priority</dt><dd>{label(task.priority)}</dd></div>}
      </dl>{notes && <p className="whitespace-pre-wrap text-sm">{notes}</p>}</>}
      <div className="flex flex-wrap items-center gap-3">
        {canComplete && (confirm ? <><Button type="button" disabled={busy} onClick={complete}>{busy ? 'Saving…' : 'Confirm completion'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button></> : <Button type="button" variant="outline" onClick={() => setConfirm(true)}>Mark complete</Button>)}
        {to && !busy && <Link className="text-sm underline underline-offset-4" to={to}>Open source page</Link>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}