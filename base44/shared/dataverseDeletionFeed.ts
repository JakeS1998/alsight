import { flowRequest } from './dataverseFlowApi.ts';
import { isGuid, isName } from './dataverseFlowFields.ts';
import { readDocumentDelta } from './dataverseDocumentDelta.ts';

export async function deletionMetadata(context, { logicalName, entitySet, primaryId }) {
  if (![logicalName, entitySet, primaryId].every(isName)) throw new Error('Invalid Dataverse table mapping for deletion sync.');
  const metadata = await flowRequest(context.environment, context.token, `EntityDefinitions(LogicalName='${logicalName}')?$select=EntitySetName,PrimaryIdAttribute,ChangeTrackingEnabled,IsAuditEnabled`);
  if (metadata.EntitySetName !== entitySet || metadata.PrimaryIdAttribute !== primaryId) throw new Error('The Dataverse table mapping changed. Review it before syncing deletions.');
  return metadata;
}

export async function readDeletionFeed(context, settings, previous = {}, metadata = null) {
  metadata ||= await deletionMetadata(context, settings);
  const { primaryId } = settings;
  if (metadata.ChangeTrackingEnabled) {
    const state = previous.mode === 'tracking' ? previous : {};
    const batch = await readDocumentDelta(context, settings, primaryId, state);
    return { state: { mode: 'tracking', cursor: batch.next, delta_link: batch.delta || (batch.reset ? '' : state.delta_link || '') }, deleted: batch.deleted };
  }
  if (!metadata.IsAuditEnabled?.Value) return { state: { mode: 'unavailable', warning: 'Enable Dataverse change tracking or delete auditing.' }, deleted: [] };
  return auditDeletions(context, settings, previous);
}

async function auditDeletions(context, { logicalName, entitySet, primaryId }, previous) {
  const state = previous.mode === 'audit' ? previous : {};
  const end = state.window_end || new Date(Date.now() - 30000).toISOString();
  const start = new Date(Date.parse(state.watermark || end) - 120000).toISOString();
  const filter = `operation eq 3 and objecttypecode eq '${logicalName}' and createdon ge ${start} and createdon lt ${end}`;
  const options = { headers: { Prefer: 'odata.maxpagesize=50' } };
  const path = state.cursor || `audits?$select=_objectid_value&$filter=${encodeURIComponent(filter)}&$orderby=createdon,auditid`;
  const validate = link => {
    const url = new URL(link, `${context.environment}/api/data/v9.2/`);
    if (url.origin !== context.environment || url.pathname !== '/api/data/v9.2/audits' || url.username || url.password || url.hash) throw new Error('Invalid Dataverse audit continuation.');
    return url.href;
  };
  let audit;
  try { audit = await flowRequest(context.environment, context.token, validate(path), options); }
  catch (error) {
    if (![401,403,404].includes(error.status)) throw error;
    return { state: { ...state, mode: 'audit', cursor: '', window_end: '', warning: 'The sync account cannot read Dataverse deletion history.' }, deleted: [] };
  }
  if (!Array.isArray(audit?.value) || audit.value.length > 50 || audit.value.some(row => !isGuid(row._objectid_value))) throw new Error('Invalid Dataverse deletion audit batch.');
  const cursor = audit['@odata.nextLink'] ? validate(audit['@odata.nextLink']) : '';
  const ids = [...new Set(audit.value.map(row => row._objectid_value.toLowerCase()))];
  const present = ids.length ? await flowRequest(context.environment, context.token, `${entitySet}?$select=${primaryId}&$filter=${encodeURIComponent(ids.map(id => `${primaryId} eq ${id}`).join(' or '))}`, options) : { value: [] };
  if (!Array.isArray(present?.value) || present['@odata.nextLink'] || present.value.some(row => !isGuid(row[primaryId]))) throw new Error('Incomplete Dataverse verification of audited deletions.');
  const visible = new Set(present.value.map(row => row[primaryId].toLowerCase()));
  return { state: { mode: 'audit', cursor, window_end: cursor ? end : '', watermark: cursor ? state.watermark || start : end }, deleted: ids.filter(id => !visible.has(id)) };
}