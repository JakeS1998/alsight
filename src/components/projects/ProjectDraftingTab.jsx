import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import isPreConstructionDocument, { isLetterOfIntent } from '@/components/documents/isPreConstructionDocument';
import { LegalDocumentCard } from "@/components/documents/LegalDocumentCard";
import { DMACard } from "@/components/documents/DMACard";
import { JCTCard } from "@/components/documents/JCTCard";
import RibaReportLink from '@/components/projects/RibaReportLink';
import agreementNames from '@/components/projects/agreementNames';
import frameworkAgreementRoute from '@/components/delivery/frameworkAgreementRoute';
import ProjectEmptyState from '@/components/projects/ProjectEmptyState';
import PQDocumentLink from '@/components/questionnaire/PQDocumentLink';
import DocumentStageMarker from '@/components/documents/DocumentStageMarker';
import {
  FileSearch, FileCheck, UserCheck, Gavel, FilePlus,
} from "lucide-react";

// Lifecycle stages in the requested project order:
// PQ → AA → Pre-Construction appointments → DMA → LOI (when present) → JCT (+ catch-all at end)
const STAGES = [
  { key: "pq", label: "Project Questionnaire", icon: FileSearch, kind: "pq" },
  { key: "aa", label: "Access Agreement", icon: FileCheck, kind: "legal", docTypes: ["access_agreement", "Access Agreement Variation", "AA/EA Variation"] },
  { key: "precon", label: "Pre-Construction", icon: UserCheck, kind: "legal", docTypes: ["appointment_pm", "appointment_pd_cdm", "appointment_architect", "appointment_pd_br", "pcsa", "additional_works"] },
  { key: "riba4", label: "RIBA 4 report", icon: FileCheck, kind: "report" },
  { key: "dma", label: "Development Management Agreement", icon: FileCheck, kind: "dma" },
  { key: "loi", label: "Letters of Intent (LOI)", icon: FilePlus, kind: "legal", docTypes: ["loi"] },
  { key: "jct", label: "Construction Contract (JCT)", icon: Gavel, kind: "jct" },
  { key: "equipment", label: "Equipment-only Agreement", icon: FileCheck, kind: "legal", docTypes: ["equipment_only_agreement"] },
  { key: "single_task", label: "Single-task Agreement", icon: FileCheck, kind: "legal", docTypes: ["single_task_agreement"] },
  { key: "additional", label: "Other Documents", icon: FilePlus, kind: "legal", docTypes: ["other"] },
];

const PM_STAGES = [
  { key: "aa", label: "Access Agreement", icon: FileCheck, kind: "legal", docTypes: ["access_agreement", "Access Agreement Variation", "AA/EA Variation"] },
  { key: "pcsa", label: "Pre-Construction Services Agreement", icon: UserCheck, kind: "legal", docTypes: ["pcsa"] },
  { key: "riba4", label: "RIBA 4 report", icon: FileCheck, kind: "report" },
  { key: "dma", label: "Development Management Agreement", icon: FileCheck, kind: "dma" },
  { key: "loi", label: "Letters of Intent (LOI)", icon: FilePlus, kind: "legal", docTypes: ["loi"] },
  { key: "jct", label: "Construction Contract (JCT)", icon: Gavel, kind: "jct" },
];

const STATUS_CFG = {
  complete: { label: "Complete", marker: "border-emerald-500 bg-emerald-500 text-white", line: "bg-emerald-300", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  in_progress: { label: "In Progress", marker: "border-amber-500 bg-amber-500 text-white", line: "bg-amber-300", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  pending: { label: "Drafting", marker: "border-slate-300 bg-white text-slate-300", line: "bg-slate-200", badge: "bg-slate-100 text-slate-600 border-slate-200" },
  empty: { label: "No documents", marker: "border-slate-200 bg-white text-slate-200", line: "bg-slate-100", badge: "bg-slate-50 text-slate-400 border-slate-200" },
};

function pqStatus(project) {
  if (project.pq_approval_date) return "complete";
  if (project.link_to_project_questionnaire) return "in_progress";
  return "empty";
}

function docStatus(docs) {
  if (!docs.length) return "empty";
  const done = docs.filter((d) => d.executed === "yes").length;
  if (done === docs.length) return "complete";
  if (done > 0) return "in_progress";
  return "pending";
}



export function ProjectDraftingTab({ project, legalDocs, dmas, jcts, accountMap, pmView = false, onProjectUpdated, readOnly = false, psoChecks }) {
  const loiDocs = legalDocs.filter(isLetterOfIntent);
  const singleTask = frameworkAgreementRoute(legalDocs, dmas, project.project_number).route === 'single_task';
  const taskStages = [STAGES.find(stage => stage.key === 'single_task'), ...STAGES.filter(stage => stage.key !== 'single_task' && ((stage.kind === 'legal' && legalDocs.some(doc => stage.docTypes.includes(doc.document_type))) || (stage.kind === 'dma' && dmas.length) || (stage.kind === 'jct' && jcts.length)))].map(stage => stage.key === 'precon' ? { ...stage, label: 'Task supplier documents' } : stage);
  const stages = (singleTask ? taskStages : pmView ? PM_STAGES : STAGES).filter(stage => {
    if (stage.key === 'loi') return loiDocs.length > 0;
    if (['equipment', 'single_task'].includes(stage.key)) return legalDocs.some(doc => stage.docTypes.includes(doc.document_type));
    return true;
  });
  const [psoStatus, setPsoStatus] = useState({ pq: false, aa: false, aa_variations: false, dma: false });

  useEffect(() => {
    if (psoChecks) { setPsoStatus(psoChecks); return; }
    (async () => {
      const recs = await base44.entities.ProjectDelivery.filter({ project_id: project.id }, "-created_date", 5).catch(() => []);
      const d = recs[0];
      if (d) {
        setPsoStatus({
          pq: !!d.pso_pq_date,
          aa: !!d.pso_aa_date,
          aa_variations: !!d.pso_aa_variations_date,
          dma: !!d.pso_dma_date,
        });
      }
    })();
  }, [project.id, psoChecks]);

  const docByType = {};
  const belongsToPreConstruction = doc => doc.document_type !== 'Access Agreement Variation' && isPreConstructionDocument(doc);
  const preConstructionDocs = legalDocs.filter(belongsToPreConstruction);
  legalDocs.forEach((d) => {
    if (isLetterOfIntent(d)) return;
    if (!pmView && belongsToPreConstruction(d)) return;
    if (!docByType[d.document_type]) docByType[d.document_type] = [];
    docByType[d.document_type].push(d);
  });

  const totalDocs = legalDocs.length + dmas.length + jcts.length + (pmView ? 0 : project.link_to_project_questionnaire ? 1 : 0);

  if (totalDocs === 0) {
    return <section className="space-y-4">{!pmView && <PQDocumentLink readOnly={readOnly} project={project} onUpdated={onProjectUpdated} />}<ProjectEmptyState icon={FileSearch} title="No project documents available yet." description="Ask the project's BSM to confirm the questionnaire and document programme; internal documents continue to use SharePoint links." to={`/projects/${project.id}?tab=general`} action="View project team" /><h3 className="text-sm font-semibold text-foreground">RIBA 4 report</h3><RibaReportLink readOnly={readOnly} project={project} onProjectUpdated={onProjectUpdated} /></section>;
  }

  return (
    <div className="ws-subsection ws-documents">
      <div className="ws-panelhead"><h2 className="ws-sectiontitle">Documents</h2></div>
      <ol className="ws-document-grid" aria-label="Document timeline">{stages.map((stage, index) => {
        let docs = [];
        if (stage.key === 'precon') {
          docs = preConstructionDocs;
        } else if (stage.key === 'loi') {
          docs = loiDocs;
        } else if (stage.key === 'additional') {
          const staged = new Set(stages.flatMap(item => item === stage ? [] : item.docTypes || []));
          docs = Object.entries(docByType).flatMap(([type, items]) => staged.has(type) ? [] : items);
        } else if (stage.kind === "legal") {
          (stage.docTypes || []).forEach((t) => {
            if (docByType[t]) docs = docs.concat(docByType[t]);
          });
        } else if (stage.kind === "dma") {
          docs = dmas;
        } else if (stage.kind === "jct") {
          docs = jcts;
        }

        const status = stage.kind === "report" ? (project.link_to_riba4_report ? 'complete' : 'empty') : stage.kind === "pq" ? pqStatus(project) : docStatus(docs);
        const cfg = STATUS_CFG[status];

        return (
          <li key={stage.key} className="ws-document-stage relative pl-12">
            <DocumentStageMarker icon={stage.icon} status={status} last={index === stages.length - 1} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <h3 className="text-sm font-semibold text-slate-900">{stage.key === 'aa' ? agreementNames(project.project_number).access : stage.key === 'dma' ? agreementNames(project.project_number).development : stage.label}</h3>
                {stage.kind !== "pq" && stage.kind !== "report" && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{docs.length}</span>
                )}
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${cfg.badge}`}>
                  {stage.kind === 'report' && !project.link_to_riba4_report ? 'Not linked' : cfg.label}
                </span>
              </div>

              {stage.kind === 'report' ? <RibaReportLink readOnly={readOnly} project={project} onProjectUpdated={onProjectUpdated} /> : stage.kind === "pq" ? (
                <PQDocumentLink readOnly={readOnly} project={project} psoOutstanding={!!project.link_to_project_questionnaire && !psoStatus.pq} onUpdated={onProjectUpdated} />
              ) : docs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3">
                  <p className="text-xs text-muted-foreground">No documents at this stage. Ask the project's BSM to confirm the next document milestone.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {stage.kind === "legal" &&
                    docs.map((doc) => {
                      const psoOutstanding = !!doc.drafted_date && (
                        (doc.document_type === "access_agreement" && !psoStatus.aa) ||
                        (["additional_works", "Access Agreement Variation", "AA/EA Variation"].includes(doc.document_type) && !psoStatus.aa_variations)
                      );
                      return <LegalDocumentCard key={doc.id} doc={doc} projectName={project.name} projectNumber={project.project_number} accountName={accountMap[doc.account_id]?.name} psoOutstanding={psoOutstanding} hideFinancials={pmView} />;
                    })}
                  {stage.kind === "dma" && docs.map((doc) => <DMACard key={doc.id} doc={doc} projectName={project.name} projectNumber={project.project_number} psoOutstanding={!!doc.drafted_date && !psoStatus.dma} />)}
                  {stage.kind === "jct" &&
                    docs.map((doc) => (
                      <JCTCard
                        key={doc.id}
                        doc={doc}
                        projectName={project.name} projectNumber={project.project_number}
                        accountName={accountMap[doc.account_id]?.name}
                        contractorName={accountMap[doc.contractor_id]?.name}
                      />
                    ))}
                </div>
              )}
            </div>
          </li>
        );
      })}</ol>
    </div>
  );
}

export default ProjectDraftingTab;