import { base44 } from '@/api/base44Client';

const uniqueIds = values => [...new Set(values.filter(Boolean))];
const indexProjects = projects => new Map(projects.flatMap(project => [project.id, project.dataverse_id].filter(Boolean).map(id => [id, project.name])));

export default async function attentionTaskProjects(rows, previewProjects = []) {
  const tasks = rows.filter(row => row.taskEntity);
  const opportunityIds = uniqueIds(tasks.filter(row => !row.project_id).map(row => row.opportunity_id));
  const names = indexProjects(previewProjects);
  // A name lookup must not hide an assigned task if its linked record is inaccessible.
  const opportunities = opportunityIds.length ? (await base44.entities.Opportunity.filter(
    { id: { $in: opportunityIds } }, { limit: opportunityIds.length, fields: ['project_id'] }
  ).catch(() => ({ items: [] }))).items : [];
  const linkedProjects = new Map(opportunities.map(opportunity => [opportunity.id, opportunity.project_id]));
  const projectId = row => row.project_id || linkedProjects.get(row.opportunity_id);
  const missing = uniqueIds(tasks.map(projectId).filter(id => !names.has(id)));
  if (missing.length) {
    const { items } = await base44.entities.Project.filter(
      { $or: [{ id: { $in: missing } }, { dataverse_id: { $in: missing } }] },
      { limit: missing.length * 2, fields: ['name', 'dataverse_id'] }
    ).catch(() => ({ items: [] }));
    for (const [id, name] of indexProjects(items)) names.set(id, name);
  }
  return rows.map(row => {
    const projectName = row.taskEntity && names.get(projectId(row));
    return projectName ? { ...row, projectName } : row;
  });
}