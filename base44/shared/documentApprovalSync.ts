import {approvalEntity,approvalMetadata} from './documentApprovalRecords.ts';
import {refreshDocumentApprovalDates} from './documentApprovalDates.ts';
import {documentNeedsApproval} from './documentApprovalEligibility.ts';
export {documentNeedsApproval} from './documentApprovalEligibility.ts';
import {resolveApprovalRouting} from './approvalRoutingResolve.ts';
import {resolveApprovalRequesters} from './approvalProjectRequester.ts';
const sameDraft=(a,b)=>Number.isFinite(Date.parse(a)) && Date.parse(a)===Date.parse(b);
const linkedProject=(projects,document)=>{const matches=projects.filter(p=>p.dataverse_id===document.project_id || p.id===document.project_id);return matches.length===1 ? matches[0] : undefined;};
export async function syncDocumentApprovals(base44,table,documents) {
 if(!approvalEntity(table) || !documents.length)return {added:0,removed:0,restored:0,unlinked:0};
 if(documents.length>50)throw new Error('Document approval reconciliation is limited to 50 documents per batch.');
 const pending=documents.filter(d=>documentNeedsApproval(d) && !/^W\/"[0-9]+"$/.test(d.approval_source_version || ''));
 if(pending.length){const fresh=await refreshDocumentApprovalDates(base44,table,pending);const byId=new Map(fresh.documents.map(d=>[d.id,d]));documents=documents.map(d=>byId.get(d.id) || d);}
 const db=base44.asServiceRole.entities,ids=documents.map(d=>d.dataverse_id).filter(Boolean);
 const requests=[];let cursor;
 do {const page=await db.DocumentApprovalRequest.filter({source_table:table,source_id:{$in:ids}},{limit:100,...(cursor ? {cursor} : {})});requests.push(...page.items);cursor=page.has_more ? page.next_cursor : null;}while(cursor);
 const requestedIds=new Set(requests.map(request=>request.source_id));
 const activeDocuments=documents.filter(document=>documentNeedsApproval(document) || requestedIds.has(document.dataverse_id));
 if(!activeDocuments.length)return {added:0,removed:0,restored:0,unlinked:0};
 const parentIds=[...new Set(activeDocuments.map(d=>d.project_id).filter(Boolean))];
 const projects=parentIds.length ? (await db.Project.filter({$or:[{dataverse_id:{$in:parentIds}},{id:{$in:parentIds}}]},{limit:100})).items : [];
 const [routing,requesters]=await Promise.all([resolveApprovalRouting(base44,table,activeDocuments.map(document=>({document,project:linkedProject(projects,document)}))),resolveApprovalRequesters(base44,projects)]);
 const now=new Date().toISOString(),changes=[],newRequests=[],events=[],counts={added:0,removed:0,restored:0,unlinked:0};
 const event=(r,action)=>({approval_id:r.id,action,actor_id:'document-date-sync',actor_name:'Document date sync',occurred_at:now,previous_status:r.status,new_status:r.status,integration_result:'Reconciled with the document drafted and approval dates. Decisions and audit history retained.'});
 for(const document of documents){
  if(!document.dataverse_id){if(documentNeedsApproval(document))counts.unlinked++;continue;}
  const related=requests.filter(r=>r.source_id===document.dataverse_id),project=linkedProject(projects,document),eligible=documentNeedsApproval(document);
  const recipients=routing.results.find(result=>result.document.id===document.id)?.emails || [];
  for(const request of related){
   const visible=eligible && sameDraft(request.drafted_date,document.drafted_date) && (!!request.response || recipients.includes(request.approver_email));
   const metadata=project ? {...approvalMetadata(document,project),...requesters.get(project.id),...(recipients.includes(request.approver_email) ? {routing_assigned:true} : {})} : {};
   const live=visible && request.status==='pending' && !request.response && /^W\/"[0-9]+"$/.test(document.approval_source_version || '');
    const mode=live ? {source_version:document.approval_source_version,...(request.request_key?.startsWith('demo:') ? {request_key:`live:${table}:${document.dataverse_id}:${new Date(document.drafted_date).toISOString()}:${request.approver_email}`,writeback_status:'pending'} : {})} : {};
    if(request.source_requires_approval!==visible || Object.entries({...metadata,...mode}).some(([key,value])=>request[key]!==value))changes.push({id:request.id,...metadata,...mode,source_requires_approval:visible});
    if(live && request.request_key?.startsWith('demo:'))events.push(event(request,'Live Dataverse write-back enabled'));
   if(!visible && request.source_requires_approval!==false){counts.removed++;events.push(event(request,'Removed from Approval Centre'));}
   if(visible && request.source_requires_approval===false){counts.restored++;events.push(event(request,'Returned to Approval Centre'));}
  }
  if(!eligible)continue;
  if(!project || !recipients.length){counts.unlinked++;continue;}
  if(!/^W\/"[0-9]+"$/.test(document.approval_source_version || ''))continue;
  const drafted=new Date(document.drafted_date).toISOString();
  for(const email of recipients){
   if(related.some(r=>r.approver_email===email && sameDraft(r.drafted_date,document.drafted_date)))continue;
   newRequests.push({request_key:`live:${table}:${document.dataverse_id}:${drafted}:${email}`,source_table:table,source_id:document.dataverse_id,source_version:document.approval_source_version,routing_assigned:true,...approvalMetadata(document,project),...requesters.get(project.id),drafted_date:drafted,document_title:[document.document_id || document.warranty_id,project.name,document.services].filter(Boolean).join(' — ').slice(0,300),document_url:document.link_to_file || '',approver_email:email,requested_at:now,reason:'Assigned by the table approval routing rule. Document is drafted, marked Approval Pending and has no approval date.'});
  }
 }
 for(let offset=0;offset<changes.length;offset+=500)await db.DocumentApprovalRequest.bulkUpdate(changes.slice(offset,offset+500));
 for(let offset=0;offset<events.length;offset+=500)await db.DocumentApprovalEvent.bulkCreate(events.slice(offset,offset+500));
 for(let offset=0;offset<newRequests.length;offset+=500){
  const result=await db.DocumentApprovalRequest.upsert(newRequests.slice(offset,offset+500),{key:'request_key'});counts.added+=result.created;
  // Single updates deliberately emit the ready-for-approval event; bulk upserts skip workflow side effects.
  const ready=result.records.filter(r=>r.status==='pending' && !r.response && r.writeback_status==='not_required');
  for(let start=0;start<ready.length;start+=5)await Promise.all(ready.slice(start,start+5).map(r=>db.DocumentApprovalRequest.update(r.id,{writeback_status:'pending'})));
  if(result.created)await db.DocumentApprovalEvent.bulkCreate(result.records.filter(r=>!r.response && r.status==='pending').map(r=>event(r,'Added from document sync')));
 }
 return counts;
}
import {microsoftSyncPause} from './coMicrosoftPause.ts';
export async function syncDocumentApprovalPage(base44,input) {
 const paused=await microsoftSyncPause(base44);if(paused)return paused;
 const entity=approvalEntity(input.table);
 if(!entity)throw new Error('Choose legal documents, development agreements or warranties.');
 if(input.cursor!==undefined && (typeof input.cursor!=='string' || input.cursor.length>2000))throw new Error('Invalid document cursor.');
 for(const key of ['refreshDates','inboxOnly'])if(input[key]!==undefined && typeof input[key]!=='boolean')throw new Error('Invalid document date check option.');
 const db=base44.asServiceRole.entities,options={sort:'created_date',limit:50,...(input.cursor ? {cursor:input.cursor} : {})};
 const page=input.inboxOnly ? await db.DocumentApprovalRequest.filter({source_table:input.table,source_requires_approval:{$ne:false}},options) : await db[entity].filter({},options);
 const documents=input.inboxOnly ? (await db[entity].filter({dataverse_id:{$in:page.items.map(r=>r.source_id)}},{limit:50})).items : page.items;
 const fresh=input.refreshDates ? await refreshDocumentApprovalDates(base44,input.table,documents) : {documents,checked:0,missing:0};
 return {...await syncDocumentApprovals(base44,input.table,fresh.documents),processed:documents.length,checked: fresh.checked,missing:fresh.missing,has_more:page.has_more,next_cursor:page.next_cursor};
}