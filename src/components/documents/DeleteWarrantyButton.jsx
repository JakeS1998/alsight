import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import useDeletion from '@/components/deletion/useDeletion';
import flowRequest from '@/components/dataverse/flowClient';

export default function DeleteWarrantyButton({ warranty, onDeleted }) {
  const { user } = useAuth();
  const deletion = useDeletion('Warranty');
  const cache = useQueryClient();
  if (user?.role !== 'admin') return null;
  function remove() {
    deletion.request({
      id: warranty.id,
      label: `warranty${warranty.warranty_id ? ` ${warranty.warranty_id}` : ''}`,
      description: warranty.dataverse_id ? 'This removes the warranty record from ALS Hub and Dataverse. It does not delete the linked file.' : 'This removes the warranty record from ALS Hub. It does not delete the linked file.',
      onDelete: async () => {
        await flowRequest('deleteWarranty', { recordId: warranty.id });
        onDeleted?.(warranty.id);
        for (const key of ['project-documents', 'adaptive-today', 'approval-summary', 'approval-inbox']) void cache.invalidateQueries({ queryKey: [key] });
      },
    });
  }
  return <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={remove}><Trash2 size={14} /> Delete warranty</Button>;
}