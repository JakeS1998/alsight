import { assertMicrosoftSync } from './coMicrosoftPause.ts';
import { flowRequest } from './dataverseFlowApi.ts';
import { flowSpecs, isGuid, isName } from './dataverseFlowFields.ts';
import { personalDataverseContext, getPersonalDataverseToken } from './dataverseUserAuth.ts';
import { applyDocumentDeletions } from './dataverseDocumentDelta.ts';

export async function deleteDataverseWarranty(base44, user, config, recordId) {
  if (user.role !== 'admin') return Response.json({ error: 'Administrator access required.' }, { status: 403 });
  if (typeof recordId !== 'string' || !/^[a-z\d_-]{1,100}$/i.test(recordId)) return Response.json({ error: 'Choose a valid warranty.' }, { status: 400 });
  const warranties = base44.entities.Warranty;
  const warranty = await warranties.get(recordId).catch(error => (error.status ?? error.response?.status) === 404 ? null : Promise.reject(error));
  if (!warranty) return Response.json({ deleted: true });
  const sourceId = warranty.dataverse_id;
  if (sourceId == null || sourceId === '') {
    await warranties.delete(warranty.id);
    return Response.json({ deleted: true });
  }

  const settings = config?.tables?.warranties;
  if (!isGuid(sourceId) || !settings?.mappings?.length || !flowSpecs.warranties.sourceNames.includes(settings.logicalName) || !isName(settings.entitySet) || !isName(settings.primaryId)) {
    throw new Error('Review this warranty’s Dataverse link and table mapping before deleting it.');
  }
  await assertMicrosoftSync(base44);
  const { environment, record: connection } = await personalDataverseContext(base44, user);
  if (environment !== config.environment_url) throw new Error('The Dataverse environment changed. Review the warranty mapping before deleting.');
  const token = await getPersonalDataverseToken(base44, user, environment, connection);
  const id = sourceId.toLowerCase();
  try {
    await flowRequest(environment, token, `${settings.entitySet}(${id})`, { method: 'DELETE', headers: { 'If-Match': '*' } });
  } catch (error) {
    if (error.status !== 404) throw error;
    // A missing table is not proof that the warranty was already deleted.
    const filter = encodeURIComponent(`${settings.primaryId} eq ${id}`);
    const result = await flowRequest(environment, token, `${settings.entitySet}?$select=${settings.primaryId}&$filter=${filter}&$top=1`);
    if (!Array.isArray(result?.value) || result.value.length || result['@odata.nextLink']) throw error;
  }
  await applyDocumentDeletions(base44, 'warranties', [...new Set([sourceId, id])]);
  return Response.json({ deleted: true });
}