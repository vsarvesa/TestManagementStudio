import React from 'react';
import type { ExecutionStatus, JiraStatus, MilestoneStatus, Priority } from '../types';
import { CheckCircle2, XCircle, AlertTriangle, MinusCircle, Circle } from 'lucide-react';

export function PriorityBadge({ priority }: { priority: Priority }) {
  const styles: Record<Priority, string> = {
    Critical: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    High: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    Medium: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    Low: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${styles[priority]}`}>
      {priority}
    </span>
  );
}

export function ExecutionBadge({ status }: { status: ExecutionStatus }) {
  const config: Record<ExecutionStatus, { cls: string; icon: React.ReactNode }> = {
    Passed: {
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      icon: <CheckCircle2 className="w-3 h-3" />,
    },
    Failed: {
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      icon: <XCircle className="w-3 h-3" />,
    },
    Blocked: {
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: <AlertTriangle className="w-3 h-3" />,
    },
    Skipped: {
      cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      icon: <MinusCircle className="w-3 h-3" />,
    },
    Untested: {
      cls: 'bg-slate-800/80 text-slate-400 border-slate-700',
      icon: <Circle className="w-3 h-3" />,
    },
  };
  const { cls, icon } = config[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${cls}`}>
      {icon}
      {status}
    </span>
  );
}

export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  const styles: Record<MilestoneStatus, string> = {
    Active: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    Upcoming: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    Completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${styles[status]}`}>
      {status}
    </span>
  );
}

export function JiraStatusBadge({ status }: { status: JiraStatus }) {
  const styles: Record<JiraStatus, string> = {
    'To Do': 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    'In Progress': 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    'In Review': 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    Done: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${styles[status]}`}>
      {status}
    </span>
  );
}
