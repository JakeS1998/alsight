export const documentHandoffs = {
  LegalDocument: { sentField: 'sent_to_client', message: 'not sent to the client', label: 'Review client issue' },
  DMA: { sentField: 'sent_for_signing', message: 'not sent for signing', label: 'Review signing issue' },
};

export function awaitingDocumentHandoff(entity) {
  const handoff = documentHandoffs[entity];
  if (!handoff) return null;
  const sent = handoff.sentField;
  return {
    approval_status: { $regex: '^\\s*approv(?:e|ed)(?:\\s*[-–—]\\s*subject to comments)?\\s*$', $options: 'i' },
    executed: { $nin: ['yes', 'po'] },
    $or: [{ [sent]: { $exists: false } }, { [sent]: null }, { [sent]: '' }],
  };
}

export function handoffDescription(entity, approvalStatus) {
  const approval = /subject to comments/i.test(approvalStatus) ? 'Approved subject to comments' : 'Approved internally';
  return `${approval} · ${documentHandoffs[entity].message}`;
}