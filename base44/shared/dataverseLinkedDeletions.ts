import { flowSpecs, isGuid } from './dataverseFlowFields.ts';
import { approvalEntity } from './documentApprovalRecords.ts';

export async function applyLinkedDeletions(base44, table, ids) {
  const spec = Object.hasOwn(flowSpecs, table) ? flowSpecs[table] : null;
  if (!spec || !ids.length || ids.length > 50 || !ids.every(isGuid)) throw new Error('Invalid Dataverse deletion batch.');
  const identity = spec.identityField || 'dataverse_id';
  const sourceIds = [...new Set(ids.flatMap(id => [id, id.toLowerCase(), id.toUpperCase()]))];
  const query = { [identity]: { $in: sourceIds } };
  if (table === 'users') {
    // System users are links to independent Hub sign-in accounts, not replicas.
    const users = await base44.entities.User.filter(query);
    const linked = users.filter(user => sourceIds.includes(user[identity]));
    for (let offset = 0; offset < linked.length; offset += 4) {
      await Promise.all(linked.slice(offset, offset + 4).map(user => base44.entities.User.update(user.id, { [identity]: '' })));
    }
    return linked.length;
  }
  if (approvalEntity(table)) await base44.asServiceRole.entities.DocumentApprovalRequest.updateMany({ source_table: table, source_id: { $in: sourceIds }, source_requires_approval: { $ne: false } }, { $set: { source_requires_approval: false } });
  const result = await base44.entities[spec.entity].deleteMany(query);
  if (!result.success || result.has_more) throw new Error(`ALS Hub did not finish applying ${spec.label} deletions.`);
  return result.deleted;
}