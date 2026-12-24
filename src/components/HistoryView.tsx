import React, { useMemo, useState } from 'react';
import { History, Search, CheckCircle2, XCircle, AlertTriangle, Activity } from 'lucide-react';
import type { ExecutionHistory, TestCase } from '../types';
import { ExecutionBadge } from './Badges';

interface Props {
  history: ExecutionHistory[];
  testCases: TestCase[];
}

export function HistoryView({ history, testCases }: Props) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const summary = useMemo(() => {
    const passed = history.filter((h) => h.status === 'Passed').length;
    const failed = history.filter((h) => h.status === 'Failed').length;
    const blocked = history.filter((h) => h.status === 'Blocked').length;
    const total = history.length;
    const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
    return { passed, failed, blocked, total, passRate };
  }, [history]);

  const filtered = useMemo(() => {
    return history.filter((h) => {
      if (statusFilter !== 'ALL' && h.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const tc = testCases.find((t) => t.id === h.testCaseId);
        const match =
          tc?.caseKey.toLowerCase().includes(q) ||
          tc?.title.toLowerCase().includes(q) ||
          h.regressionSuiteName.toLowerCase().includes(q) ||
          h.milestoneName.toLowerCase().includes(q) ||
          h.notes.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [history, statusFilter, search, testCases]);

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Total Executions</div>
            <div className="text-2xl font-bold text-slate-100 mt-1">{summary.total}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Passed Runs</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">{summary.passed}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Failed Runs</div>
            <div className="text-2xl font-bold text-rose-400 mt-1">{summary.failed}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
            <XCircle className="w-5 h-5" />
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Historical Pass Rate</div>
            <div className="text-2xl font-bold text-slate-100 mt-1">{summary.passRate}%</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* History Log Table */}
      <div className="flex-1 min-h-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-100">Passed & Failed Execution History</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search case, milestone, notes..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {(['ALL', 'Passed', 'Failed', 'Blocked', 'Skipped'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  statusFilter === st
                    ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
          {filtered.map((h) => {
            const tc = testCases.find((t) => t.id === h.testCaseId);
            return (
              <div key={h.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-800/30">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <ExecutionBadge status={h.status} />
                  <span className="font-mono text-xs font-semibold text-indigo-400 shrink-0">
                    {tc?.caseKey || 'DELETED'}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {tc?.title || 'Deleted Test Case'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{h.milestoneName}</span>
                      <span>→</span>
                      <span className="text-slate-300">{h.regressionSuiteName}</span>
                      {h.notes && <span className="text-slate-500 italic">• "{h.notes}"</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-400 shrink-0">
                  <div className="text-slate-300 font-medium">{h.executedBy}</div>
                  <div>{new Date(h.executedAt).toLocaleString()}</div>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-500">
              No execution history records match your filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
