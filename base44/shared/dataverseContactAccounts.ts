import { flowRequest } from './dataverseFlowApi.ts';
import { isGuid } from './dataverseFlowFields.ts';
import { assertMicrosoftSync } from './coMicrosoftPause.ts';

const parent = 'parentcustomerid_account';
export const contactAccountExpand = `&$expand=${parent}($select=accountid)`;
export const contactAccountFromSource = row => Object.hasOwn(row, parent)
  ? (isGuid(row[parent]?.accountid) ? row[parent].accountid.toLowerCase() : null)
  : undefined;

export async function backfillContactAccounts(base44, context, { cursor, preview }) {
  const db = base44.entities;
  const page = await db.Contact.filter({ dataverse_id: { $regex: '^[0-9a-f-]{36}$', $options: 'i' } }, {
    limit: 50, sort: 'id', fields: ['dataverse_id', 'account_id'], ...(cursor ? { cursor } : {}),
  });
  const ids = [...new Set(page.items.map(row => row.dataverse_id).filter(isGuid).map(id => id.toLowerCase()))];
  const filter = ids.map(id => `contactid eq ${id}`).join(' or ');
  const result = ids.length ? await flowRequest(context.environment, context.token,
    `contacts?$select=contactid${contactAccountExpand}&$filter=${encodeURIComponent(filter)}`,
    { headers: { Prefer: 'odata.maxpagesize=50' } }) : { value: [] };
  if (!Array.isArray(result.value) || result['@odata.nextLink']) throw new Error('Unexpected contact lookup result.');
  const parents = new Map(result.value.map(row => [row.contactid?.toLowerCase(), contactAccountFromSource(row)]));
  const updates = page.items.flatMap(row => {
    const value = parents.get(row.dataverse_id.toLowerCase());
    return value !== undefined && value !== (row.account_id || null) ? [{ id: row.id, account_id: value }] : [];
  });
  if (!preview && updates.length) {
    await assertMicrosoftSync(base44);
    await db.Contact.bulkUpdate(updates);
  }
  return { scanned: page.items.length, linked: updates.filter(row => row.account_id).length, cleared: updates.filter(row => !row.account_id).length, nextCursor: page.has_more ? page.next_cursor : null };
}