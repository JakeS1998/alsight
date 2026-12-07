import React from 'react';
import ContingencyOperations from '@/components/contingency/live/ContingencyOperations';
import {Routes,Route} from 'react-router-dom';
import {useAuth} from '@/lib/AuthContext';
import AccessDenied from '@/pages/AccessDenied';
import useContingencyMenu from '@/components/navigation/useContingencyMenu';
import PageLoadingSkeleton from '@/components/loading/PageLoadingSkeleton';
import PageNotFound from '@/lib/PageNotFound';
import ContingencyContext from '@/components/contingency/ContingencyContext';
import ContingencyShell from '@/components/contingency/ContingencyShell';
import ContingencyDashboard from '@/components/contingency/ContingencyDashboard';
import ContingencyActivation from '@/components/contingency/ContingencyActivation';
import ContingencyProjects from '@/components/contingency/ContingencyProjects';
import ContingencyProjectDetail from '@/components/contingency/ContingencyProjectDetail';
import ContingencyDocuments from '@/components/contingency/ContingencyDocuments';
import ContingencyReports from '@/components/contingency/ContingencyReports';
import ContingencyPacks from '@/components/contingency/ContingencyPacks';
import ContingencyPeople from '@/components/contingency/ContingencyPeople';
import ContingencyUpdates from '@/components/contingency/ContingencyUpdates';
import ContingencyRecovery from '@/components/contingency/ContingencyRecovery';
import ContingencyAudit from '@/components/contingency/ContingencyAudit';
import ContingencyFeasibility from '@/components/contingency/ContingencyFeasibility';
import '@/components/contingency/contingency.css';
export default function Contingency(){
 const {user}=useAuth(),{visible,isPending}=useContingencyMenu(user);
 if(visible)return <ContingencyOperations/>;
 return isPending?<PageLoadingSkeleton/>:<AccessDenied/>;
}