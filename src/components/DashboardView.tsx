import React, { useMemo } from 'react';
import {
  LayoutDashboard,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  Flag,
  Link2,
  Layers,
  TrendingUp,
  ArrowRight,
  ShieldAlert,
  Activity,
} from 'lucide-react';
import type {
  ExecutionHistory,
  JiraStory,
  Milestone,
  Project,
  RegressionItem,
  RegressionSuite,
  TestCase,
  TestSuite,
} from '../types';
import { ExecutionBadge, MilestoneStatusBadge, PriorityBadge } from './Badges';

interface Props {
  project: Project;
  suites: TestSuite[];
  testCases: TestCase[];
  milestones: Milestone[];
  regressionSuites: RegressionSuite[];
  regressionItems: RegressionItem[];
  history: ExecutionHistory[];
  jiraStories: JiraStory[];
  onNavigateTab: (tab: 'dashboard' | 'suites' | 'milestones' | 'jira' | 'history') => void;
  onOpenSuite: (suiteId: string) => void;
}

export function DashboardView({
  project,
  suites,
  testCases,
  milestones,
  regressionSuites,
  regressionItems,
  history,
  jiraStories,
  onNavigateTab,
  onOpenSuite,
}: Props) {
  const projectRegIds = useMemo(() => new Set(regressionSuites.map((r) => r.id)), [regressionSuites]);
  const projectRegItems = useMemo(
    () => regressionItems.filter((ri) => projectRegIds.has(ri.regressionSuiteId)),
    [regressionItems, projectRegIds]
  );

  // KPI metrics
  const metrics = useMemo(() => {
    const totalCases = testCases.length;
    const readyCases = testCases.filter((tc) => tc.status === 'Ready').length;
    const criticalHigh = testCases.filter((tc) => tc.priority === 'Critical' || tc.priority === 'High').length;

    const passed = history.filter((h) => h.status === 'Passed').length;
    const failed = history.filter((h) => h.status === 'Failed').length;
    const blocked = history.filter((h) => h.status === 'Blocked').length;
    const skipped = history.filter((h) => h.status === 'Skipped').length;
    const totalRuns = history.length;
    const passRate = totalRuns > 0 ? Math.round((passed / totalRuns) * 100) : 0;

    const totalRegItems = projectRegItems.length;
    const executedRegItems = projectRegItems.filter((ri) => ri.status !== 'Untested').length;
    const regCompletion = totalRegItems > 0 ? Math.round((executedRegItems / totalRegItems) * 100) : 0;

    const coveredStories = jiraStories.filter((j) => Boolean(j.linkedSuiteId)).length;
    const jiraCoverage = jiraStories.length > 0 ? Math.round((coveredStories / jiraStories.length) * 100) : 100;

    return {
      totalCases,
      readyCases,
      criticalHigh,
      passed,
      failed,
      blocked,
      skipped,
      totalRuns,
      passRate,
      totalRegItems,
      executedRegItems,
      regCompletion,
      coveredStories,
      jiraCoverage,
    };
  }, [testCases, history, projectRegItems, jiraStories]);

  // Intelligent Risk & Flaky Case Detection
  const flakyOrFailingCases = useMemo(() => {
    const map = new Map<string, { tc: TestCase; fails: number; passes: number; latest: ExecutionHistory }>();
    for (const h of history) {
      const tc = testCases.find((t) => t.id === h.testCaseId);
      if (!tc) continue;
      const existing = map.get(tc.id) || { tc, fails: 0, passes: 0, latest: h };
      if (h.status === 'Failed') existing.fails += 1;
      if (h.status === 'Passed') existing.passes += 1;
      if (new Date(h.executedAt) > new Date(existing.latest.executedAt)) {
        existing.latest = h;
      }
      map.set(tc.id, existing);
    }
    return Array.from(map.values())
      .filter((item) => item.fails > 0)
      .sort((a, b) => b.fails - a.fails)
      .slice(0, 5);
  }, [history, testCases]);

  const uncoveredJiraStories = useMemo(
    () => jiraStories.filter((j) => !j.linkedSuiteId),
    [jiraStories]
  );

  // Suite Health Breakdown
  const suiteHealth = useMemo(() => {
    return suites.map((s) => {
      const cases = testCases.filter((tc) => tc.suiteId === s.id);
      const caseIds = new Set(cases.map((c) => c.id));
      const runs = history.filter((h) => caseIds.has(h.testCaseId));
      const passed = runs.filter((r) => r.status === 'Passed').length;
      const passRate = runs.length > 0 ? Math.round((passed / runs.length) * 100) : null;
      return {
        suite: s,
        caseCount: cases.length,
        criticalCount: cases.filter((c) => c.priority === 'Critical' || c.priority === 'High').length,
        passRate,
        runCount: runs.length,
      };
    });
  }, [suites, testCases, history]);

  // SVG Donut Ring calculation
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const passArc = metrics.totalRuns > 0 ? (metrics.passed / metrics.totalRuns) * circumference : 0;
  const failArc = metrics.totalRuns > 0 ? (metrics.failed / metrics.totalRuns) * circumference : 0;
  const blockArc = metrics.totalRuns > 0 ? (metrics.blocked / metrics.totalRuns) * circumference : 0;

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-5">
      {/* Header */}
      <div className="px-6 py-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-indigo-400">
            <LayoutDashboard className="w-4 h-4" />
            Quality Overview
          </div>
          <h1 className="text-xl font-semibold text-slate-100 mt-1">{project.name}</h1>
          <p className="text-xs text-slate-400 mt-0.5">{project.description || 'Real-time test coverage, regression readiness, and risk intelligence.'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigateTab('suites')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
          >
            Browse Suites
          </button>
          <button
            onClick={() => onNavigateTab('milestones')}
            className="px-3.5 py-2 rounded-xl studio-accent-btn text-xs font-semibold shadow-sm transition-colors"
          >
            Open Regression Runs
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Test Case Inventory</span>
            <Layers className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-semibold text-slate-100 mt-2">{metrics.totalCases}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {metrics.readyCases} Ready • {metrics.criticalHigh} Critical/High
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Historical Pass Rate</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-semibold text-emerald-500 mt-2">{metrics.passRate}%</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {metrics.passed} Passed / {metrics.failed} Failed ({metrics.totalRuns} runs)
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Regression Readiness</span>
            <Flag className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-semibold text-slate-100 mt-2">{metrics.regCompletion}%</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {metrics.executedRegItems} of {metrics.totalRegItems} regression items executed
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Jira Story Coverage</span>
            <Link2 className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-semibold text-sky-500 mt-2">{metrics.jiraCoverage}%</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {metrics.coveredStories} of {jiraStories.length} stories linked to suites
          </div>
        </div>
      </div>

      {/* Intelligent Insights + Execution Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* AI/Smart Quality Insights */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Studio Intelligence & Risk Radar
            </h2>
            <span className="text-[11px] text-slate-500">Auto-computed from live runs</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Risk 1: Failing / Flaky Cases */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Flaky / Failing Cases ({flakyOrFailingCases.length})
                </span>
                <button
                  onClick={() => onNavigateTab('history')}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5"
                >
                  History <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {flakyOrFailingCases.length === 0 ? (
                <div className="text-xs text-emerald-400/90 py-2">No failing test cases detected.</div>
              ) : (
                <div className="space-y-2">
                  {flakyOrFailingCases.map(({ tc, fails, passes, latest }) => (
                    <div
                      key={tc.id}
                      onClick={() => onOpenSuite(tc.suiteId)}
                      className="cursor-pointer p-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800/80 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-indigo-400">{tc.caseKey}</span>
                          <span className="text-xs text-slate-200 truncate">{tc.title}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {fails} fail{fails > 1 ? 's' : ''} • {passes} pass{passes === 1 ? '' : 'es'}
                        </div>
                      </div>
                      <ExecutionBadge status={latest.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Risk 2: Uncovered Jira Stories */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" />
                  Uncovered Jira Stories ({uncoveredJiraStories.length})
                </span>
                <button
                  onClick={() => onNavigateTab('jira')}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5"
                >
                  Cover Stories <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {uncoveredJiraStories.length === 0 ? (
                <div className="text-xs text-emerald-400/90 py-2">All Jira user stories have linked test suites!</div>
              ) : (
                <div className="space-y-2">
                  {uncoveredJiraStories.map((story) => (
                    <div
                      key={story.id}
                      onClick={() => onNavigateTab('jira')}
                      className="cursor-pointer p-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800/80"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-blue-400">{story.storyKey}</span>
                        <span className="text-[10px] text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded">
                          No Suite
                        </span>
                      </div>
                      <div className="text-xs text-slate-200 truncate mt-1">{story.title}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Execution Outcome Donut Chart */}
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-400" />
            Execution Distribution
          </h2>

          <div className="flex items-center justify-center py-4">
            <div className="relative w-32 h-32 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="10" />
                {metrics.totalRuns > 0 && (
                  <>
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="10"
                      strokeDasharray={`${passArc} ${circumference}`}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="10"
                      strokeDasharray={`${failArc} ${circumference}`}
                      strokeDashoffset={-passArc}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="10"
                      strokeDasharray={`${blockArc} ${circumference}`}
                      strokeDashoffset={-(passArc + failArc)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute text-center">
                <div className="text-xl font-bold text-slate-100">{metrics.passRate}%</div>
                <div className="text-[10px] text-slate-400">Pass Rate</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" /> Passed
              </span>
              <span className="font-mono text-slate-200">{metrics.passed}</span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60">
              <span className="flex items-center gap-1.5 text-rose-400">
                <XCircle className="w-3.5 h-3.5" /> Failed
              </span>
              <span className="font-mono text-slate-200">{metrics.failed}</span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60">
              <span className="flex items-center gap-1.5 text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" /> Blocked
              </span>
              <span className="font-mono text-slate-200">{metrics.blocked}</span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60">
              <span className="text-slate-400">Skipped</span>
              <span className="font-mono text-slate-200">{metrics.skipped}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Suite Health & Milestone Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-2">
        {/* Suite Health Matrix */}
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Test Suite Health</h2>
            <span className="text-[11px] text-slate-500">Click a suite to open</span>
          </div>
          <div className="space-y-2">
            {suiteHealth.map(({ suite, caseCount, criticalCount, passRate, runCount }) => (
              <div
                key={suite.id}
                onClick={() => onOpenSuite(suite.id)}
                className="cursor-pointer p-3 rounded-xl bg-slate-950/50 hover:bg-slate-800/50 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">{suite.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {caseCount} cases • {criticalCount} Critical/High • {runCount} runs
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {passRate !== null ? (
                    <span
                      className={`text-xs font-mono font-semibold ${
                        passRate >= 80 ? 'text-emerald-400' : passRate >= 50 ? 'text-amber-400' : 'text-rose-400'
                      }`}
                    >
                      {passRate}% pass
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">No runs</span>
                  )}
                </div>
              </div>
            ))}
            {suiteHealth.length === 0 && <div className="text-xs text-slate-500 py-4">No suites created yet.</div>}
          </div>
        </div>

        {/* Milestones & Recent Runs */}
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Active Milestones & Regression</h2>
            <button
              onClick={() => onNavigateTab('milestones')}
              className="text-[11px] text-indigo-400 hover:text-indigo-300"
            >
              Manage →
            </button>
          </div>
          <div className="space-y-2.5">
            {milestones.map((ms) => {
              const msRegIds = new Set(
                regressionSuites.filter((r) => r.milestoneId === ms.id).map((r) => r.id)
              );
              const items = regressionItems.filter((ri) => msRegIds.has(ri.regressionSuiteId));
              const passed = items.filter((i) => i.status === 'Passed').length;
              const pct = items.length > 0 ? Math.round((passed / items.length) * 100) : 0;

              return (
                <div key={ms.id} className="p-3 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">{ms.name}</span>
                    <MilestoneStatusBadge status={ms.status} />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {passed}/{items.length} passed
                    </span>
                  </div>
                </div>
              );
            })}
            {milestones.length === 0 && <div className="text-xs text-slate-500 py-4">No milestones yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
