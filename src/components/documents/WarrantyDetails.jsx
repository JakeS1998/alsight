import React from "react";
import { formatDate, WARRANTY_STATUS } from "@/lib/portal";
import { ExternalLink } from "lucide-react";
import InlineDataverseField from '@/components/dataverse/InlineDataverseField';
import { useAuth } from '@/lib/AuthContext';

function Row({ label, value }) {
  return <div className="flex justify-between gap-2 text-xs"><span className="shrink-0 text-slate-500">{label}</span><div className="min-w-0 text-right text-slate-700"><InlineDataverseField label={label}>{value || "—"}</InlineDataverseField></div></div>;
}

export function WarrantyDetails({ warranty: w, accountMap, hideCommentsAndLinks = false }) {
  const { user } = useAuth();
  return (
    <div className="grid items-start gap-4 sm:grid-cols-3">
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Warranty & parties</p>
        <Row label="Warranty ID" value={w.warranty_id} />
        <Row label="Supplier" value={accountMap[w.supplier_id]?.name} />
        <Row label="Account" value={accountMap[w.account_id]?.name} />
        <Row label="Services" value={w.services} />
        <Row label="Beneficiary" value={({ council: 'Council', als: 'ALS', operator: 'Operator', trust: 'Trust' })[w.beneficiary] || w.beneficiary} />
        <Row label="Format" value={w.format === "deed" ? "Deed" : w.format} />
        {user?.role === 'bsm' && <>
          <Row label="Category" value={({ contractor: 'Contractor', consultant: 'Consultant', other: 'Other' })[w.category] || w.category} />
          <Row label="Warranty Status" value={WARRANTY_STATUS[w.warranty_status]?.label || w.warranty_status} />
        </>}
      </div>
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Dates & approval</p>
        <Row label="JCT Signed" value={formatDate(w.jct_signed)} />
        <Row label="Drafted" value={formatDate(w.drafted_date)} />
        <Row label="Warranty Due" value={formatDate(w.warranty_due)} />
        <Row label="Practical Completion" value={formatDate(w.practical_completion)} />
        <Row label="Reminder" value={formatDate(w.reminder_date)} />
        <Row label="Approval Status" value={w.approval_status} />
        <Row label="Approver" value={w.approvers_name} />
        <Row label="Approval Date" value={formatDate(w.approval_date)} />
        <Row label="Execution Date" value={formatDate(w.date_of_execution)} />
      </div>
      {!hideCommentsAndLinks && <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Comments & links</p>
        <InlineDataverseField field="approval_comments" label="Approval comments"><p className="whitespace-pre-line text-xs text-slate-600">Approval: {w.approval_comments || '—'}</p></InlineDataverseField>
        <InlineDataverseField field="comments" label="Comments"><p className="whitespace-pre-line text-xs text-slate-600">{w.comments || '—'}</p></InlineDataverseField>
        <InlineDataverseField field="link_to_file" label="File link">{w.link_to_file ? <a href={w.link_to_file} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"><ExternalLink className="h-3 w-3" /> View file</a> : <span className="text-xs text-muted-foreground">File: —</span>}</InlineDataverseField>
      </div>}
    </div>
  );
}