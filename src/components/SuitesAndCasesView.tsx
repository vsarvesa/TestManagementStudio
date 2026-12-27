import React, { useEffect, useMemo, useState } from 'react';
import {
  FolderKanban,
  Plus,
  Search,
  GripVertical,
  ArrowRightLeft,
  Trash2,
  Edit3,
  CheckSquare,
  Square,
  History,
  Link2,
  Layers,
  Tag,
  PlayCircle,
  ChevronRight,
  ChevronDown,
  FileSpreadsheet,
  Download,
  Upload,
  FileText,
  Flag,
  Sparkles,
} from 'lucide-react';
import type {
  AiIntegrationsConfig,
  ExecutionHistory,
  JiraStory,
  KnowledgeDoc,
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
import { TestCasePage } from './TestCasePage';
import { AiGenerateCasesPage } from './AiGenerateCasesPage';
import { api } from '../api';
import {
  downloadExcelTemplate,
  exportTestCasesToExcel,
  exportTestCasesToPdf,
  parseExcelTestCases,
  type ParsedExcelTestCase,
} from '../utils/excelTestCases';

interface Props {
  project: Project;
  suites: TestSuite[];
  testCases: TestCase[];
  executionHistory: ExecutionHistory[];
  jiraStories: JiraStory[];
  knowledgeDocs?: KnowledgeDoc[];
  aiConfig?: AiIntegrationsConfig;
  selectedSuiteId: string | null;
  onSelectSuite: (id: string | null) => void;
  onOpenAiSettings?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SuitesAndCasesView({
  project,
  suites,
  testCases,
  executionHistory,
  jiraStories,
  knowledgeDocs = [],
  aiConfig,
  selectedSuiteId,
  onSelectSuite,
  onOpenAiSettings,
  onRefresh,
  onToast,
}: Props) {
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dragOverSuiteId, setDragOverSuiteId] = useState<string | null>(null);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [pageMode, setPageMode] = useState<'list' | 'create' | 'view' | 'edit' | 'ai'>('list');

  // Modals
  const [showSuiteModal, setShowSuiteModal] = useState(false);
  const [suiteParentId, setSuiteParentId] = useState('');
  const [suiteName, setSuiteName] = useState('');
  const [suiteDesc, setSuiteDesc] = useState('');
  const [collapsedSuites, setCollapsedSuites] = useState<Set<string>>(new Set());

  const [showCaseModal, setShowCaseModal] = useState(false);
  const [editingCase, setEditingCase] = useState<TestCase | null>(null);
  const [caseForm, setCaseForm] = useState<{
    suiteId: string;
    title: string;
    description: string;
    preconditions: string;
    priority: Priority;
    type: TestCaseType;
    status: TestCaseStatus;
    tags: string;
    steps: TestStep[];
  }>({
    suiteId: '',
    title: '',
    description: '',
    preconditions: '',
    priority: 'Medium',
    type: 'Functional',
    status: 'Ready',
    tags: '',
    steps: [{ id: 'st-1', action: '', expected: '' }],
  });

  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveTargetSuiteId, setMoveTargetSuiteId] = useState('');

  const [confirmDeleteSuite, setConfirmDeleteSuite] = useState<TestSuite | null>(null);
  const [confirmDeleteCase, setConfirmDeleteCase] = useState<TestCase | null>(null);

  // Excel Import
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSuiteId, setImportSuiteId] = useState('');
  const [importRows, setImportRows] = useState<ParsedExcelTestCase[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Push to Jira Excel Attachment
  const [showPushJiraModal, setShowPushJiraModal] = useState(false);
  const [pushJiraKey, setPushJiraKey] = useState('');
  const [pushJiraAddComment, setPushJiraAddComment] = useState(true);
  const [pushingJira, setPushingJira] = useState(false);
  const [pushJiraError, setPushJiraError] = useState<string | null>(null);

  // Reset local selection/page when switching projects
  useEffect(() => {
    setActiveCaseId(null);
    setPageMode('list');
    setSelectedIds(new Set());
  }, [project.id]);

  // If selectedSuiteId no longer exists in current project's suites, fall back to All Test Cases
  useEffect(() => {
    if (selectedSuiteId && !suites.some((s) => s.id === selectedSuiteId)) {
      onSelectSuite(null);
    }
  }, [selectedSuiteId, suites, onSelectSuite]);

  const activeSuite = suites.find((s) => s.id === selectedSuiteId) || null;

  const suiteTree = useMemo(() => {
    const byParent = new Map<string, TestSuite[]>();
    const suiteIds = new Set(suites.map((s) => s.id));
    for (const s of suites) {
      const pid = s.parentSuiteId && suiteIds.has(s.parentSuiteId) && s.parentSuiteId !== s.id ? s.parentSuiteId : '';
      const arr = byParent.get(pid) || [];
      arr.push(s);
      byParent.set(pid, arr);
    }
    const ordered: Array<{ suite: TestSuite; depth: number; hasChildren: boolean }> = [];
    const visited = new Set<string>();
    const walk = (parentId: string, depth: number) => {
      const children = byParent.get(parentId) || [];
      for (const s of children) {
        if (visited.has(s.id)) continue;
        visited.add(s.id);
        const subChildren = byParent.get(s.id) || [];
        ordered.push({ suite: s, depth, hasChildren: subChildren.length > 0 });
        if (!collapsedSuites.has(s.id)) {
          walk(s.id, depth + 1);
        }
      }
    };
    walk('', 0);
    return { ordered, byParent };
  }, [suites, collapsedSuites]);

  const selectedSuiteAndDescendants = useMemo(() => {
    if (!selectedSuiteId) return null;
    const result = new Set<string>([selectedSuiteId]);
    const queue = [selectedSuiteId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const children = suiteTree.byParent.get(curr) || [];
      for (const ch of children) {
        if (!result.has(ch.id)) {
          result.add(ch.id);
          queue.push(ch.id);
        }
      }
    }
    return result;
  }, [selectedSuiteId, suiteTree]);

  const filteredCases = useMemo(() => {
    return testCases.filter((tc) => {
      if (selectedSuiteAndDescendants && !selectedSuiteAndDescendants.has(tc.suiteId)) return false;
      if (priorityFilter !== 'ALL' && tc.priority !== priorityFilter) return false;
      if (flaggedOnly && !tc.needsExtension && !tc.reviewComment) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          tc.title.toLowerCase().includes(q) ||
          tc.caseKey.toLowerCase().includes(q) ||
          tc.tags.some((t) => t.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [testCases, selectedSuiteId, priorityFilter, search]);

  const activeCase = testCases.find((tc) => tc.id === activeCaseId) || null;
  const activeCaseHistory = useMemo(() => {
    if (!activeCase) return [];
    return executionHistory.filter((h) => h.testCaseId === activeCase.id);
  }, [activeCase, executionHistory]);

  const getLatestStatus = (testCaseId: string) => {
    const entry = executionHistory.find((h) => h.testCaseId === testCaseId);
    return entry?.status;
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredCases.length && filteredCases.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCases.map((c) => c.id)));
    }
  };

  const handleCreateSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suiteName.trim()) return;
    const created = await api.createSuite({
      projectId: project.id,
      ...(suiteParentId ? { parentSuiteId: suiteParentId } : {}),
      name: suiteName,
      description: suiteDesc,
    });
    setSuiteName('');
    setSuiteDesc('');
    setSuiteParentId('');
    setShowSuiteModal(false);
    onSelectSuite(created.id);
    await onRefresh();
    onToast(`Created ${suiteParentId ? 'sub-suite' : 'suite'} "${created.name}"`);
  };

  const openNewCasePage = () => {
    setActiveCaseId(null);
    setPageMode('create');
  };

  const openEditCaseModal = (tc: TestCase) => {
    setEditingCase(tc);
    setCaseForm({
      suiteId: tc.suiteId,
      title: tc.title,
      description: tc.description,
      preconditions: tc.preconditions,
      priority: tc.priority,
      type: tc.type,
      status: tc.status,
      tags: tc.tags.join(', '),
      steps: tc.steps.length > 0 ? tc.steps : [{ id: `st-${Date.now()}`, action: '', expected: '' }],
    });
    setShowCaseModal(true);
  };

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseForm.title.trim() || !caseForm.suiteId) return;
    const payload = {
      projectId: project.id,
      suiteId: caseForm.suiteId,
      title: caseForm.title,
      description: caseForm.description,
      preconditions: caseForm.preconditions,
      priority: caseForm.priority,
      type: caseForm.type,
      status: caseForm.status,
      tags: caseForm.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      steps: caseForm.steps.filter((s) => s.action.trim() || s.expected.trim()),
    };

    if (editingCase) {
      await api.updateTestCase(editingCase.id, payload);
      onToast(`Updated ${editingCase.caseKey}`);
    } else {
      const created = await api.createTestCase(payload);
      onToast(`Created ${created.caseKey}`);
      setActiveCaseId(created.id);
    }
    setShowCaseModal(false);
    await onRefresh();
  };

  const handleDeleteCase = async (tc: TestCase) => {
    await api.deleteTestCase(tc.id);
    if (activeCaseId === tc.id) {
      setActiveCaseId(null);
      setPageMode('list');
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(tc.id);
      return next;
    });
    setConfirmDeleteCase(null);
    await onRefresh();
    onToast(`Deleted ${tc.caseKey}`);
  };

  const handleDeleteSuite = async (suite: TestSuite) => {
    const suiteCaseIds = new Set(testCases.filter((tc) => tc.suiteId === suite.id).map((tc) => tc.id));
    await api.deleteSuite(suite.id);
    if (selectedSuiteId === suite.id) {
      onSelectSuite(null);
    }
    if (activeCaseId && suiteCaseIds.has(activeCaseId)) {
      setActiveCaseId(null);
      setPageMode('list');
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      suiteCaseIds.forEach((id) => next.delete(id));
      return next;
    });
    setConfirmDeleteSuite(null);
    await onRefresh();
    onToast(`Deleted suite "${suite.name}"`);
  };

  // Drag & Drop handlers for effortless moving
  const handleDragStart = (e: React.DragEvent, tcId: string) => {
    const idsToMove = selectedIds.has(tcId) ? Array.from(selectedIds) : [tcId];
    e.dataTransfer.setData('application/json', JSON.stringify(idsToMove));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnSuite = async (e: React.DragEvent, targetSuiteId: string) => {
    e.preventDefault();
    setDragOverSuiteId(null);
    try {
      const raw = e.dataTransfer.getData('application/json');
      const ids: string[] = JSON.parse(raw);
      if (!Array.isArray(ids) || ids.length === 0) return;
      const targetSuite = suites.find((s) => s.id === targetSuiteId);
      await api.moveTestCases(ids, targetSuiteId);
      setSelectedIds(new Set());
      await onRefresh();
      onToast(`Moved ${ids.length} test case${ids.length > 1 ? 's' : ''} to "${targetSuite?.name}"`);
    } catch {
      // ignore invalid drop
    }
  };

  const handleBulkMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargetSuiteId || selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const targetSuite = suites.find((s) => s.id === moveTargetSuiteId);
    await api.moveTestCases(ids, moveTargetSuiteId);
    setSelectedIds(new Set());
    setShowMoveModal(false);
    await onRefresh();
    onToast(`Moved ${ids.length} test case${ids.length > 1 ? 's' : ''} to "${targetSuite?.name}"`);
  };

  if (pageMode === 'ai') {
    return (
      <AiGenerateCasesPage
        project={project}
        initialRequirement={{
          title: activeSuite?.name || '',
          description: activeSuite?.description || '',
          defaultSuiteId: activeSuite?.id || suites[0]?.id,
        }}
        aiConfig={aiConfig}
        suites={suites}
        testCases={testCases}
        knowledgeDocs={knowledgeDocs}
        onBack={() => setPageMode('list')}
        onOpenAiSettings={() => onOpenAiSettings?.()}
        onRefresh={onRefresh}
        onToast={onToast}
      />
    );
  }

  if (pageMode !== 'list') {
    return (
      <>
        <TestCasePage
          key={pageMode === 'create' ? 'create' : activeCase?.id || 'view'}
          mode={pageMode}
          project={project}
          suites={suites}
          allTestCases={testCases}
          testCase={activeCase}
          defaultSuiteId={selectedSuiteId || suites[0]?.id || ''}
          history={activeCaseHistory}
          onBack={() => {
            setPageMode('list');
            setActiveCaseId(null);
          }}
          onModeChange={(nextMode) => setPageMode(nextMode)}
          onSaved={async (saved, isNew) => {
            await onRefresh();
            setActiveCaseId(saved.id);
            setPageMode('view');
            onToast(isNew ? `Created ${saved.caseKey}` : `Updated ${saved.caseKey}`);
          }}
          onRequestDelete={(tc) => setConfirmDeleteCase(tc)}
          onRefresh={onRefresh}
          onToast={onToast}
        />

        {/* Modal: Import Test Cases from Excel */}
      <Modal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Import Test Cases from Excel"
        subtitle="Upload an .xlsx, .xls, or .csv file matching the TestCraft Excel template"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              <div className="font-semibold text-indigo-200">Need the exact Excel format?</div>
              <div className="text-slate-400 mt-0.5">
                Includes <span className="font-mono text-slate-200">Title, Description, Preconditions, Priority, Type, Status, Tags, JiraStoryKey, Steps</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => downloadExcelTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Template (.xlsx)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Target Test Suite *</label>
              <select
                value={importSuiteId}
                onChange={(e) => setImportSuiteId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {suites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Select Excel File (.xlsx / .xls / .csv)</label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-emerald-400 text-xs text-slate-300 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Choose Excel file...</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setImportError(null);
                    try {
                      const rows = await parseExcelTestCases(file);
                      if (rows.length === 0) {
                        setImportError('No valid test cases found. Ensure the "Title" column is populated.');
                      }
                      setImportRows(rows);
                    } catch (err) {
                      setImportError(err instanceof Error ? err.message : 'Failed to parse Excel file.');
                      setImportRows([]);
                    }
                  }}
                />
              </label>
            </div>
          </div>

          {importError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {importError}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-emerald-300">
                Ready to import {importRows.length} test case{importRows.length === 1 ? '' : 's'}:
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
                {importRows.map((row, i) => (
                  <div key={i} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{row.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.steps.length} step{row.steps.length === 1 ? '' : 's'}
                        {row.preconditions ? ' • Has preconditions' : ''}
                        {row.jiraStoryKey ? ` • ${row.jiraStoryKey}` : ''}
                      </div>
                    </div>
                    <PriorityBadge priority={row.priority} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || !importSuiteId || importing}
              onClick={async () => {
                setImporting(true);
                try {
                  const res = await api.bulkCreateTestCases({
                    projectId: project.id,
                    suiteId: importSuiteId,
                    items: importRows,
                  });
                  setShowImportModal(false);
                  onSelectSuite(importSuiteId);
                  await onRefresh();
                  onToast(`Imported ${res.count} test case${res.count === 1 ? '' : 's'} from Excel`);
                } finally {
                  setImporting(false);
                }
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              {importing ? 'Importing...' : `Import ${importRows.length} Test Cases`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Push Selected Test Cases to Jira as Excel (.xlsx) */}
      <Modal
        open={showPushJiraModal}
        onClose={() => setShowPushJiraModal(false)}
        title="Push Test Cases to Jira (.xlsx)"
        subtitle={`Attach ${selectedIds.size} selected test case${selectedIds.size === 1 ? '' : 's'} as an Excel workbook directly on a Jira issue.`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pushJiraKey.trim()) return;
            setPushingJira(true);
            setPushJiraError(null);
            try {
              const res = await api.pushTestCasesToJiraExcel({
                projectId: project.id,
                issueKey: pushJiraKey.trim().toUpperCase(),
                testCaseIds: Array.from(selectedIds),
                addComment: pushJiraAddComment,
              });
              setShowPushJiraModal(false);
              onToast(`Attached ${res.fileName} (${res.count} cases) to ${res.issueKey}`);
            } catch (err) {
              setPushJiraError(err instanceof Error ? err.message : 'Failed to attach Excel to Jira');
            } finally {
              setPushingJira(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Target Jira Issue Key *</label>
            <input
              type="text"
              required
              list="jira-issue-keys-list"
              value={pushJiraKey}
              onChange={(e) => setPushJiraKey(e.target.value.toUpperCase())}
              placeholder={`e.g., ${project.key}-204`}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <datalist id="jira-issue-keys-list">
              {jiraStories.map((s) => (
                <option key={s.id} value={s.storyKey}>
                  {s.title}
                </option>
              ))}
            </datalist>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={pushJiraAddComment}
              onChange={(e) => setPushJiraAddComment(e.target.checked)}
              className="accent-blue-500"
            />
            Also post a summary comment on the Jira issue
          </label>

          {pushJiraError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {pushJiraError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowPushJiraModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pushingJira || !pushJiraKey.trim()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              {pushingJira ? 'Attaching...' : 'Attach Excel to Jira'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Delete Test Case */}
        <Modal
          open={Boolean(confirmDeleteCase)}
          onClose={() => setConfirmDeleteCase(null)}
          title={`Delete ${confirmDeleteCase?.caseKey}`}
          subtitle={confirmDeleteCase?.title}
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to delete{' '}
              <span className="font-mono font-semibold text-indigo-300">{confirmDeleteCase?.caseKey}</span>? It will also
              be removed from any regression suites.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCase(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => confirmDeleteCase && handleDeleteCase(confirmDeleteCase)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                Delete Test Case
              </button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <div className="flex h-full min-h-0 gap-4">
      {/* Left: Test Case Suites Tree */}
      <div className="w-72 shrink-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Test Case Suites</span>
          </div>
          <button
            onClick={() => {
              setSuiteParentId('');
              setShowSuiteModal(true);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-xs font-medium transition-colors"
            title="New Test Case Suite"
          >
            <Plus className="w-3.5 h-3.5" />
            Suite
          </button>
        </div>

        <div className="p-2 space-y-1 overflow-y-auto flex-1">
          <button
            onClick={() => onSelectSuite(null)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-sm transition-all ${
              selectedSuiteId === null
                ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2 font-medium truncate">
              <FolderKanban className="w-4 h-4 text-slate-400 shrink-0" />
              All Test Cases
            </span>
            <span className="text-xs font-mono text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded-md">
              {testCases.length}
            </span>
          </button>

          <div className="pt-2 pb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Drop cases onto a suite to move
          </div>

          {suiteTree.ordered.map(({ suite, depth, hasChildren }) => {
            const count = testCases.filter((tc) => tc.suiteId === suite.id).length;
            const isSelected = selectedSuiteId === suite.id;
            const isDragOver = dragOverSuiteId === suite.id;
            const isCollapsed = collapsedSuites.has(suite.id);
            const linkedStory = suite.jiraStoryId
              ? jiraStories.find((j) => j.id === suite.jiraStoryId)
              : undefined;

            return (
              <div
                key={suite.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverSuiteId(suite.id);
                }}
                onDragLeave={() => setDragOverSuiteId(null)}
                onDrop={(e) => handleDropOnSuite(e, suite.id)}
                onClick={() => onSelectSuite(suite.id)}
                style={{ paddingLeft: `${10 + Math.min(depth, 4) * 14}px` }}
                className={`group cursor-pointer flex items-center justify-between pr-2.5 py-2 rounded-xl text-sm transition-all border ${
                  isDragOver
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 scale-[1.01]'
                    : isSelected
                      ? 'bg-indigo-500/15 text-indigo-200 border-indigo-500/30'
                      : 'text-slate-300 hover:bg-slate-800/60 border-transparent'
                }`}
              >
                <div className="min-w-0 pr-2 flex items-start gap-1.5">
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedSuites((prev) => {
                          const next = new Set(prev);
                          if (next.has(suite.id)) next.delete(suite.id);
                          else next.add(suite.id);
                          return next;
                        });
                      }}
                      className="mt-0.5 p-0.5 rounded hover:bg-slate-700/60 text-slate-400 shrink-0"
                      title={isCollapsed ? 'Expand sub-suites' : 'Collapse sub-suites'}
                    >
                      {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium truncate flex items-center gap-1.5">
                      <span className="truncate">{suite.name}</span>
                    </div>
                    {linkedStory && (
                      <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
                        <Link2 className="w-2.5 h-2.5" />
                        {linkedStory.storyKey}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs font-mono text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded-md">
                    {count}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSuiteParentId(suite.id);
                      setShowSuiteModal(true);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-500 hover:text-indigo-300 hover:bg-indigo-500/10 transition-all"
                    title="Add sub-suite"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteSuite(suite);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                    title="Delete suite"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {suites.length === 0 && (
            <div className="text-center py-8 px-4 text-xs text-slate-500">
              No suites yet. Create a suite to organize your test cases.
            </div>
          )}
        </div>
      </div>

      {/* Center: Test Cases List */}
      <div className="flex-1 min-w-0 bg-slate-900/70 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
        {/* Header & Controls */}
        <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              {activeSuite ? activeSuite.name : `${project.name} — All Test Cases`}
              {activeSuite?.jiraStoryId && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Jira Linked
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeSuite ? activeSuite.description || 'Test case suite' : 'Drag any test case onto a suite on the left to move it.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {selectedIds.size > 0 && (
              <>
                <button
                  onClick={async () => {
                    const selected = testCases.filter((tc) => selectedIds.has(tc.id));
                    await exportTestCasesToExcel(selected, suites, project.key);
                    onToast(`Exported ${selected.length} test case${selected.length === 1 ? '' : 's'} to Excel`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 text-xs font-medium transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel ({selectedIds.size})
                </button>
                <button
                  onClick={async () => {
                    const selected = testCases.filter((tc) => selectedIds.has(tc.id));
                    await exportTestCasesToPdf(selected, suites, project.name, project.key);
                    onToast(`Exported ${selected.length} test case${selected.length === 1 ? '' : 's'} to PDF`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 text-xs font-medium transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF ({selectedIds.size})
                </button>
                <button
                  onClick={() => {
                    const linkedStory = activeSuite?.jiraStoryId
                      ? jiraStories.find((j) => j.id === activeSuite.jiraStoryId)
                      : undefined;
                    const firstCaseKey = testCases.find((tc) => selectedIds.has(tc.id) && tc.jiraStoryKey)?.jiraStoryKey;
                    setPushJiraKey(linkedStory?.storyKey || firstCaseKey || '');
                    setPushJiraError(null);
                    setShowPushJiraModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/15 text-blue-300 border border-blue-500/30 hover:bg-blue-500/25 text-xs font-medium transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Push to Jira ({selectedIds.size})
                </button>
                <button
                  onClick={() => {
                    setMoveTargetSuiteId(suites.find((s) => s.id !== selectedSuiteId)?.id || suites[0]?.id || '');
                    setShowMoveModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 text-xs font-medium transition-colors"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Move ({selectedIds.size})
                </button>
              </>
            )}
            <button
              onClick={() => {
                setImportSuiteId(selectedSuiteId || suites[0]?.id || '');
                setImportRows([]);
                setImportError(null);
                setShowImportModal(true);
              }}
              disabled={suites.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-40 text-xs font-medium transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import Excel
            </button>
            <button
              onClick={() => setPageMode('ai')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-500/15 text-purple-300 border border-purple-500/30 hover:bg-purple-500/25 text-xs font-medium transition-colors"
              title="Generate test cases with AI from a requirement or Knowledge Base"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Generate
            </button>
            <button
              onClick={openNewCasePage}
              disabled={suites.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              New Test Case
            </button>
          </div>
        </div>

        {/* Search & Filter bar */}
        <div className="px-5 py-2.5 border-b border-slate-800/60 bg-slate-900/40 flex flex-wrap items-center gap-3">
          <button
            onClick={toggleSelectAll}
            className="text-slate-400 hover:text-slate-200 flex items-center gap-1.5 text-xs"
            title="Select all visible"
          >
            {selectedIds.size > 0 && selectedIds.size === filteredCases.length ? (
              <CheckSquare className="w-4 h-4 text-indigo-400" />
            ) : (
              <Square className="w-4 h-4" />
            )}
            Select
          </button>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by key (TC-101), title, or tag..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <button
            type="button"
            onClick={() => setFlaggedOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              flaggedOnly
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Flag className="w-3 h-3" />
            Flagged to Extend
          </button>
        </div>

        {/* Table / Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
          {filteredCases.map((tc) => {
            const isSelected = selectedIds.has(tc.id);
            const isActive = activeCaseId === tc.id;
            const suiteObj = suites.find((s) => s.id === tc.suiteId);
            const latestStatus = getLatestStatus(tc.id);

            return (
              <div
                key={tc.id}
                draggable
                onDragStart={(e) => handleDragStart(e, tc.id)}
                onClick={() => {
                  setActiveCaseId(tc.id);
                  setPageMode('view');
                }}
                className={`group flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                  isActive ? 'bg-indigo-500/10' : 'hover:bg-slate-800/40'
                }`}
              >
                <div
                  className="text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing"
                  title="Drag to move to another suite"
                >
                  <GripVertical className="w-4 h-4" />
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSelect(tc.id);
                  }}
                  className="text-slate-500 hover:text-indigo-400"
                >
                  {isSelected ? <CheckSquare className="w-4 h-4 text-indigo-400" /> : <Square className="w-4 h-4" />}
                </button>

                <span className="font-mono text-xs font-semibold text-indigo-400 w-16 shrink-0">{tc.caseKey}</span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100 truncate">{tc.title}</span>
                    {tc.jiraStoryKey && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25 shrink-0">
                        {tc.jiraStoryKey}
                      </span>
                    )}
                    {(tc.needsExtension || tc.reviewComment) && (
                      <span
                        title={tc.reviewComment || 'Flagged for manual extension'}
                        className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0"
                      >
                        <Flag className="w-2.5 h-2.5" />
                        Extend
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
                    <span>{suiteObj?.name}</span>
                    <span>•</span>
                    <span>{tc.steps.length} steps</span>
                    {tc.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {latestStatus && <ExecutionBadge status={latestStatus} />}
                  <PriorityBadge priority={tc.priority} />
                  <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-slate-400" />
                </div>
              </div>
            );
          })}

          {filteredCases.length === 0 && (
            <div className="py-16 text-center text-sm text-slate-500">
              {suites.length === 0
                ? 'Create a Test Case Suite first to start adding test cases.'
                : 'No test cases match your filter.'}
            </div>
          )}
        </div>
      </div>

      {/* Right: Test Case Detail & Execution History Drawer */}
      {activeCase && (
        <div className="w-96 shrink-0 bg-slate-900/80 border border-slate-800/80 rounded-2xl flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-indigo-400">{activeCase.caseKey}</span>
                <PriorityBadge priority={activeCase.priority} />
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{activeCase.type}</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 mt-1.5">{activeCase.title}</h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => openEditCaseModal(activeCase)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                title="Edit test case"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setConfirmDeleteCase(activeCase)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                title="Delete test case"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
            {/* Quick Move Suite selector */}
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
                <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-400" />
                Suite Location (Quick Move)
              </label>
              <select
                value={activeCase.suiteId}
                onChange={async (e) => {
                  const targetId = e.target.value;
                  await api.moveTestCases([activeCase.id], targetId);
                  await onRefresh();
                  const targetName = suites.find((s) => s.id === targetId)?.name;
                  onToast(`Moved ${activeCase.caseKey} to "${targetName}"`);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                {suites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {activeCase.description && (
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Description</h4>
                <p className="text-slate-300 leading-relaxed">{activeCase.description}</p>
              </div>
            )}

            {activeCase.preconditions && (
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Preconditions</h4>
                <p className="text-slate-300 bg-slate-950/50 p-2.5 rounded-lg border border-slate-800/70">
                  {activeCase.preconditions}
                </p>
              </div>
            )}

            {/* Steps */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Test Steps ({activeCase.steps.length})
              </h4>
              <div className="space-y-2">
                {activeCase.steps.map((step, idx) => (
                  <div key={step.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1.5">
                    <div className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="text-slate-200">{step.action}</div>
                    </div>
                    <div className="pl-7 text-emerald-300/90 text-[11px]">
                      <span className="text-slate-500 font-medium">Expected: </span>
                      {step.expected}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Execution History for this Test Case */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-indigo-400" />
                Execution History ({activeCaseHistory.length})
              </h4>
              {activeCaseHistory.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/40 border border-slate-800/60 text-slate-500 text-center">
                  No regression runs recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeCaseHistory.map((h) => (
                    <div key={h.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                      <div className="flex items-center justify-between">
                        <ExecutionBadge status={h.status} />
                        <span className="text-[10px] text-slate-500">
                          {new Date(h.executedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 font-medium pt-0.5">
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
      )}

      {/* Modal: Create Suite */}
      <Modal open={showSuiteModal} onClose={() => setShowSuiteModal(false)} title={suiteParentId ? 'Create Sub-Suite' : 'Create Test Case Suite'}>
        <form onSubmit={handleCreateSuite} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Parent Suite (Optional)</label>
            <select
              value={suiteParentId}
              onChange={(e) => setSuiteParentId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="">-- Top-Level Suite --</option>
              {suites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Suite Name *</label>
            <input
              type="text"
              required
              value={suiteName}
              onChange={(e) => setSuiteName(e.target.value)}
              placeholder="e.g., User Profile & Settings"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={3}
              value={suiteDesc}
              onChange={(e) => setSuiteDesc(e.target.value)}
              placeholder="Scope and purpose of this test suite..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowSuiteModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create Suite
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create / Edit Test Case */}
      <Modal
        open={showCaseModal}
        onClose={() => setShowCaseModal(false)}
        title={editingCase ? `Edit ${editingCase.caseKey}` : 'Create Test Case'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveCase} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Test Suite *</label>
              <select
                value={caseForm.suiteId}
                onChange={(e) => setCaseForm({ ...caseForm, suiteId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {suites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Priority</label>
              <select
                value={caseForm.priority}
                onChange={(e) => setCaseForm({ ...caseForm, priority: e.target.value as Priority })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Title *</label>
            <input
              type="text"
              required
              value={caseForm.title}
              onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })}
              placeholder="e.g., Verify password reset email expires after 15 minutes"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Type</label>
              <select
                value={caseForm.type}
                onChange={(e) => setCaseForm({ ...caseForm, type: e.target.value as TestCaseType })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="Functional">Functional</option>
                <option value="Smoke">Smoke</option>
                <option value="Regression">Regression</option>
                <option value="Integration">Integration</option>
                <option value="Security">Security</option>
                <option value="UI/UX">UI/UX</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={caseForm.tags}
                onChange={(e) => setCaseForm({ ...caseForm, tags: e.target.value })}
                placeholder="auth, smoke, p0"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Preconditions</label>
            <input
              type="text"
              value={caseForm.preconditions}
              onChange={(e) => setCaseForm({ ...caseForm, preconditions: e.target.value })}
              placeholder="User must be logged in..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-300">Test Steps</label>
              <button
                type="button"
                onClick={() =>
                  setCaseForm({
                    ...caseForm,
                    steps: [...caseForm.steps, { id: `st-${Date.now()}`, action: '', expected: '' }],
                  })
                }
                className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
              >
                + Add Step
              </button>
            </div>
            <div className="space-y-2">
              {caseForm.steps.map((st, idx) => (
                <div key={st.id} className="grid grid-cols-2 gap-2 items-start bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                  <input
                    type="text"
                    placeholder={`Step ${idx + 1} Action`}
                    value={st.action}
                    onChange={(e) => {
                      const next = [...caseForm.steps];
                      next[idx] = { ...next[idx], action: e.target.value };
                      setCaseForm({ ...caseForm, steps: next });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Expected Result"
                      value={st.expected}
                      onChange={(e) => {
                        const next = [...caseForm.steps];
                        next[idx] = { ...next[idx], expected: e.target.value };
                        setCaseForm({ ...caseForm, steps: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                    {caseForm.steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCaseForm({
                            ...caseForm,
                            steps: caseForm.steps.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCaseModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              {editingCase ? 'Save Changes' : 'Create Test Case'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Bulk Move Test Cases */}
      <Modal
        open={showMoveModal}
        onClose={() => setShowMoveModal(false)}
        title={`Move ${selectedIds.size} Test Case${selectedIds.size > 1 ? 's' : ''}`}
        subtitle="Select the destination test case suite"
      >
        <form onSubmit={handleBulkMove} className="space-y-4">
          <select
            value={moveTargetSuiteId}
            onChange={(e) => setMoveTargetSuiteId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            {suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMoveModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Move Test Cases
            </button>
          </div>
        </form>
      </Modal>
      {/* Modal: Confirm Delete Suite */}
      <Modal
        open={Boolean(confirmDeleteSuite)}
        onClose={() => setConfirmDeleteSuite(null)}
        title="Delete Test Case Suite"
        subtitle={confirmDeleteSuite?.name}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-slate-100">{confirmDeleteSuite?.name}</span>? This will permanently
            delete{' '}
            <span className="font-semibold text-rose-300">
              {testCases.filter((tc) => tc.suiteId === confirmDeleteSuite?.id).length} test case(s)
            </span>{' '}
            inside this suite and remove them from any regression suites.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteSuite(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => confirmDeleteSuite && handleDeleteSuite(confirmDeleteSuite)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              Delete Suite
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Import Test Cases from Excel */}
      <Modal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Import Test Cases from Excel"
        subtitle="Upload an .xlsx, .xls, or .csv file matching the TestCraft Excel template"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              <div className="font-semibold text-indigo-200">Need the exact Excel format?</div>
              <div className="text-slate-400 mt-0.5">
                Includes <span className="font-mono text-slate-200">Title, Description, Preconditions, Priority, Type, Status, Tags, JiraStoryKey, Steps</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => downloadExcelTemplate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Template (.xlsx)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Target Test Suite *</label>
              <select
                value={importSuiteId}
                onChange={(e) => setImportSuiteId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {suites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Select Excel File (.xlsx / .xls / .csv)</label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-emerald-400 text-xs text-slate-300 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Choose Excel file...</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setImportError(null);
                    try {
                      const rows = await parseExcelTestCases(file);
                      if (rows.length === 0) {
                        setImportError('No valid test cases found. Ensure the "Title" column is populated.');
                      }
                      setImportRows(rows);
                    } catch (err) {
                      setImportError(err instanceof Error ? err.message : 'Failed to parse Excel file.');
                      setImportRows([]);
                    }
                  }}
                />
              </label>
            </div>
          </div>

          {importError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {importError}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-emerald-300">
                Ready to import {importRows.length} test case{importRows.length === 1 ? '' : 's'}:
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
                {importRows.map((row, i) => (
                  <div key={i} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{row.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.steps.length} step{row.steps.length === 1 ? '' : 's'}
                        {row.preconditions ? ' • Has preconditions' : ''}
                        {row.jiraStoryKey ? ` • ${row.jiraStoryKey}` : ''}
                      </div>
                    </div>
                    <PriorityBadge priority={row.priority} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || !importSuiteId || importing}
              onClick={async () => {
                setImporting(true);
                try {
                  const res = await api.bulkCreateTestCases({
                    projectId: project.id,
                    suiteId: importSuiteId,
                    items: importRows,
                  });
                  setShowImportModal(false);
                  onSelectSuite(importSuiteId);
                  await onRefresh();
                  onToast(`Imported ${res.count} test case${res.count === 1 ? '' : 's'} from Excel`);
                } finally {
                  setImporting(false);
                }
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              {importing ? 'Importing...' : `Import ${importRows.length} Test Cases`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Push Selected Test Cases to Jira as Excel (.xlsx) */}
      <Modal
        open={showPushJiraModal}
        onClose={() => setShowPushJiraModal(false)}
        title="Push Test Cases to Jira (.xlsx)"
        subtitle={`Attach ${selectedIds.size} selected test case${selectedIds.size === 1 ? '' : 's'} as an Excel workbook directly on a Jira issue.`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!pushJiraKey.trim()) return;
            setPushingJira(true);
            setPushJiraError(null);
            try {
              const res = await api.pushTestCasesToJiraExcel({
                projectId: project.id,
                issueKey: pushJiraKey.trim().toUpperCase(),
                testCaseIds: Array.from(selectedIds),
                addComment: pushJiraAddComment,
              });
              setShowPushJiraModal(false);
              onToast(`Attached ${res.fileName} (${res.count} cases) to ${res.issueKey}`);
            } catch (err) {
              setPushJiraError(err instanceof Error ? err.message : 'Failed to attach Excel to Jira');
            } finally {
              setPushingJira(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Target Jira Issue Key *</label>
            <input
              type="text"
              required
              list="jira-issue-keys-list"
              value={pushJiraKey}
              onChange={(e) => setPushJiraKey(e.target.value.toUpperCase())}
              placeholder={`e.g., ${project.key}-204`}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <datalist id="jira-issue-keys-list">
              {jiraStories.map((s) => (
                <option key={s.id} value={s.storyKey}>
                  {s.title}
                </option>
              ))}
            </datalist>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={pushJiraAddComment}
              onChange={(e) => setPushJiraAddComment(e.target.checked)}
              className="accent-blue-500"
            />
            Also post a summary comment on the Jira issue
          </label>

          {pushJiraError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {pushJiraError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowPushJiraModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pushingJira || !pushJiraKey.trim()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              {pushingJira ? 'Attaching...' : 'Attach Excel to Jira'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Delete Test Case */}
      <Modal
        open={Boolean(confirmDeleteCase)}
        onClose={() => setConfirmDeleteCase(null)}
        title={`Delete ${confirmDeleteCase?.caseKey}`}
        subtitle={confirmDeleteCase?.title}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            Are you sure you want to delete{' '}
            <span className="font-mono font-semibold text-indigo-300">{confirmDeleteCase?.caseKey}</span>? It will also
            be removed from any regression suites.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteCase(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => confirmDeleteCase && handleDeleteCase(confirmDeleteCase)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              Delete Test Case
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
