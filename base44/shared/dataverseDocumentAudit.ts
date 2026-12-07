import { flowRequest } from './dataverseFlowApi.ts';
import { flowChoiceMetadata } from './dataverseChoiceMetadata.ts';
import { projectDocumentTables } from './dataverseProjectReferences.ts';
import { isGuid, flowSpecs } from './dataverseFlowFields.ts';

export async function auditDocumentPresence(base44, context, config, table, cursor) {
  const settings = config.tables?.[table];
  if (!Object.hasOwn(projectDocumentTables, table) || !settings?.mappings?.length) throw new Error('Choose a configured document table.');
  const { entitySet, primaryId } = settings, key = flowSpecs[table].required;
  const {items, has_more, next_cursor} = await base44.entities[projectDocumentTables[table]].filter({dataverse_id:{$exists:true,$nin:[null,'']}},{limit:50,sort:'id',fields:['dataverse_id',key],...(cursor ? {cursor} : {})});
  const linked = items.filter(item => isGuid(item.dataverse_id));
  if (!linked.length) return {checked:0,missing:[],nextCursor:has_more ? next_cursor : null};
  const filter = linked.map(item => `${primaryId} eq ${item.dataverse_id}`).join(' or ');
  const data = await flowRequest(context.environment, context.token, `${entitySet}?$select=${primaryId}&$filter=${encodeURIComponent(filter)}`);
  if (!Array.isArray(data?.value) || data['@odata.nextLink'] || data.value.some(row => !isGuid(row[primaryId]))) throw new Error('Cannot confirm a complete document presence check.');
  const visible = new Set(data.value.map(row => row[primaryId].toLowerCase()));
  const missing = linked.filter(item => !visible.has(item.dataverse_id.toLowerCase()));
  let confirmedDeleted = [], auditAvailable = true;
  if (missing.length) {
    const auditFilter = `operation eq 3 and objecttypecode eq '${settings.logicalName}' and (${missing.map(item => `_objectid_value eq ${item.dataverse_id}`).join(' or ')})`;
    try {
      const audit = await flowRequest(context.environment, context.token, `audits?$select=_objectid_value&$filter=${encodeURIComponent(auditFilter)}`);
      const deleted = new Set((audit?.value || []).map(row => row._objectid_value?.toLowerCase()));
      confirmedDeleted = missing.filter(item => deleted.has(item.dataverse_id.toLowerCase()));
    } catch (error) {
      if (![400,403,404].includes(error.status)) throw error;
      auditAvailable = false;
    }
  }
  return {checked:linked.length,missing:missing.map(item => item[key]),confirmedDeleted:confirmedDeleted.map(item => item[key]),confirmedDeletedRecords:confirmedDeleted.map(({id,dataverse_id}) => ({id,dataverse_id})),auditAvailable,nextCursor:has_more ? next_cursor : null};
}

export async function auditDocumentSync(base44, context, config) {
  const results = {};
  for (const table of ['documents', 'dma', 'jct', 'warranties']) {
    const settings = config.tables?.[table];
    if (!settings?.mappings?.length) continue;
    const { logicalName, entitySet, primaryId } = settings;
    const metadata = await flowRequest(context.environment, context.token, `EntityDefinitions(LogicalName='${logicalName}')?$select=ChangeTrackingEnabled,CanChangeTrackingBeEnabled`);
    const field = { documents: 'document_type', warranties: 'warranty_status' }[table];
    const map = settings.mappings.find(m => m.local === field);
    const choices = map ? (await flowChoiceMetadata(context, logicalName))[map.source] || [] : [];
    const errors = map ? (await base44.entities.DataverseSyncReview.filter({ table, environment_url: context.environment, status: 'error', error: `Unmapped Dataverse choice for ${field}. Review this field's option mapping.` }, { limit: 25, fields: ['source_id'] })).items : [];
    const ids = errors.map(x => x.source_id).filter(isGuid);
    const source = map?.values && ids.length ? await flowRequest(context.environment, context.token, `${entitySet}?$select=${map.queryName || map.source}&$filter=${encodeURIComponent(ids.map(id => `${primaryId} eq ${id}`).join(' or '))}`) : null;
    results[table] = { changeTracking: metadata.ChangeTrackingEnabled, canEnable: metadata.CanChangeTrackingBeEnabled?.Value, missingOptions: choices.filter(choice => !Object.hasOwn(map.values || {}, choice.value)), blockedOptions: [...new Set((source?.value || []).map(row => row[map.queryName || map.source]))] };
  }
  return results;
}