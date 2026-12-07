import { flowSpecs, validateFlowValue } from './dataverseFlowFields.ts';
import { sourceFlowBlanks } from './dataverseSourceValues.ts';
import { contactAccountExpand, contactAccountFromSource } from './dataverseContactAccounts.ts';
export function flowSelection(settings, table) {
  return [...new Set([settings.primaryId, ...settings.mappings.map(m => m.queryName || m.source), ...(table === 'users' ? ['internalemailaddress', 'fullname'] : [])])].join(',') + (table === 'contacts' && settings.logicalName === 'contact' ? contactAccountExpand : '');
}
export function mappedFlowValues(table, settings, row) {
  const values = sourceFlowBlanks(table, settings), spec = flowSpecs[table];
  for (const m of settings.mappings) {
    if (settings.columnPlans?.[m.local] === 'base44_only') continue;
    let value = row[m.queryName || m.source] ?? null;
    if (value !== null && m.values) {
      const flexible = (table === 'documents' && m.local === 'document_type') || (table === 'warranties' && m.local === 'warranty_status');
      const label = row[`${m.queryName || m.source}@OData.Community.Display.V1.FormattedValue`];
      if (Object.hasOwn(m.values, String(value))) value = m.values[String(value)];
      else if (flexible && typeof label === 'string' && label.trim() && label.length <= 200) value = label.trim();
      else throw new Error(`Unmapped Dataverse choice for ${m.local}. Review this field's option mapping.`);
    }
    const targetType = spec.fields[m.local];
    const numeric = ['Money', 'Decimal', 'Double', 'Integer', 'BigInt'].includes(targetType);
    if (numeric && typeof value === 'string') {
      const text = value.trim();
      if (!text) value = null;
      else if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) value = Number(text);
      else throw new Error(`Dataverse ${m.local.replaceAll('_', ' ')} must contain a numeric value.`);
    }
    const fixedChoice = m.local === 'status' || (table === 'accounts' && m.local === 'account_type');
    if (value !== null && ['String', 'Memo'].includes(m.localType) && spec.enums?.[m.local] && !spec.enums[m.local].includes(value) && (fixedChoice || !m.choiceOptions?.length)) throw new Error(`Invalid choice for ${m.local}. Review the option mapping.`);
    if ((value === null || value === '') && ['String', 'Memo'].includes(m.localType) && spec.enums?.[m.local]) {
      values[m.local] = spec.enums[m.local].includes('') ? '' : null;
    } else values[m.local] = validateFlowValue(numeric ? targetType : m.localType, value, false, 10000);
    if (/^email[23]?$/.test(m.local) && values[m.local] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[m.local])) throw new Error(`Dataverse contains an invalid email for ${m.local}.`);
    if (m.local === 'sqq_expiry' || m.local === 'commercial_start' || m.local === 'commercial_end') values[m.local] = values[m.local]?.slice(0, 10) || null;
  }
  if (table === 'contacts' && settings.logicalName === 'contact') {
    const account = contactAccountFromSource(row);
    if (account !== undefined) values.account_id = account;
  }
  return values;
}
export const reviewScope = (context, table, settings) => ({ environment_url: context.environment, table, mapping_revision: settings.revision || 'legacy', logical_name: settings.logicalName });
export const normalisedEmail = email => String(email || '').trim().toLowerCase();