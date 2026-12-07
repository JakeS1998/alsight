import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import DataverseRecordEdit from '@/components/dataverse/DataverseRecordEdit';
import { WarrantyDetails } from '@/components/documents/WarrantyDetails';

export default function WarrantyRegisterDetails({ userId, warranty, accountMap, onUpdated }) {
  const projectId = warranty.project_id;
  const project = useQuery({
    queryKey: ['warranty-edit-project', userId, projectId],
    enabled: Boolean(projectId),
    retry: false,
    queryFn: async () => {
      if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(projectId)) {
        const { items } = await base44.entities.Project.filter({ dataverse_id: projectId }, { limit: 1, fields: ['dataverse_id'] });
        return items.some(item => item.dataverse_id === projectId);
      }
      const item = await base44.entities.Project.get(projectId).catch(error => [403, 404].includes(error.status) ? null : Promise.reject(error));
      return item?.id === projectId;
    },
  });
  if (projectId && project.isPending) return <p role="status" className="text-sm text-muted-foreground">Checking project access…</p>;
  if (project.isError) return <div role="alert" className="text-sm text-destructive">Could not check project access. <Button type="button" variant="link" size="sm" onClick={() => project.refetch()}>Try again</Button></div>;
  if (!project.data) return <p className="text-sm text-muted-foreground">You can only edit warranties for projects in your portfolio.</p>;
  return <DataverseRecordEdit table="warranties" record={warranty} onUpdated={onUpdated}>
    <WarrantyDetails warranty={warranty} accountMap={accountMap} />
    {!warranty.dataverse_id && <p className="mt-3 text-sm text-muted-foreground">This warranty must be linked to Dataverse before it can be edited.</p>}
  </DataverseRecordEdit>;
}