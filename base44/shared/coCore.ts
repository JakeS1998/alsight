export function fail(message,status=400){const e=new Error(message);e.status=status;throw e;}
export const now=()=>new Date().toISOString();
export const admins=['contingency_administrator','approving_administrator','technical_administrator'];
export const tests=['record_replication','document_download','password_without_microsoft','permissions','concurrent_approvals','reconciliation_writeback','backup_restore','credential_expiry','volume_rpo_rto'];
export async function get(entity,id){if(typeof id!=='string'||id.length>120)fail('Choose a valid record.');const r=await entity.get(id).catch(e=>e.status===404?null:Promise.reject(e));if(!r)fail('Record not found.',404);return r;}
export async function configuration(b){const p=await b.asServiceRole.entities.COConfig.filter({key:'primary'},{limit:2});if(p.items.length!==1)fail('Contingency configuration must be initialised once by an administrator; duplicate configurations require review.',409);return p.items[0];}
export async function membership(b,u){
 if(!u?.id||!u.role||['client','supplier','framework_stakeholder'].includes(u.role))fail('Contingency access is limited to signed-in internal users.',403);
 const access={duty:'employee',dataset_ids:[],can_edit:true,global:true};
 if(u.role==='admin')return{...access,duty:'contingency_administrator'};
 const p=await b.asServiceRole.entities.COAccess.filter({user_id:u.id,$or:[{active:true},{portal_admin:true}]},{limit:2});
 if(p.items.length>1)fail('Duplicate contingency duty assignments require administrator review.',403);
 const m=p.items[0];
 if(!m)return access;
 return{...m,...access,duty:m.portal_admin===true?'contingency_administrator':m.duty};
}
export function requireAdmin(m){if(!admins.includes(m.duty))fail('An assigned contingency administrator is required.',403);}
export function canDataset(m,id){if(!m.global&&!m.dataset_ids.includes(id))fail('This dataset is outside your assigned access.',403);}
export async function incident(b){const p=await b.asServiceRole.entities.COIncident.filter({status:{$in:['requested','active','recovering']}},{limit:2});if(p.items.length>1)fail('Multiple open incidents require administrator review.',409);return p.items[0]||null;}
export async function cas(entity,row,input,patch){if(Number(input.version)!==row.version)fail('This item changed. Refresh and review before continuing.',409);const token=crypto.randomUUID();await entity.updateMany({id:row.id,version:row.version},{$set:{...patch,command_token:token},$inc:{version:1}});const fresh=await get(entity,row.id);if(fresh.command_token!==token)fail('Another operation changed this item; refresh before retrying.',409);return fresh;}
export async function lease(b,work){const E=b.asServiceRole.entities.COConfig,c=await configuration(b),token=crypto.randomUUID(),at=now();await E.updateMany({id:c.id,version:c.version,lease_until:{$lt:at}},{$set:{lease_token:token,lease_until:new Date(Date.now()+330000).toISOString()},$inc:{version:1}});const locked=await get(E,c.id);if(locked.lease_token!==token)fail('Another continuity operation is running. Refresh and retry shortly.',409);try{return await work(locked);}finally{await E.updateMany({id:c.id,lease_token:token},{$set:{lease_token:'',lease_until:'1970-01-01T00:00:00.000Z'},$inc:{version:1}});}}
export async function audit(b,u,action,details={},i='',key=''){return b.asServiceRole.entities.COAudit.create({actor_id:u.id,actor_name:u.full_name||u.email,action,occurred_at:now(),incident_id:i,transaction_key:key,details});}
export function object(value,max=60000){if(!value||typeof value!=='object'||Array.isArray(value)||JSON.stringify(value).length>max)fail('Invalid or oversized values.');return value;}
export function ready(c){return tests.every(k=>c.acceptance?.[k]?.passed&&c.acceptance[k].evidence?.length>=10);}
export const isActiveIncident=i=>['active','recovering'].includes(i?.status);
export function active(i){if(!isActiveIncident(i))fail('An active contingency incident is required for this operation.',403);}
export async function sha(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');}
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function safeError(e){return String(e.message||'Operation failed.').replace(/Bearer\s+\S+/gi,'[redacted]').slice(0,350);}