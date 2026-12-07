import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import {microsoftSyncPause} from '../../shared/coMicrosoftPause.ts';
import { dataverseRoles } from '../../shared/dataverseUserAuth.ts';
import { flowConfig, sharedFlowContext, confirmJake, flowRequest } from '../../shared/dataverseFlowApi.ts';
import { flowSpecs } from '../../shared/dataverseFlowFields.ts';
import { generalFlowMappings } from '../../shared/approvalWriteBoundary.ts';
import {roleFlowMappings} from '../../shared/bsmProjectWriteAccess.ts';
import { validateColumnPlans, sameFlowMapping } from '../../shared/dataverseColumnPlans.ts';
import { discoverFlowTables, inspectFlowTable, validateMapping } from '../../shared/dataverseFlowMetadata.ts';
import { syncFlowBatch } from '../../shared/dataverseFlowSync.ts';
import { pollDataverse } from '../../shared/dataversePollRun.ts';
import { cleanDataverseDMA } from '../../shared/dataverseDMACleanup.ts';
import { deleteDataverseWarranty } from '../../shared/deleteDataverseWarranty.ts';
import { configureFlowRelationships, addFlowRelationships } from '../../shared/dataverseRelationshipMappings.ts';
import { writeFlowContext, loadFlowRecord, saveFlowRecord } from '../../shared/dataverseFlowWrite.ts';
import { flowSelection, mappedFlowValues } from '../../shared/dataverseFlowValues.ts';
import { listFlowReviews, decideFlowReview } from '../../shared/dataverseFlowReview.ts';
import { flowReviewDetails, searchReviewTargets } from '../../shared/dataverseFlowReviewReads.ts';
import { createDataverseProject } from '../../shared/createDataverseProject.ts';
import { createDataverseContact } from '../../shared/createDataverseContact.ts';
import { backfillContactAccounts } from '../../shared/dataverseContactAccounts.ts';
import { directoryOptions } from '../../shared/projectDirectoryOptions.ts';
import { isGuid } from '../../shared/dataverseFlowFields.ts';
// Supplier commission tables are included in the shared read-only catalogue.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req), user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Sign in to continue.' }, { status: 401 });
    if (!dataverseRoles.includes(user.role)) return Response.json({ error: 'Internal staff only.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
    const raw = await req.text();
    if (raw.length > 40000) return Response.json({ error: 'Request too large.' }, { status: 400 });
    const input = JSON.parse(raw), adminActions = ['confirmJake', 'checkShared', 'discover', 'inspect', 'mapping', 'preview', 'sync', 'poll', 'relationships', 'cleanDMA', 'deleteWarranty', 'backfillContactAccounts', 'documentSyncAudit', 'reviews', 'reviewDetails', 'reviewTargets', 'decideReview'];
    if (!['status', 'load', 'save', 'lookup', 'createProject', 'createContact', ...adminActions].includes(input.action)) return Response.json({ error: 'Invalid operation.' }, { status: 400 });
    if (adminActions.includes(input.action) && user.role !== 'admin') return Response.json({ error: 'Administrator access required.' }, { status: 403 });
    if(['poll','sync'].includes(input.action)){const paused=await microsoftSyncPause(base44);if(paused)return Response.json(paused);}
    let config = await flowConfig(base44);
    if (input.action === 'deleteWarranty') return await deleteDataverseWarranty(base44, user, config, input.recordId);
    if (input.action === 'backfillContactAccounts') {
      if (input.cursor != null && (typeof input.cursor !== 'string' || input.cursor.length>4000)) return Response.json({ error: 'Invalid contact backfill page.' }, { status:400 });
      return Response.json(await backfillContactAccounts(base44, await sharedFlowContext(base44, config), { cursor: input.cursor, preview: input.preview !== false }));
    }
    if (input.action === 'createProject') return Response.json(await createDataverseProject(base44,user,config,input));
    if (input.action === 'createContact') return Response.json(await createDataverseContact(base44,user,config,input));
    if (input.action === 'status') {
      const pollState = user.role === 'admin' ? (await base44.entities.DataversePollState.filter({ key: 'primary' }, { limit: 1, fields: ['status', 'last_activity', 'last_completed_at', 'error', 'tables'] })).items[0] || null : null;
      if (pollState) {
        pollState.deletionWarnings = Object.entries(pollState.tables || {}).flatMap(([key, state]) => config?.tables?.[key]?.mappings?.length && state.deletions?.warning ? [{ label: flowSpecs[key]?.label || key, message: state.deletions.warning }] : []);
        delete pollState.tables;
      }
      return Response.json({ writeFields: Object.fromEntries(Object.entries(flowSpecs).map(([key, spec]) => [key, spec.writeRoles.includes(user.role) ? roleFlowMappings(key, config?.tables?.[key]?.mappings || [],user.role).filter(m => m.write).map(m => m.local) : []])), configured: Boolean(config?.source_connection_id), ...(user.role === 'admin' ? { config, specs: flowSpecs, pollState } : { tables: Object.fromEntries(Object.entries(flowSpecs).map(([key, spec]) => [key, { label: spec.label, enabled: Boolean(roleFlowMappings(key, config?.tables?.[key]?.mappings || [],user.role).some(m => m.write)), canWrite: spec.writeRoles.includes(user.role) }])) }) });
    }
    if (input.action === 'poll') return Response.json(await pollDataverse(base44, config, input));
    if (input.action === 'documentSyncAudit') {
      const { auditDocumentSync, auditDocumentPresence } = await import('../../shared/dataverseDocumentAudit.ts');
      if (input.cursor != null && (typeof input.cursor !== 'string' || input.cursor.length > 4000)) return Response.json({error:'Invalid document audit page.'},{status:400});
      const context = await sharedFlowContext(base44, config);
      return Response.json(input.table ? await auditDocumentPresence(base44, context, config, input.table, input.cursor) : await auditDocumentSync(base44, context, config));
    }
    if (input.action === 'relationships') return Response.json(await configureFlowRelationships(base44, await sharedFlowContext(base44, config), config));
    if (input.action === 'confirmJake') {
      const values = await confirmJake(base44, user);
      const data = { key: 'primary', ...values, tables: config?.environment_url === values.environment_url ? config.tables || {} : {} };
      config = config ? await base44.asServiceRole.entities.DataverseFlowConfig.update(config.id, data) : await base44.asServiceRole.entities.DataverseFlowConfig.create(data);
      return Response.json({ config, notice: 'Jake’s account is confirmed for shared reads only.' });
    }
    if (input.action === 'checkShared') {
      const context = await sharedFlowContext(base44, config);
      await flowRequestCheck(context);
      await base44.asServiceRole.entities.DataverseFlowConfig.update(config.id, { last_checked_at: new Date().toISOString() });
      return Response.json({ notice: 'Jake’s shared read connection is available.' });
    }
    if (!flowSpecs[input.table]) return Response.json({ error: 'Choose one of the configured sync tables.' }, { status: 400 });
    if (input.action === 'lookup') {
      if (typeof input.field !== 'string' || input.field.length > 100 || (input.search != null && (typeof input.search !== 'string' || input.search.length > 100)) || (input.selectedId && !isGuid(input.selectedId))) return Response.json({error:'Choose a valid lookup field and search by name.'},{status:400});
      const context = await writeFlowContext(base44, user, config, input);
      const mapping = context.settings.mappings.find(m => m.local === input.field && m.write && ['systemuser','contact','account'].includes(m.lookupTarget?.entity));
      if (!mapping) return Response.json({error:'This field is not an editable person or organisation lookup.'},{status:403});
      const [options, current] = await Promise.all([directoryOptions(context,input.field,input.search || ''),input.selectedId ? directoryOptions(context,input.field,'',input.selectedId) : Promise.resolve({options:[]})]);
      return Response.json({...options,selected:current.options[0] || null});
    }
    if (['load', 'save'].includes(input.action)) {
      const context = await writeFlowContext(base44, user, config, input);
      return Response.json(input.action === 'load' ? await loadFlowRecord(context) : await saveFlowRecord(base44, context, input));
    }
    const context = await sharedFlowContext(base44, config);
    if (input.action === 'cleanDMA') {
      if (input.table !== 'dma') throw new Error('This cleanup is restricted to DMA records.');
      return Response.json(await cleanDataverseDMA(base44, context, config, input.preview !== false));
    }
    if (['reviews', 'reviewDetails', 'reviewTargets', 'decideReview'].includes(input.action)) {
      const settings = config.tables?.[input.table];
      if (!settings?.mappings?.length) throw new Error('Confirm this table mapping first.');
      if (input.action === 'reviews') return Response.json(await listFlowReviews(base44, context, input.table, settings, input));
      if (input.action === 'reviewDetails') return Response.json(await flowReviewDetails(base44, context, input.table, settings, input));
      if (input.action === 'reviewTargets') return Response.json(await searchReviewTargets(base44, context, input.table, settings, input));
      return Response.json(await decideFlowReview(base44, user, context, input.table, settings, input));
    }
    if (input.action === 'discover') return Response.json({ tables: await discoverFlowTables(context, input.table) });
    if (input.action === 'inspect') return Response.json(await inspectFlowTable(context, input.table, input.logicalName));
    if (input.action === 'mapping') {
      const inspected = await inspectFlowTable(context, input.table, input.logicalName);
      const mappings = validateMapping(input.table, inspected, addFlowRelationships(input.table, { mappings: input.mappings }, inspected));
      const columnPlans = validateColumnPlans(input.table, mappings, input.columnPlans ?? config.tables?.[input.table]?.columnPlans ?? {});
      const { fields, suggestions, warning, ...meta } = inspected;
      const previous = config.tables?.[input.table];
      const sameMapping = sameFlowMapping(input.table, previous, mappings, inspected.logicalName);
      const progress = sameMapping ? previous : { revision: crypto.randomUUID(), cursor: '', processed: 0, updated: 0, queued: 0, complete: false };
      const tables = { ...config.tables, [input.table]: { ...progress, ...meta, ...(previous?.dataverseOnly ? { dataverseOnly: true } : {}), mappings, columnPlans, updated_at: new Date().toISOString() } };
      await base44.asServiceRole.entities.DataverseFlowConfig.update(config.id, { tables });
      return Response.json({ tables, notice: 'Mapping confirmed against live Dataverse metadata.' });
    }
    if (input.action === 'preview') {
      const settings = config.tables?.[input.table];
      if (!settings?.mappings?.length) throw new Error('Confirm a mapping first.');
      const select = flowSelection(settings, input.table);
      const data = await flowRequest(context.environment, context.token, `${settings.entitySet}?$select=${select}&$top=3`);
      return Response.json({ records: (data.value || []).map(row => mappedFlowValues(input.table, settings, row)) });
    }
    return Response.json(await syncFlowBatch(base44, context, input.table, config, input.restart === true));
  } catch (error) { return Response.json({ error: error.message || 'Unable to complete Dataverse data flow.', code: error.code || 'flow' }, { status: error.status === 403 ? 403 : error.status === 412 ? 409 : 400 }); }
}
async function flowRequestCheck(context) {
  const { delegatedDataverseIdentity } = await import('../../shared/dataverseUserAuth.ts');
  await delegatedDataverseIdentity(context.environment, context.token);
}