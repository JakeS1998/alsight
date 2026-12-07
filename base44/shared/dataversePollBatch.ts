import { flowRequest } from './dataverseFlowApi.ts';
import { flowSpecs, isGuid } from './dataverseFlowFields.ts';
import { flowSelection } from './dataverseFlowValues.ts';
import { prepareFlowBatch } from './dataverseFlowBatchReview.ts';
import { applyFlowUpdates } from './dataverseFlowApply.ts';
import {assertMicrosoftSync} from './coMicrosoftPause.ts';
import {applyDocumentDeletions, readDocumentDelta, trackDocumentChanges} from './dataverseDocumentDelta.ts';
import {deletionMetadata, readDeletionFeed} from './dataverseDeletionFeed.ts';
import {applyLinkedDeletions} from './dataverseLinkedDeletions.ts';
export async function pollFlowBatch(base44, context, table, settings, previous = {}, preview = false, cycle = null) {
  await assertMicrosoftSync(base44);
  const metadata = trackDocumentChanges(table) ? await deletionMetadata(context, settings) : null;
  const documentDelta = metadata?.ChangeTrackingEnabled === true;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([table === 'contacts' ? 'dataverse-authority-v3-contact-parent-account' : documentDelta ? 'dataverse-document-delta-v1' : 'dataverse-authority-v1', ...(documentDelta ? [context.record?.dataverse_user_id || context.record?.id] : []), context.environment, settings.logicalName, settings.mappings, Boolean(settings.dataverseOnly), settings.columnPlans || {}])));
  const fingerprint = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const checkpoint = previous.fingerprint === fingerprint ? previous : {};
  if (documentDelta) {
    const batch = await readDocumentDelta(context, settings, flowSelection(settings, table), checkpoint);
    if (preview) return { table, sampled: batch.rows.length, has_more: Boolean(batch.next), tracks_deletions: true };
    const prepared = await prepareFlowBatch(base44, context, table, settings, batch.rows, true);
    await assertMicrosoftSync(base44);
    await applyFlowUpdates(base44, table, flowSpecs[table], prepared.updates, prepared.appliedReviews, batch.rows.map(row => row[settings.primaryId]));
    const deleted = batch.deleted.length ? await applyDocumentDeletions(base44, table, batch.deleted) : 0;
    const baseline = batch.reset || !checkpoint.delta_link || checkpoint.initial_scan;
    return { fingerprint, cursor: batch.next, delta_link: batch.delta || (batch.reset ? '' : checkpoint.delta_link || ''), last_checked_at: new Date().toISOString(), last_batch: {...prepared.counts, deleted}, initial_scan: Boolean(batch.next && baseline), processed: (!batch.reset && checkpoint.cursor ? checkpoint.processed || 0 : 0) + batch.rows.length + batch.deleted.length };
  }
  const connection = context.record?.dataverse_user_id || context.record?.id || '';
  const deletionCheckpoint = checkpoint.deletion_connection === connection ? checkpoint.deletions : undefined;
  const readDeletes = () => readDeletionFeed(context, settings, deletionCheckpoint, metadata);
  const finish = async state => {
    const feed = await readDeletes();
    let deleted = 0;
    if (feed.deleted.length) {
      await assertMicrosoftSync(base44);
      deleted = await applyLinkedDeletions(base44, table, feed.deleted);
    }
    return { ...state, deletions: feed.state, deletion_connection: connection, last_checked_at: new Date().toISOString(), last_batch: { ...state.last_batch, deleted } };
  };
  if (cycle && checkpoint.data_cycle === cycle) return finish({ ...checkpoint, last_batch: {} });
  const windowEnd = checkpoint.window_end || new Date(Date.now() - 30000).toISOString();
  const since = checkpoint.watermark ? new Date(Date.parse(checkpoint.watermark) - 120000).toISOString() : '';
  const select = flowSelection(settings, table);
  const filter = `${since ? `modifiedon ge ${since} and ` : ''}modifiedon le ${windowEnd}`;
  const path = checkpoint.cursor || `${settings.entitySet}?$select=${select}&$filter=${encodeURIComponent(filter)}&$orderby=modifiedon,${settings.primaryId}`;
  const address = new URL(path, `${context.environment}/api/data/v9.2/`);
  if (address.origin !== context.environment || address.pathname !== `/api/data/v9.2/${settings.entitySet}`) throw new Error('Invalid automatic sync cursor.');
  const data = await flowRequest(context.environment, context.token, path, { headers: { Prefer: 'odata.maxpagesize=50' } });
  if (!Array.isArray(data.value) || data.value.length > 50 || data.value.some(row => !isGuid(row[settings.primaryId]))) throw new Error('Dataverse returned an invalid automatic sync batch.');
  const next = data['@odata.nextLink'] || '';
  if (next) { const url = new URL(next); if (url.origin !== context.environment || url.pathname !== address.pathname) throw new Error('Invalid Dataverse continuation address.'); }
  if (preview) {
    const feed = await readDeletes();
    return { table, sampled: data.value.length, has_more: Boolean(next), tracks_deletions: !feed.state.warning, deletion_mode: feed.state.mode };
  }
  const { updates, counts, appliedReviews } = await prepareFlowBatch(base44, context, table, settings, data.value, true);
  await assertMicrosoftSync(base44);
  await applyFlowUpdates(base44, table, flowSpecs[table], updates, appliedReviews, data.value.map(row=>row[settings.primaryId]));
  // Finish reading the update window before applying deletions, so a later update page cannot restore a deleted row.
  const state = { deletions: deletionCheckpoint || {}, deletion_connection: connection, data_cycle: next ? '' : cycle, fingerprint, watermark: next ? checkpoint.watermark || '' : windowEnd, window_end: next ? windowEnd : '', cursor: next, last_checked_at: new Date().toISOString(), last_batch: counts, initial_scan: Boolean(next && !checkpoint.watermark), processed: (checkpoint.cursor ? checkpoint.processed || 0 : 0) + data.value.length };
  return next ? state : finish(state);
}