import {withProjectNumberLease} from './projectNumberLease.ts';
import {advanceSyncedProjectCounter} from './projectNumberSync.ts';
export function syncedProjectDecisionStatus(value) {
 const status=String(value || '').trim().toLowerCase();
 return ['approve','approved'].includes(status) ? 'approved' : ['reject','rejected'].includes(status) ? 'rejected' : '';
}
export async function projectCounter(base44) {
 const page=await base44.asServiceRole.entities.ProjectNumberCounter.filter({key:'primary'},{limit:2});
 if(page.items.length!==1)throw new Error('The shared project-number counter needs administrator setup.');
 return page.items[0];
}
export async function projectRoute(base44) {
 const page=await base44.asServiceRole.entities.ApprovalRouting.filter({table:'projects'},{limit:2});
 if(page.items.length>1)throw new Error('Duplicate project approval routes need administrator attention.');
 return page.items[0] || {enabled:false,named_emails:[]};
}
export async function refreshPendingProjectApprovers(base44,rule) {
 const revision=rule.changed_at || rule.updated_date || '',db=base44.asServiceRole.entities.ProjectApproval;
 let result;
 do {result=await db.updateMany({status:'pending',response:{$exists:false},route_revision:{$ne:revision}},{$set:{approver_emails:rule.enabled ? rule.named_emails : [],route_revision:revision}});}while(result.has_more);
}
export async function receiveProjectApproval(base44,projectId) {
 const project=await base44.asServiceRole.entities.Project.get(projectId);
 return (await receiveProjectApprovalBatch(base44,[project]))[0] || {skipped:true};
}
export async function receiveProjectApprovalBatch(base44,projects) {
 if(!projects.length)return [];
 if(projects.length>50)throw new Error('Project approvals are limited to 50 per sync batch.');
 const db=base44.asServiceRole.entities,counter=await projectCounter(base44);
 const eligible=projects.filter(project=>!(Date.parse(project.created_date)<Date.parse(counter.enabled_from)));
 if(!eligible.length)return [];
 return withProjectNumberLease(base44,async(_,assertLease)=>{
  const page=await db.ProjectApproval.filter({project_id:{$in:eligible.map(project=>project.id)}},{limit:100});
  const byProject=new Map();
  for(const row of page.items){
   if(byProject.has(row.project_id))throw new Error('Duplicate project approvals need administrator attention.');
   byProject.set(row.project_id,row);
  }
  if(page.has_more)throw new Error('Duplicate project approvals need administrator attention.');
  let rule;
  const results=[];
  for(const project of eligible)results.push(await reconcileProjectApproval(base44,project,byProject.get(project.id),assertLease,async()=>rule ??= await projectRoute(base44)));
  return results;
 });
}
async function reconcileProjectApproval(base44,project,request,assertLease,loadRule) {
 const db=base44.asServiceRole.entities;
 if(!request){
  await advanceSyncedProjectCounter(base44,await assertLease(),project,assertLease);
  const rule=await loadRule();
  const snapshot=Object.fromEntries(['description','client_name','estimated_value','site_postcode','link_to_legals','link_to_pcs','link_to_pso','link_to_project_questionnaire','dataverse_id'].map(key=>[key,project[key] ?? null]));
  const result=await db.ProjectApproval.upsert([{project_id:project.id,project_name:project.name,snapshot,approver_emails:rule.enabled ? rule.named_emails : [],route_revision:rule.changed_at || '',status:'pending'}],{key:'project_id'});
  request=result.records[0];
 }
 // Imported terminal decisions must close the inbox request, not be reset to pending.
 const sourceStatus=syncedProjectDecisionStatus(project.approval_status);
 if(project.dataverse_id && request.status==='pending' && !request.response && ['approved','rejected'].includes(sourceStatus)){
  await advanceSyncedProjectCounter(base44,await assertLease(),project,assertLease);
  request=await db.ProjectApproval.update(request.id,{status:sourceStatus,response:sourceStatus==='approved' ? 'Approve' : 'Reject',...(sourceStatus==='approved' && project.project_number ? {assigned_project_number:project.project_number} : {}),decided_by_name:'Dataverse (synced decision)',writeback_status:'confirmed',integration_error:''});
 }
 const status=request.status==='approved' ? 'Approved' : request.status==='rejected' ? 'Rejected' : 'Approval Pending';
 const values={approval_status:status,...(request.status==='approved' && request.assigned_project_number ? {project_number:request.assigned_project_number} : {})};
 if(project.approval_status!==status || (values.project_number && project.project_number!==values.project_number))await db.Project.update(project.id,values);
 return {requestId:request.id,status:request.status};
}