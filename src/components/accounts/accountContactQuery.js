const escape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalise = value => String(value || '').trim().toLowerCase();
const sharedDomains = new Set(['gmail.com','googlemail.com','outlook.com','hotmail.com','hotmail.co.uk','live.com','yahoo.com','yahoo.co.uk','icloud.com','aol.com','msn.com','btinternet.com','proton.me','protonmail.com','mail.com','gov.uk','org.uk','co.uk']);
export function accountContactDomains(account) {
  let websiteDomain = '';
  if (account.website) {
    try { websiteDomain = new URL(/^https?:\/\//i.test(account.website) ? account.website : `https://${account.website}`).hostname.toLowerCase().replace(/^www\./, ''); }
    catch { /* Invalid recorded websites are not used for matching. */ }
  }
  return [...new Set([websiteDomain,normalise(account.email).split('@')[1]].filter(domain => domain?.includes('.') && !sharedDomains.has(domain)))];
}
export default function accountContactQuery(account) {
  const clauses = [];
  if (account.company_number?.trim()) clauses.push({ company_number: { $regex: `^${escape(account.company_number.trim())}$`, $options: 'i' } });
  for (const name of new Set([account.company_name,account.name].map(normalise).filter(Boolean))) clauses.push({ company_name: { $regex: `^${escape(name)}$`, $options: 'i' } });
  for (const domain of accountContactDomains(account)) for (const field of ['email','email2','email3']) clauses.push({ [field]: { $regex: `@${escape(domain)}$`, $options: 'i' } });
  if (account.primary_contact_id) {clauses.push({ dataverse_id: account.primary_contact_id });if(/^[a-f0-9]{24}$/i.test(account.primary_contact_id)) clauses.push({id:account.primary_contact_id});}
  const ids = [account.id, account.dataverse_id].filter(Boolean);
  return { $or: [{ account_id: { $in: ids } }, ...(clauses.length ? [{ $and: [{ account_id: { $in: [null, ''] } }, { $or: clauses }] }] : [])] };
}
export function contactBelongsToAccount(account,contact) {
  if (!account || !contact) return false;
  if (contact.account_id) return [account.id, account.dataverse_id].includes(contact.account_id);
  return !!(account.primary_contact_id && [contact.id,contact.dataverse_id].includes(account.primary_contact_id))
    || !!(normalise(account.company_number) && normalise(account.company_number) === normalise(contact.company_number))
    || [account.name,account.company_name].some(name => normalise(name) && normalise(name) === normalise(contact.company_name))
    || ['email','email2','email3'].some(field=>accountContactDomains(account).includes(normalise(contact[field]).split('@')[1]));
}