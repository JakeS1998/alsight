import { flowRequest } from './dataverseFlowApi.ts';
import { isGuid } from './dataverseFlowFields.ts';
import { projectDocumentTables } from './dataverseProjectReferences.ts';
import { approvalEntity } from './documentApprovalRecords.ts';

export const trackDocumentChanges = table => Object.hasOwn(projectDocumentTables, table);
export const documentSyncPreference = 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"';

export async function readDocumentDelta(context, settings, selection, checkpoint) {
  const initial = `${settings.entitySet}?$select=${selection}`;
  const expected = `/api/data/v9.2/${settings.entitySet}`;
  const check = path => {
    const url = new URL(path, `${context.environment}/api/data/v9.2/`);
    if (url.origin !== context.environment || url.pathname !== expected || url.username || url.password || url.hash) throw new Error('Invalid Dataverse document continuation address.');
    return url.href;
  };
  const read = path => flowRequest(context.environment, context.token, check(path), {headers:{Prefer:`odata.maxpagesize=50, ${documentSyncPreference}, odata.track-changes`}});
  const resume = checkpoint.cursor || checkpoint.delta_link;
  let reset = false, data;
  try { data = await read(resume || initial); }
  catch (error) {
    if (!resume || !(error.status === 410 || (error.status === 400 && /(?:change tracking|delta|version|token).{0,80}(?:expired|too old|retention)/i.test(error.message)))) throw error;
    reset = true;
    data = await read(initial);
  }
  const next = data?.['@odata.nextLink'] ? check(data['@odata.nextLink']) : '';
  const delta = data?.['@odata.deltaLink'] ? check(data['@odata.deltaLink']) : '';
  if (!Array.isArray(data?.value) || data.value.length > 50 || (!next && !delta)) throw new Error('Dataverse did not return a valid tracked document batch.');
  const changes = new Map();
  for (const row of data.value) {
    if (String(row?.['@odata.context'] || '').endsWith('/$deletedEntity')) {
      if (!isGuid(row.id)) throw new Error('Dataverse returned an invalid deleted document ID.');
      if (row.reason === 'deleted') changes.set(row.id.toLowerCase(), null);
      else if (row.reason !== 'changed') throw new Error('Dataverse returned an unknown document removal reason.');
    } else {
      if (!isGuid(row?.[settings.primaryId])) throw new Error('Dataverse returned an invalid document ID.');
      changes.set(row[settings.primaryId].toLowerCase(), row);
    }
  }
  return { next, delta, reset, rows: [...changes.values()].filter(Boolean), deleted: [...changes].filter(([, row]) => row === null).map(([id]) => id) };
}

export async function applyDocumentDeletions(base44, table, ids) {
  if (!trackDocumentChanges(table) || !ids.length || ids.length > 50 || !ids.every(isGuid)) throw new Error('Invalid Dataverse document deletion batch.');
  if (approvalEntity(table)) await base44.asServiceRole.entities.DocumentApprovalRequest.updateMany({source_table:table, source_id:{$in:ids}, source_requires_approval:{$ne:false}}, {$set:{source_requires_approval:false}});
  const result = await base44.entities[projectDocumentTables[table]].deleteMany({dataverse_id:{$in:ids}});
  if (!result.success) throw new Error('ALS Hub did not confirm the Dataverse document deletions.');
  return result.deleted;
}