import React from 'react';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';

export default function FrameworkManualPopulation({value,onChange,disabled,dirty}) {
 const required=dirty && (value.count!=='' || value.basis!=='');
 return <fieldset disabled={disabled} className="space-y-2 border-t border-border pt-3">
  <legend className="text-sm font-medium">Enter population impact manually</legend>
  <p className="text-xs text-muted-foreground">Use the number of residents within 10 miles of the site, not the total population of the local authority. Save with the other KPIs.</p>
  <label className="block space-y-1 text-sm"><span>Residents within 10 miles</span><Input type="number" min={0} max={100000000} step={1} required={required} value={value.count} onChange={event=>onChange({...value,count:event.target.value})}/></label>
  <label className="block space-y-1 text-sm"><span>Source or calculation method</span><Textarea rows={2} maxLength={980} required={required} value={value.basis} onChange={event=>onChange({...value,basis:event.target.value})}/></label>
 </fieldset>;
}