import React, { useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Trash2,
  Plus,
  History,
  ArrowRightLeft,
  Link2,
  Save,
  CheckCircle2,
  FileText,
  ListChecks,
  Copy,
  ClipboardPaste,
  Search,
  CopyPlus,
  Flag,
} from 'lucide-react';
import type {
  ExecutionHistory,
  Priority,
  Project,
  TestCase,
  TestCaseStatus,
  TestCaseType,
  TestStep,
  TestSuite,
} from '../types';
import { ExecutionBadge, PriorityBadge } from './Badges';
import { Modal } from './Modal';
import { api } from '../api';

interface Props {
  mode: 'create' | 'view' | 'edit';
  project: Project;
  suites: TestSuite[];
  allTestCases: TestCase[];
  testCase: TestCase | null;
  defaultSuiteId: string;
  history: ExecutionHistory[];
  onBack: () => void;
  onModeChange: (mode: 'view' | 'edit') => void;
  onSaved: (savedCase: TestCase, isNew: boolean) => Promise<void>;
  onRequestDelete: (tc: TestCase) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function TestCasePage({
  mode,
  project,
  suites,
  allTestCases,
  testCase,
  defaultSuiteId,
  history,
  onBack,
  onModeChange,
  onSaved,
  onRequestDelete,
  onRefresh,
  onToast,
}: Props) {
  const isEditing = mode === 'create' || mode === 'edit';

  const [form, setForm] = useState<{
    suiteId: string;
    title: string;
    description: string;
    preconditions: string;
    priority: Priority;
    type: TestCaseType;
    status: TestCaseStatus;
    tags: string;
    jiraStoryKey: string;
    needsExtension: boolean;
    reviewComment: string;
    testFormat: 'steps' | 'gherkin';
    gherkin: string;
    steps: TestStep[];
  }>(() => ({
    suiteId: testCase?.suiteId || defaultSuiteId || suites[0]?.id || '',
    title: testCase?.title || '',
    description: testCase?.description || '',
    preconditions: testCase?.preconditions || '',
    priority: testCase?.priority || 'Medium',
    type: testCase?.type || 'Functional',
    status: testCase?.status || 'Ready',
    tags: testCase?.tags.join(', ') || '',
    jiraStoryKey: testCase?.jiraStoryKey || '',
    needsExtension: Boolean(testCase?.needsExtension),
    reviewComment: testCase?.reviewComment || '',
    testFormat: testCase?.testFormat || 'steps',
    gherkin: testCase?.gherkin || '',
    steps:
      testCase && testCase.steps.length > 0
        ? testCase.steps
        : [{ id: `st-${Date.now()}`, action: '', expected: '' }],
  }));

  const [saving, setSaving] = useState(false);
  const [showCopyStepsModal, setShowCopyStepsModal] = useState(false);
  const [copySearch, setCopySearch] = useState('');
  const [copyMode, setCopyMode] = useState<'append' | 'replace'>('replace');

  const [copiedClipboardCount, setCopiedClipboardCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('testcraft_copied_steps');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  });

  const applyCopiedSteps = (sourceSteps: TestStep[], mergeMode: 'append' | 'replace', sourceLabel: string) => {
    const cloned = sourceSteps.map((s, idx) => ({
      id: `st-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      action: s.action,
      expected: s.expected,
    }));
    if (cloned.length === 0) return;

    setForm((prev) => {
      const hasOnlyBlankRow =
        prev.steps.length === 1 && !prev.steps[0].action.trim() && !prev.steps[0].expected.trim();
      const nextSteps =
        mergeMode === 'replace' || hasOnlyBlankRow ? cloned : [...prev.steps, ...cloned];
      return { ...prev, steps: nextSteps };
    });
    onToast(`Copied ${cloned.length} step${cloned.length === 1 ? '' : 's'} from ${sourceLabel}`);
  };

  const startEdit = () => {
    if (!testCase) return;
    setForm({
      suiteId: testCase.suiteId,
      title: testCase.title,
      description: testCase.description,
      preconditions: testCase.preconditions,
      priority: testCase.priority,
      type: testCase.type,
      status: testCase.status,
      tags: testCase.tags.join(', '),
      jiraStoryKey: testCase.jiraStoryKey || '',
      needsExtension: Boolean(testCase.needsExtension),
      reviewComment: testCase.reviewComment || '',
      testFormat: testCase.testFormat || 'steps',
      gherkin: testCase.gherkin || '',
      steps:
        testCase.steps.length > 0
          ? testCase.steps
          : [{ id: `st-${Date.now()}`, action: '', expected: '' }],
    });
    onModeChange('edit');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.suiteId) return;
    setSaving(true);
    try {
      const payload = {
        projectId: project.id,
        suiteId: form.suiteId,
        title: form.title.trim(),
        description: form.description.trim(),
        preconditions: form.preconditions.trim(),
        priority: form.priority,
        type: form.type,
        status: form.status,
        jiraStoryKey: form.jiraStoryKey.trim() || undefined,
        needsExtension: form.needsExtension,
        reviewComment: form.reviewComment.trim(),
        testFormat: form.testFormat,
        gherkin: form.gherkin.trim(),
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        steps: form.steps.filter((s) => s.action.trim() || s.expected.trim()),
      };

      if (mode === 'edit' && testCase) {
        const updated = await api.updateTestCase(testCase.id, payload);
        await onSaved(updated, false);
      } else {
        const created = await api.createTestCase(payload);
        await onSaved(created, true);
      }
    } finally {
      setSaving(false);
    }
  };

  const currentSuite = suites.find((s) => s.id === (testCase?.suiteId || form.suiteId));

  return (
    <div className="h-full flex flex-col bg-slate-900/70 border border-slate-800/80 rounded-2xl overflow-hidden">
      {/* Top Navigation Bar */}
      <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-slate-900/90">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Suites
          </button>
          <div className="text-xs text-slate-400 truncate">
            <span className="text-slate-500">{project.name}</span>
            <span className="mx-1.5 text-slate-600">/</span>
            <span className="text-slate-300">{currentSuite?.name || 'Test Case'}</span>
            {testCase && (
              <>
                <span className="mx-1.5 text-slate-600">/</span>
                <span className="font-mono font-semibold text-indigo-400">{testCase.caseKey}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'view' && testCase && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const cloned = await api.createTestCase({
                    projectId: project.id,
                    suiteId: testCase.suiteId,
                    title: `${testCase.title} (Copy)`,
                    description: testCase.description,
                    preconditions: testCase.preconditions,
                    priority: testCase.priority,
                    type: testCase.type,
                    status: testCase.status,
                    tags: testCase.tags,
                    jiraStoryKey: testCase.jiraStoryKey,
                    steps: testCase.steps.map((st, idx) => ({
                      id: `st-${Date.now()}-${idx}`,
                      action: st.action,
                      expected: st.expected,
                    })),
                  });
                  await onSaved(cloned, true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                title="Duplicate test case"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit Test Case
              </button>
              <button
                type="button"
                onClick={() => onRequestDelete(testCase)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
        </div>
      </div>

      {/* Body */}
      {isEditing ? (
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Title, Description, Preconditions, Steps */}
            <div className="lg:col-span-2 space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-100">
                  {mode === 'create' ? 'Create New Test Case' : `Edit ${testCase?.caseKey}`}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Define test case details, preconditions, and step-by-step expected outcomes.
                </p>
              </div>

              <div className="space-y-4 p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Test Case Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g., Verify user can reset password via email verification link"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Description</label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Objective and scope of this test case..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Preconditions Box directly above Steps */}
              <div className="p-5 rounded-2xl bg-slate-950/50 border border-amber-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    Preconditions
                  </label>
                  <span className="text-[11px] text-slate-500">Setup required before executing steps</span>
                </div>
                <textarea
                  rows={3}
                  value={form.preconditions}
                  onChange={(e) => setForm({ ...form, preconditions: e.target.value })}
                  placeholder="Enter any required user state, test data, environment setup, or feature flags before Step 1..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Steps / Gherkin Format Selector */}
              <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Test Format
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, testFormat: 'steps' })}
                      className={`px-3 py-1 rounded-lg font-medium ${
                        form.testFormat === 'steps' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Step-by-Step
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, testFormat: 'gherkin' })}
                      className={`px-3 py-1 rounded-lg font-medium ${
                        form.testFormat === 'gherkin' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Cucumber / Gherkin (BDD)
                    </button>
                  </div>
                </div>

                {form.testFormat === 'gherkin' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-emerald-300">
                      Gherkin Feature / Scenario (Given / When / Then)
                    </label>
                    <textarea
                      rows={8}
                      value={form.gherkin}
                      onChange={(e) => setForm({ ...form, gherkin: e.target.value })}
                      placeholder={"Feature: User Checkout\n\n  Scenario: Complete checkout with valid Visa card\n    Given the user has an item in the cart\n    When the user pays with a valid Visa card\n    Then the order confirmation page is displayed"}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 font-mono text-xs text-emerald-200 leading-relaxed focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>

              {/* Steps Builder */}
              <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-indigo-400" />
                    <h3 className="text-sm font-semibold text-slate-100">Test Steps ({form.steps.length})</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {copiedClipboardCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const raw = localStorage.getItem('testcraft_copied_steps');
                            const parsed: TestStep[] = raw ? JSON.parse(raw) : [];
                            applyCopiedSteps(parsed, 'append', 'clipboard');
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 text-xs font-medium"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        Paste ({copiedClipboardCount})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCopySearch('');
                        setShowCopyStepsModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Steps From...
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          steps: [...form.steps, { id: `st-${Date.now()}`, action: '', expected: '' }],
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-xs font-medium"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Step
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {form.steps.map((st, idx) => (
                    <div
                      key={st.id}
                      className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-900/90 border border-slate-800"
                    >
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Step {idx + 1} — Action
                        </label>
                        <textarea
                          rows={2}
                          placeholder="What the tester does..."
                          value={st.action}
                          onChange={(e) => {
                            const next = [...form.steps];
                            next[idx] = { ...next[idx], action: e.target.value };
                            setForm({ ...form, steps: next });
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Expected Result
                          </label>
                          {form.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm({
                                  ...form,
                                  steps: form.steps.filter((_, i) => i !== idx),
                                })
                              }
                              className="text-slate-500 hover:text-rose-400 text-[11px] flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Expected system behavior..."
                          value={st.expected}
                          onChange={(e) => {
                            const next = [...form.steps];
                            next[idx] = { ...next[idx], expected: e.target.value };
                            setForm({ ...form, steps: next });
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Metadata & Save */}
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Properties</h3>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Test Case Suite *</label>
                  <select
                    value={form.suiteId}
                    onChange={(e) => setForm({ ...form, suiteId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {suites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Priority</label>
                    <select
                      value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Type</label>
                    <select
                      value={form.type}
                      onChange={(e) => setForm({ ...form, type: e.target.value as TestCaseType })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Functional">Functional</option>
                      <option value="Smoke">Smoke</option>
                      <option value="Regression">Regression</option>
                      <option value="Integration">Integration</option>
                      <option value="Security">Security</option>
                      <option value="UI/UX">UI/UX</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as TestCaseStatus })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Ready">Ready</option>
                    <option value="Draft">Draft</option>
                    <option value="Deprecated">Deprecated</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Jira Story Key (optional)</label>
                  <input
                    type="text"
                    value={form.jiraStoryKey}
                    onChange={(e) => setForm({ ...form, jiraStoryKey: e.target.value.toUpperCase() })}
                    placeholder="e.g., ECOM-204"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                    placeholder="smoke, payments, p0"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.needsExtension}
                      onChange={(e) => setForm({ ...form, needsExtension: e.target.checked })}
                      className="accent-amber-500"
                    />
                    <Flag className="w-3.5 h-3.5" />
                    Flag to extend manually later
                  </label>
                  <textarea
                    rows={2}
                    value={form.reviewComment}
                    onChange={(e) => setForm({ ...form, reviewComment: e.target.value })}
                    placeholder="Marker / comment for manual extension..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20"
                >
                  <Save className="w-4 h-4" />
                  {mode === 'create' ? 'Create Test Case' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => (mode === 'edit' && testCase ? onModeChange('view') : onBack())}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : testCase ? (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Details & Steps */}
            <div className="lg:col-span-2 space-y-5">
              {(testCase.needsExtension || testCase.reviewComment) && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Flag className="w-3.5 h-3.5" />
                      Flagged for Manual Extension
                    </div>
                    {testCase.reviewComment && (
                      <div className="text-xs text-slate-200">{testCase.reviewComment}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateTestCase(testCase.id, { needsExtension: false, reviewComment: '' });
                      await onRefresh();
                      onToast(`Cleared extension flag on ${testCase.caseKey}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium"
                  >
                    Mark Resolved
                  </button>
                </div>
              )}

              <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {testCase.caseKey}
                  </span>
                  <PriorityBadge priority={testCase.priority} />
                  <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-slate-300">{testCase.type}</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-slate-300">{testCase.status}</span>
                  {testCase.testFormat === 'gherkin' && (
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Gherkin BDD
                    </span>
                  )}
                  {testCase.jiraStoryKey && (
                    <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30">
                      <Link2 className="w-3 h-3" />
                      {testCase.jiraStoryKey}
                    </span>
                  )}
                </div>

                <h1 className="text-xl font-bold text-slate-100">{testCase.title}</h1>

                {testCase.description && (
                  <p className="text-sm text-slate-300 leading-relaxed">{testCase.description}</p>
                )}

                {testCase.preconditions && (
                  <div className="pt-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      Preconditions
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
                      {testCase.preconditions}
                    </div>
                  </div>
                )}
              </div>

              {/* Gherkin Block (when BDD) */}
              {testCase.testFormat === 'gherkin' && testCase.gherkin && (
                <div className="p-5 rounded-2xl bg-slate-950/50 border border-emerald-500/25 space-y-2.5">
                  <h3 className="text-sm font-semibold text-emerald-300">Cucumber / Gherkin Scenario</h3>
                  <pre className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 font-mono text-xs text-emerald-200 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {testCase.gherkin}
                  </pre>
                </div>
              )}

              {/* Steps Table */}
              <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Test Steps ({testCase.steps.length})
                  </h3>
                  {testCase.steps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('testcraft_copied_steps', JSON.stringify(testCase.steps));
                        setCopiedClipboardCount(testCase.steps.length);
                        onToast(`Copied ${testCase.steps.length} step${testCase.steps.length === 1 ? '' : 's'} from ${testCase.caseKey}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Steps
                    </button>
                  )}
                </div>
                {testCase.steps.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4">No steps defined yet. Click Edit Test Case to add steps.</div>
                ) : (
                  <div className="space-y-2.5">
                    {testCase.steps.map((st, idx) => (
                      <div
                        key={st.id}
                        className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">Action</div>
                            <div className="text-xs text-slate-200 leading-relaxed">{st.action}</div>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">
                            Expected Result
                          </div>
                          <div className="text-xs text-emerald-300/90 leading-relaxed">{st.expected}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Suite Move + Execution History */}
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-400" />
                  Suite Location (Quick Move)
                </label>
                <select
                  value={testCase.suiteId}
                  onChange={async (e) => {
                    const targetId = e.target.value;
                    await api.moveTestCases([testCase.id], targetId);
                    await onRefresh();
                    const targetName = suites.find((s) => s.id === targetId)?.name;
                    onToast(`Moved ${testCase.caseKey} to "${targetName}"`);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  {suites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                {testCase.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {testCase.tags.map((t) => (
                      <span key={t} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-indigo-400" />
                  Execution History ({history.length})
                </h4>
                {history.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3 text-center">No regression runs recorded yet.</div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {history.map((h) => (
                      <div key={h.id} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-1">
                        <div className="flex items-center justify-between">
                          <ExecutionBadge status={h.status} />
                          <span className="text-[10px] text-slate-500">
                            {new Date(h.executedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 font-medium">
                          {h.milestoneName} → {h.regressionSuiteName}
                        </div>
                        {h.notes && <div className="text-[11px] text-slate-400 italic">"{h.notes}"</div>}
                        <div className="text-[10px] text-slate-500">By {h.executedBy}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Copy Steps From Another Test Case */}
      <Modal
        open={showCopyStepsModal}
        onClose={() => setShowCopyStepsModal(false)}
        title="Copy Steps from Another Test Case"
        subtitle="Select a test case to copy its steps into this test case"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={copySearch}
                onChange={(e) => setCopySearch(e.target.value)}
                placeholder="Search by key (TC-101) or title..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setCopyMode('replace')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  copyMode === 'replace' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                }`}
              >
                Replace Steps
              </button>
              <button
                type="button"
                onClick={() => setCopyMode('append')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  copyMode === 'append' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                }`}
              >
                Append Steps
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
            {allTestCases
              .filter((tc) => {
                if (testCase && tc.id === testCase.id) return false;
                if (tc.steps.length === 0) return false;
                if (!copySearch.trim()) return true;
                const q = copySearch.toLowerCase();
                return tc.caseKey.toLowerCase().includes(q) || tc.title.toLowerCase().includes(q);
              })
              .map((tc) => (
                <div
                  key={tc.id}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-800/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-400">{tc.caseKey}</span>
                      <span className="text-xs font-medium text-slate-100 truncate">{tc.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {tc.steps.length} step{tc.steps.length === 1 ? '' : 's'} — e.g. "{tc.steps[0]?.action}"
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      applyCopiedSteps(tc.steps, copyMode, tc.caseKey);
                      setShowCopyStepsModal(false);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    Copy {tc.steps.length} Steps
                  </button>
                </div>
              ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
