import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
import FrameworkManualPopulation from '@/components/framework/FrameworkManualPopulation';

const manualPrefix='Manually entered: ';
export default function FrameworkPopulationImpact({report,onChanged,canEdit=false,disabled=false,onLookupChange,onManualChange,manualDraft}) {
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[lookupFailed,setLookupFailed]=useState(false);
 const hasEvidence=Number.isInteger(report.population_impact)&&Boolean(report.population_source_url&&report.population_source_year);
 const savedManual=!report.population_source_url&&report.population_source_note?.startsWith(manualPrefix);
 const showManual=canEdit&&onManualChange&&!hasEvidence&&(savedManual||lookupFailed||report.population_checked_at);
 const manualValue=manualDraft || (savedManual?{count:String(report.population_impact??''),basis:report.population_source_note.slice(manualPrefix.length)}:{count:'',basis:''});
 const lookup=async()=>{
  setBusy(true);onLookupChange?.(true);setMessage('');
  try{
   const {data}=await base44.functions.invoke('updateUKLFKpis',{reportId:report.id,action:'population'});
   if(data.error)throw new Error(data.error);
   onChanged?.(data.kpis);
   setLookupFailed(Boolean(data.warning));
   setMessage(data.warning || 'ALICE population evidence saved.');
  }catch(error){setLookupFailed(true);setMessage(error.response?.data?.error || error.message);}
  finally{setBusy(false);onLookupChange?.(false);}
 };
 return <section className="space-y-2 rounded-lg border border-border p-4">
  <h4 className="font-semibold">Population Impact · 10-mile radius</h4>
  <p className="text-2xl font-bold">{report.population_impact==null?'Not recorded':report.population_impact.toLocaleString('en-GB')}</p>
  <p className="text-xs text-muted-foreground">Residents living within 10 miles of the site. Potential reach, not participation or achieved outcomes.</p>
  {report.population_source_url && <a href={report.population_source_url} target="_blank" rel="noopener noreferrer" className="block text-xs underline">Population evidence · {report.population_source_year}</a>}
  {report.population_source_note && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{report.population_source_note}</p>}
  {canEdit && <button type="button" disabled={busy||disabled} onClick={lookup} className="rounded-md border border-input px-3 py-2 text-sm disabled:opacity-50">{busy?'ALICE is checking population…':'Ask ALICE for Population Impact'}</button>}
  {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  {showManual && <FrameworkManualPopulation value={manualValue} onChange={onManualChange} disabled={disabled||busy} dirty={Boolean(manualDraft)}/>}
 </section>;
}