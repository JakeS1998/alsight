import { base44 } from '@/api/base44Client';

const uniqueIds = values => [...new Set(values.filter(Boolean))];
const indexProjects = projects => new Map(projects.flatMap(project => [project.id, project.dataverse_id].filter(Boolean).map(id => [id, project.name])));

export default async function attentionTaskProjects(rows, previewProjects = []) {
  const tasks = rows.filter(row => row.taskEntity);
  if (!tasks.length) return rows;
  const opportunityIds = uniqueIds(tasks.filter(row => !row.project_id).map(row => row.opportunity_id));
  const names = indexProjects(previewProjects);
  // Keep assigned tasks visible even when their related records cannot be read.
  const opportunities = opportunityIds.length ? (await base44.entities.Opportunity.filter(
    { id: { $in: opportunityIds } }, { limit: opportunityIds.length, fields: ['id', 'project_id'] }
  ).catch(() => ({ items: [] }))).items : [];
  const directLinks = new Map(opportunities.map(opportunity => [opportunity.id, opportunity.project_id]));
  const remaining = opportunityIds.filter(id => !directLinks.get(id));
  const links = remaining.length ? (await base44.entities.CRMProjectLink.filter(
    { opportunity_id: { $in: remaining } }, { limit: 200, fields: ['opportunity_id', 'project_id'] }
  ).catch(() => ({ items: [] }))).items : [];
  const linkedProjects = new Map();
  for (const link of links) {
    if (!link.project_id) continue;
    const ids = linkedProjects.get(link.opportunity_id) || [];
    linkedProjects.set(link.opportunity_id, [...ids, link.project_id]);
  }
  const projectIds = row => {
    const direct = row.project_id || directLinks.get(row.opportunity_id);
    return direct ? [direct] : linkedProjects.get(row.opportunity_id) || [];
  };
  const missing = uniqueIds(tasks.flatMap(projectIds).filter(id => !names.has(id)));
  if (missing.length) {
    const { items } = await base44.entities.Project.filter(
      { $or: [{ id: { $in: missing } }, { dataverse_id: { $in: missing } }] },
      { limit: Math.min(500, missing.length * 2), fields: ['id', 'name', 'dataverse_id'] }
    ).catch(() => ({ items: [] }));
    for (const [id, name] of indexProjects(items)) names.set(id, name);
  }
  return rows.map(row => {
    if (!row.taskEntity || row.projectName) return row;
    const ids = projectIds(row);
    const projectName = uniqueIds(ids.map(id => names.get(id))).join(', ');
    const projectLabel = projectName || (ids.length || (row.opportunity_id && !directLinks.has(row.opportunity_id)) ? 'Project unavailable' : 'No linked project');
    return { ...row, projectName, projectLabel };
  });
}