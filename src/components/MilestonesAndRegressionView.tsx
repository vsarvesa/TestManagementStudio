import React, { useEffect, useMemo, useState } from 'react';
import {
  Flag,
  Plus,
  Play,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  MinusCircle,
  ListPlus,
  Trash2,
  Calendar,
  Server,
  CheckSquare,
  Square,
  Upload,
} from 'lucide-react';
import type {
  Milestone,
  MilestoneStatus,
  Project,
  RecordedExecutionStatus,
  RegressionItem,
  RegressionSuite,
  TestCase,
  TestSuite,
} from '../types';
import { ExecutionBadge, MilestoneStatusBadge, PriorityBadge } from './Badges';
import { Modal } from './Modal';
import { api } from '../api';
import { parseCiReportFile, type ParsedCiTestResult } from '../utils/ciResultsParser';

interface Props {
  project: Project;
  milestones: Milestone[];
  regressionSuites: RegressionSuite[];
  regressionItems: RegressionItem[];
  suites: TestSuite[];
  testCases: TestCase[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function MilestonesAndRegressionView({
  project,
  milestones,
  regressionSuites,
  regressionItems,
  suites,
  testCases,
  onRefresh,
  onToast,
}: Props) {
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string | null>(milestones[0]?.id || null);

  useEffect(() => {
    setSelectedMilestoneId(milestones[0]?.id || null);
    setSelectedRegId(null);
  }, [project.id]);

  const activeMilestone = milestones.find((m) => m.id === selectedMilestoneId) || milestones[0] || null;

  const milestoneRegSuites = useMemo(() => {
    if (!activeMilestone) return [];
    return regressionSuites.filter((r) => r.milestoneId === activeMilestone.id);
  }, [regressionSuites, activeMilestone]);

  const [selectedRegId, setSelectedRegId] = useState<string | null>(null);
  const activeRegSuite =
    milestoneRegSuites.find((r) => r.id === selectedRegId) || milestoneRegSuites[0] || null;

  const activeRegItems = useMemo(() => {
    if (!activeRegSuite) return [];
    return regressionItems.filter((ri) => ri.regressionSuiteId === activeRegSuite.id);
  }, [regressionItems, activeRegSuite]);

  const stats = useMemo(() => {
    const counts = { Passed: 0, Failed: 0, Blocked: 0, Skipped: 0, Untested: 0 };
    activeRegItems.forEach((ri) => {
      counts[ri.status] = (counts[ri.status] || 0) + 1;
    });
    const total = activeRegItems.length;
    const passRate = total > 0 ? Math.round((counts.Passed / total) * 100) : 0;
    return { ...counts, total, passRate };
  }, [activeRegItems]);

  // Modals
  const [showMsModal, setShowMsModal] = useState(false);
  const [msForm, setMsForm] = useState({
    name: '',
    description: '',
    targetDate: '',
    status: 'Active' as MilestoneStatus,
  });

  const [showRegModal, setShowRegModal] = useState(false);
  const [showCiModal, setShowCiModal] = useState(false);
  const [ciFormat, setCiFormat] = useState('');
  const [ciError, setCiError] = useState<string | null>(null);
  const [ciImporting, setCiImporting] = useState(false);
  const [ciExecutedBy, setCiExecutedBy] = useState('CI/CD Runner');
  const [ciMatches, setCiMatches] = useState<
    Array<{ parsed: ParsedCiTestResult; item: RegressionItem | null; tc: TestCase | null }>
  >([]);
  const [regForm, setRegForm] = useState({
    name: '',
    description: '',
    environment: 'Staging',
  });

  const [showAddCasesModal, setShowAddCasesModal] = useState(false);
  const [pickerSuiteId, setPickerSuiteId] = useState<string>('ALL');
  const [pickedCaseIds, setPickedCaseIds] = useState<Set<string>>(new Set());

  const [executeTarget, setExecuteTarget] = useState<{ item: RegressionItem; tc: TestCase } | null>(null);
  const [stepResults, setStepResults] = useState<Record<string, 'Passed' | 'Failed'>>({});
  const [execForm, setExecForm] = useState<{
    status: RecordedExecutionStatus;
    executedBy: string;
    notes: string;
  }>({
    status: 'Passed',
    executedBy: 'QA Engineer',
    notes: '',
  });

  const existingCaseIdsInReg = useMemo(
    () => new Set(activeRegItems.map((ri) => ri.testCaseId)),
    [activeRegItems]
  );

  const pickerCases = useMemo(() => {
    return testCases.filter((tc) => {
      if (pickerSuiteId !== 'ALL' && tc.suiteId !== pickerSuiteId) return false;
      return true;
    });
  }, [testCases, pickerSuiteId]);

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msForm.name.trim()) return;
    const created = await api.createMilestone({ projectId: project.id, ...msForm });
    setSelectedMilestoneId(created.id);
    setMsForm({ name: '', description: '', targetDate: '', status: 'Active' });
    setShowMsModal(false);
    await onRefresh();
    onToast(`Created milestone "${created.name}"`);
  };

  const handleCreateRegSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMilestone || !regForm.name.trim()) return;
    const created = await api.createRegressionSuite({
      projectId: project.id,
      milestoneId: activeMilestone.id,
      ...regForm,
    });
    setSelectedRegId(created.id);
    setRegForm({ name: '', description: '', environment: 'Staging' });
    setShowRegModal(false);
    await onRefresh();
    onToast(`Created regression suite "${created.name}"`);
  };

  const handleAddPickedCases = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegSuite || pickedCaseIds.size === 0) return;
    const res = await api.addCasesToRegression(activeRegSuite.id, Array.from(pickedCaseIds));
    setPickedCaseIds(new Set());
    setShowAddCasesModal(false);
    await onRefresh();
    onToast(`Added ${res.count} test case${res.count === 1 ? '' : 's'} to "${activeRegSuite.name}"`);
  };

  const quickExecute = async (item: RegressionItem, status: RecordedExecutionStatus) => {
    await api.executeRegressionItem(item.id, {
      status,
      executedBy: 'QA Engineer',
      notes: `Marked ${status} from regression runner`,
    });
    await onRefresh();
    onToast(`Recorded ${status} in execution history`);
  };

  const handleDetailedExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!executeTarget) return;
    await api.executeRegressionItem(executeTarget.item.id, execForm);
    setExecuteTarget(null);
    await onRefresh();
    onToast(`Recorded ${execForm.status} for ${executeTarget.tc.caseKey}`);
  };

  return (
    <div className="flex h-full min-h-0 gap-4">
      {/* Left: Milestones List */}
      <div className="w-72 shrink-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Milestones</span>
          </div>
          <button
            onClick={() => setShowMsModal(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Milestone
          </button>
        </div>

        <div className="p-2 space-y-1.5 overflow-y-auto flex-1">
          {milestones.map((ms) => {
            const isSelected = activeMilestone?.id === ms.id;
            const regCount = regressionSuites.filter((r) => r.milestoneId === ms.id).length;
            return (
              <div
                key={ms.id}
                onClick={() => {
                  setSelectedMilestoneId(ms.id);
                  setSelectedRegId(null);
                }}
                className={`cursor-pointer p-3 rounded-xl border transition-all ${
                  isSelected
                    ? 'bg-indigo-500/15 border-indigo-500/35 text-slate-100'
                    : 'bg-slate-950/30 border-slate-800/60 text-slate-300 hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm truncate">{ms.name}</span>
                  <MilestoneStatusBadge status={ms.status} />
                </div>
                <div className="flex items-center justify-between mt-2 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {ms.targetDate || 'No target date'}
                  </span>
                  <span>{regCount} reg suites</span>
                </div>
              </div>
            );
          })}

          {milestones.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500 px-4">
              No milestones yet. Create a milestone to organize regression suites.
            </div>
          )}
        </div>
      </div>

      {/* Right: Regression Suites inside Selected Milestone */}
      <div className="flex-1 min-w-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        {!activeMilestone ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Select or create a milestone to manage regression suites.
          </div>
        ) : (
          <>
            {/* Milestone Header + Regression Suite Tabs */}
            <div className="px-5 py-4 border-b border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-100">{activeMilestone.name}</h2>
                    <MilestoneStatusBadge status={activeMilestone.status} />
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{activeMilestone.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await api.deleteMilestone(activeMilestone.id);
                      setSelectedMilestoneId(null);
                      setSelectedRegId(null);
                      await onRefresh();
                      onToast(`Deleted milestone "${activeMilestone.name}"`);
                    }}
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                    title="Delete milestone"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setShowRegModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    New Regression Suite
                  </button>
                </div>
              </div>

              {/* Regression Suite Selector Pills */}
              <div className="flex items-center gap-2 mt-4 overflow-x-auto pb-1">
                {milestoneRegSuites.map((rs) => {
                  const isSel = activeRegSuite?.id === rs.id;
                  const count = regressionItems.filter((ri) => ri.regressionSuiteId === rs.id).length;
                  return (
                    <div
                      key={rs.id}
                      onClick={() => setSelectedRegId(rs.id)}
                      className={`group cursor-pointer shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        isSel
                          ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span>{rs.name}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.deleteRegressionSuite(rs.id);
                          if (selectedRegId === rs.id) setSelectedRegId(null);
                          await onRefresh();
                          onToast(`Deleted regression suite "${rs.name}"`);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-500 hover:text-rose-400 transition-opacity"
                        title="Delete regression suite"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                {milestoneRegSuites.length === 0 && (
                  <span className="text-xs text-slate-500">No regression suites in this milestone yet.</span>
                )}
              </div>
            </div>

            {/* Active Regression Suite Body */}
            {activeRegSuite && (
              <>
                <div className="px-5 py-3.5 border-b border-slate-800/70 bg-slate-950/40 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <Server className="w-3.5 h-3.5 text-indigo-400" />
                      {activeRegSuite.environment}
                    </span>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="text-emerald-400">{stats.Passed} Passed</span>
                      <span className="text-rose-400">{stats.Failed} Failed</span>
                      <span className="text-amber-400">{stats.Blocked} Blocked</span>
                      <span className="text-slate-400">{stats.Untested} Untested</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-32 h-2 rounded-full bg-slate-800 overflow-hidden flex">
                      {stats.total > 0 && (
                        <>
                          <div
                            className="bg-emerald-500 h-full"
                            style={{ width: `${(stats.Passed / stats.total) * 100}%` }}
                          />
                          <div
                            className="bg-rose-500 h-full"
                            style={{ width: `${(stats.Failed / stats.total) * 100}%` }}
                          />
                          <div
                            className="bg-amber-500 h-full"
                            style={{ width: `${(stats.Blocked / stats.total) * 100}%` }}
                          />
                        </>
                      )}
                    </div>
                    <span className="text-xs font-mono text-slate-300">{stats.passRate}%</span>

                    <button
                      onClick={() => {
                        setCiMatches([]);
                        setCiFormat('');
                        setCiError(null);
                        setShowCiModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600/20 text-sky-300 border border-sky-500/30 hover:bg-sky-600/30 text-xs font-semibold"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import CI Results
                    </button>

                    <button
                      onClick={() => {
                        setPickedCaseIds(new Set());
                        setShowAddCasesModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30 text-xs font-semibold"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      Add from Test Suites
                    </button>
                  </div>
                </div>

                {/* Regression Cases Table */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
                  {activeRegItems.map((item) => {
                    const tc = testCases.find((t) => t.id === item.testCaseId);
                    if (!tc) return null;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs font-semibold text-indigo-400 w-16 shrink-0">
                            {tc.caseKey}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-100 truncate">{tc.title}</div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <PriorityBadge priority={tc.priority} />
                              {item.lastExecutedAt && (
                                <span>
                                  Last run {new Date(item.lastExecutedAt).toLocaleDateString()} by {item.executedBy}
                                </span>
                              )}
                              {item.notes && <span className="text-slate-400 truncate max-w-xs">• {item.notes}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <ExecutionBadge status={item.status} />

                          <div className="flex items-center bg-slate-950/80 border border-slate-800 rounded-lg p-0.5">
                            <button
                              onClick={() => quickExecute(item, 'Passed')}
                              title="Mark Passed"
                              className="p-1.5 rounded-md text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/15"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => quickExecute(item, 'Failed')}
                              title="Mark Failed"
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/15"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => quickExecute(item, 'Blocked')}
                              title="Mark Blocked"
                              className="p-1.5 rounded-md text-slate-400 hover:text-amber-400 hover:bg-amber-500/15"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => quickExecute(item, 'Skipped')}
                              title="Mark Skipped"
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-700/50"
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            onClick={() => {
                              setExecuteTarget({ item, tc });
                              setStepResults({});
                              setExecForm({
                                status: item.status === 'Untested' ? 'Passed' : item.status,
                                executedBy: item.executedBy || 'QA Engineer',
                                notes: item.notes || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                          >
                            <Play className="w-3 h-3" />
                            Run
                          </button>

                          <button
                            onClick={async () => {
                              await api.removeRegressionItem(item.id);
                              await onRefresh();
                              onToast(`Removed ${tc.caseKey} from regression suite`);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Remove from regression suite"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {activeRegItems.length === 0 && (
                    <div className="py-16 text-center text-sm text-slate-500">
                      No test cases in this regression suite yet. Click{' '}
                      <span className="text-emerald-400 font-medium">Add from Test Suites</span> to populate it.
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Modal: Create Milestone */}
      <Modal open={showMsModal} onClose={() => setShowMsModal(false)} title="Create Milestone">
        <form onSubmit={handleCreateMilestone} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Milestone Name *</label>
            <input
              type="text"
              required
              value={msForm.name}
              onChange={(e) => setMsForm({ ...msForm, name: e.target.value })}
              placeholder="e.g., v2.6 Spring Release"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Target Date</label>
              <input
                type="date"
                value={msForm.targetDate}
                onChange={(e) => setMsForm({ ...msForm, targetDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
              <select
                value={msForm.status}
                onChange={(e) => setMsForm({ ...msForm, status: e.target.value as MilestoneStatus })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="Active">Active</option>
                <option value="Upcoming">Upcoming</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={3}
              value={msForm.description}
              onChange={(e) => setMsForm({ ...msForm, description: e.target.value })}
              placeholder="Release goals and scope..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMsModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create Milestone
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create Regression Suite */}
      <Modal
        open={showRegModal}
        onClose={() => setShowRegModal(false)}
        title="Create Regression Suite"
        subtitle={activeMilestone ? `Inside milestone: ${activeMilestone.name}` : undefined}
      >
        <form onSubmit={handleCreateRegSuite} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Regression Suite Name *</label>
            <input
              type="text"
              required
              value={regForm.name}
              onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
              placeholder="e.g., RC2 Smoke & Payment Sign-off"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Environment</label>
            <input
              type="text"
              value={regForm.environment}
              onChange={(e) => setRegForm({ ...regForm, environment: e.target.value })}
              placeholder="Staging / QA-EU / Production"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={2}
              value={regForm.description}
              onChange={(e) => setRegForm({ ...regForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRegModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create Regression Suite
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Test Cases from Test Case Suites */}
      <Modal
        open={showAddCasesModal}
        onClose={() => setShowAddCasesModal(false)}
        title="Add Test Cases to Regression Suite"
        subtitle={activeRegSuite ? `Target: ${activeRegSuite.name}` : undefined}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleAddPickedCases} className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <select
              value={pickerSuiteId}
              onChange={(e) => setPickerSuiteId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Test Case Suites ({testCases.length})</option>
              {suites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({testCases.filter((t) => t.suiteId === s.id).length})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const available = pickerCases
                  .filter((tc) => !existingCaseIdsInReg.has(tc.id))
                  .map((tc) => tc.id);
                setPickedCaseIds(new Set(available));
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
            >
              Select All Available
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
            {pickerCases.map((tc) => {
              const alreadyAdded = existingCaseIdsInReg.has(tc.id);
              const checked = pickedCaseIds.has(tc.id);
              return (
                <div
                  key={tc.id}
                  onClick={() => {
                    if (alreadyAdded) return;
                    const next = new Set(pickedCaseIds);
                    if (next.has(tc.id)) next.delete(tc.id);
                    else next.add(tc.id);
                    setPickedCaseIds(next);
                  }}
                  className={`flex items-center justify-between px-3.5 py-2.5 text-xs ${
                    alreadyAdded ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {alreadyAdded || checked ? (
                      <CheckSquare className="w-4 h-4 text-indigo-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <span className="font-mono text-indigo-400 shrink-0">{tc.caseKey}</span>
                    <span className="text-slate-200 truncate">{tc.title}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {alreadyAdded && <span className="text-[10px] text-slate-400">Already added</span>}
                    <PriorityBadge priority={tc.priority} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddCasesModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pickedCaseIds.size === 0}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              Add {pickedCaseIds.size} Test Case{pickedCaseIds.size === 1 ? '' : 's'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Interactive Step-by-Step Test Runner */}
      <Modal
        open={Boolean(executeTarget)}
        onClose={() => setExecuteTarget(null)}
        title={executeTarget ? `Run ${executeTarget.tc.caseKey}` : ''}
        subtitle={executeTarget?.tc.title}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleDetailedExecute} className="space-y-4">
          {executeTarget?.tc.preconditions && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
              <div className="font-semibold text-amber-300 mb-0.5">Preconditions</div>
              <div className="text-slate-300">{executeTarget.tc.preconditions}</div>
            </div>
          )}

          {executeTarget && executeTarget.tc.steps.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">
                Step-by-Step Verification ({executeTarget.tc.steps.length} steps)
              </div>
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {executeTarget.tc.steps.map((st, idx) => {
                  const res = stepResults[st.id];
                  return (
                    <div
                      key={st.id}
                      className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-slate-200 font-medium">
                          <span className="font-mono text-indigo-400 mr-1.5">{idx + 1}.</span>
                          {st.action}
                        </div>
                        {st.expected && (
                          <div className="text-[11px] text-emerald-400/90 pl-4">
                            Expected: {st.expected}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...stepResults, [st.id]: 'Passed' as const };
                            setStepResults(next);
                            const hasFail = Object.values(next).includes('Failed');
                            setExecForm((f) => ({ ...f, status: hasFail ? 'Failed' : 'Passed' }));
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium border ${
                            res === 'Passed'
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-emerald-400'
                          }`}
                        >
                          Pass
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...stepResults, [st.id]: 'Failed' as const };
                            setStepResults(next);
                            setExecForm((f) => ({ ...f, status: 'Failed' }));
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium border ${
                            res === 'Failed'
                              ? 'bg-rose-600 text-white border-rose-500'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-rose-400'
                          }`}
                        >
                          Fail
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Result</label>
              <select
                value={execForm.status}
                onChange={(e) => setExecForm({ ...execForm, status: e.target.value as RecordedExecutionStatus })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="Passed">Passed</option>
                <option value="Failed">Failed</option>
                <option value="Blocked">Blocked</option>
                <option value="Skipped">Skipped</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Executed By</label>
              <input
                type="text"
                value={execForm.executedBy}
                onChange={(e) => setExecForm({ ...execForm, executedBy: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Execution Notes / Defect Info</label>
            <textarea
              rows={3}
              value={execForm.notes}
              onChange={(e) => setExecForm({ ...execForm, notes: e.target.value })}
              placeholder="Actual result, environment details, or Jira defect ID..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExecuteTarget(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Save Result to History
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Import CI/CD Automated Results */}
      <Modal
        open={showCiModal}
        onClose={() => setShowCiModal(false)}
        title="Import CI/CD Automated Test Results"
        subtitle="Supports JUnit XML, TestNG XML (testng-results.xml), and Cucumber JSON reports."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Upload Report File (.xml / .json)
              </label>
              <input
                type="file"
                accept=".xml,.json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setCiError(null);
                  try {
                    const parsed = await parseCiReportFile(file);
                    setCiFormat(parsed.format);
                    const matched = parsed.results.map((r) => {
                      const normName = r.name.toLowerCase();
                      let matchedItem: RegressionItem | null = null;
                      let matchedTc: TestCase | null = null;
                      for (const ri of activeRegItems) {
                        const tc = testCases.find((t) => t.id === ri.testCaseId);
                        if (!tc) continue;
                        const keyHit = normName.includes(tc.caseKey.toLowerCase());
                        const titleNorm = tc.title.toLowerCase();
                        const titleHit =
                          titleNorm === normName ||
                          (titleNorm.length >= 6 && normName.includes(titleNorm)) ||
                          (normName.length >= 6 && titleNorm.includes(normName));
                        if (keyHit || titleHit) {
                          matchedItem = ri;
                          matchedTc = tc;
                          break;
                        }
                      }
                      return { parsed: r, item: matchedItem, tc: matchedTc };
                    });
                    setCiMatches(matched);
                  } catch (err) {
                    setCiMatches([]);
                    setCiError(err instanceof Error ? err.message : 'Failed to parse CI report.');
                  }
                }}
                className="w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-sky-600/20 file:text-sky-300 hover:file:bg-sky-600/30 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Executed By Label</label>
              <input
                type="text"
                value={ciExecutedBy}
                onChange={(e) => setCiExecutedBy(e.target.value)}
                placeholder="CI/CD Runner"
                className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {ciError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {ciError}
            </div>
          )}

          {ciMatches.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Detected <span className="text-sky-300 font-semibold">{ciFormat}</span> —{' '}
                  {ciMatches.filter((m) => m.item).length} matched / {ciMatches.length} total
                </span>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-slate-950/60">
                {ciMatches.map((m, idx) => (
                  <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-slate-200 truncate">{m.parsed.name}</div>
                      {m.tc ? (
                        <div className="text-[11px] text-emerald-400 font-mono truncate">
                          Matched: {m.tc.caseKey} — {m.tc.title}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          Unmatched (include TC-XXX key or matching title in test name)
                        </div>
                      )}
                    </div>
                    <ExecutionBadge status={m.parsed.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCiModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={ciImporting || ciMatches.filter((m) => m.item).length === 0}
              onClick={async () => {
                const matchedOnly = ciMatches.filter((m) => m.item);
                if (matchedOnly.length === 0) return;
                setCiImporting(true);
                try {
                  for (const m of matchedOnly) {
                    await api.executeRegressionItem(m.item!.id, {
                      status: m.parsed.status,
                      executedBy: ciExecutedBy.trim() || 'CI/CD Runner',
                      notes: m.parsed.notes ? `[${ciFormat}] ${m.parsed.notes}` : `Imported from ${ciFormat}`,
                      durationSec: m.parsed.durationSec,
                    });
                  }
                  setShowCiModal(false);
                  await onRefresh();
                  onToast(`Imported ${matchedOnly.length} CI result${matchedOnly.length === 1 ? '' : 's'} into regression suite`);
                } finally {
                  setCiImporting(false);
                }
              }}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              {ciImporting
                ? 'Applying Results...'
                : `Apply ${ciMatches.filter((m) => m.item).length} Matched Results`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
