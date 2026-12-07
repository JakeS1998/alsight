import React, { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { TASK_SOURCES } from '@/components/tasks/assignedTaskQueries';

export const TodayTaskContext = createContext(null);
export const todayTaskSource = item => TASK_SOURCES.find(source => source.entity === item.taskEntity || (!item.taskEntity && item.key?.startsWith(`${source.entity}-`)));

export default function TodayTaskLink({ item, to = item.to, className, style, onClick, children }) {
  const openTask = useContext(TodayTaskContext);
  if (!openTask || !todayTaskSource(item)) return <Link to={to} className={className} style={style} onClick={onClick}>{children}</Link>;
  return <button type="button" aria-haspopup="dialog" className={`text-left ${className || ''}`} style={style} onClick={event => openTask({ item, to, trigger: event.currentTarget })}>{children}</button>;
}