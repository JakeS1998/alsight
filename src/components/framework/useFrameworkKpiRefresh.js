import {useEffect} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
export default function useFrameworkKpiRefresh(user) {
 const client=useQueryClient();
 useEffect(()=>{
  if(!user?.id || user.role==='framework_stakeholder')return;
  let timer;
  const refresh=()=>{
   if(timer)return;
   timer=setTimeout(()=>{
    timer=null;
    const queryKey=['framework-kpi-summary',user.id];
    client.refetchQueries({queryKey,type:'active',stale:true},{cancelRefetch:false});
   },1000);
  };
  const unsubscribe=base44.entities.FrameworkProjectReport.subscribe(refresh);
  return ()=>{clearTimeout(timer);unsubscribe();};
 },[client,user?.id,user?.role]);
}