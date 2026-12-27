import React, { useState } from 'react';
import {
  Link2,
  Plus,
  Sparkles,
  ExternalLink,
  FolderPlus,
  ArrowUpRight,
  CheckCircle2,
  FilePlus2,
  Settings,
  RefreshCw,
  Eye,
  EyeOff,
  KeyRound,
  Bot,
  Wand2,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  Flag,
  Folder,
  BookPlus,
  Inbox,
  FileSpreadsheet,
} from 'lucide-react';
import type {
  AiIntegrationsConfig,
  AiProviderId,
  JiraConfig,
  JiraStatus,
  JiraStory,
  KnowledgeCategory,
  KnowledgeDoc,
  Priority,
  Project,
  TestCase,
  TestSuite,
} from '../types';
import { JiraStatusBadge, PriorityBadge } from './Badges';
import { Modal } from './Modal';
import { AiGenerateCasesPage } from './AiGenerateCasesPage';
import { JiraWorkbenchView } from './JiraWorkbenchView';
import { api } from '../api';

interface Props {
  project: Project;
  jiraStories: JiraStory[];
  jiraConfig?: JiraConfig;
  aiConfig?: AiIntegrationsConfig;
  suites: TestSuite[];
  testCases: TestCase[];
  knowledgeDocs?: KnowledgeDoc[];
  onRefresh: () => Promise<void>;
  onOpenSuite: (suiteId: string) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}

export function JiraStoriesView({
  project,
  jiraStories,
  jiraConfig,
  aiConfig,
  suites,
  testCases,
  knowledgeDocs = [],
  onRefresh,
  onOpenSuite,
  onOpenSettings,
  onToast,
}: Props) {
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [storyForm, setStoryForm] = useState({
    storyKey: '',
    title: '',
    description: '',
    acceptanceCriteriaText: '',
    epic: '',
    sprint: 'Sprint 43',
    assignee: 'QA Lead',
    jiraStatus: 'In Progress' as JiraStatus,
    jiraUrl: '',
  });

  const [createSuiteStory, setCreateSuiteStory] = useState<JiraStory | null>(null);
  const [suiteNameInput, setSuiteNameInput] = useState('');

  // Jira Configuration Modal state
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [cfgForm, setCfgForm] = useState({
    baseUrl: jiraConfig?.baseUrl || '',
    email: jiraConfig?.email || '',
    apiToken: jiraConfig?.apiTokenMasked || '',
    defaultProjectKey: jiraConfig?.defaultProjectKey || project.key,
  });
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [pushingStoryId, setPushingStoryId] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);

  const DEFAULT_MODELS: Record<'gemini' | 'claude' | 'copilot', Array<{ id: string; name: string }>> = {
    gemini: [
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
    ],
    claude: [
      { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet' },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku' },
    ],
    copilot: [
      { id: 'gpt-4o', name: 'GPT-4o (GitHub Models)' },
      { id: 'gpt-4.1', name: 'GPT-4.1 (GitHub Models)' },
      { id: 'o3-mini', name: 'o3-mini (GitHub Models)' },
      { id: 'Meta-Llama-3.1-70B-Instruct', name: 'Llama 3.1 70B Instruct' },
    ],
  };

  const [fetchedModels, setFetchedModels] = useState<Record<string, Array<{ id: string; name: string }>>>({});
  const [fetchingProvider, setFetchingProvider] = useState<string | null>(null);
  const [fetchModelError, setFetchModelError] = useState<string | null>(null);

  // AI Integrations Settings Modal state
  const [showAiConfigModal, setShowAiConfigModal] = useState(false);
  const [aiForm, setAiForm] = useState({
    defaultProvider: (aiConfig?.defaultProvider || 'gemini') as AiProviderId,
    geminiModel: aiConfig?.gemini?.model || 'gemini-2.5-flash',
    geminiKey: aiConfig?.gemini?.apiKeyMasked || '',
    claudeModel: aiConfig?.claude?.model || 'claude-3-5-sonnet-latest',
    claudeKey: aiConfig?.claude?.apiKeyMasked || '',
    copilotModel: aiConfig?.copilot?.model || 'gpt-4o',
    copilotKey: aiConfig?.copilot?.apiKeyMasked || '',
  });
  const [showAiKeys, setShowAiKeys] = useState<Record<string, boolean>>({});

  const [aiGenStory, setAiGenStory] = useState<JiraStory | null>(null);
  const [jiraSubPage, setJiraSubPage] = useState<'all' | 'workbench'>('all');
  const [workbench, setWorkbench] = useState<{ queuedIds: string[]; inProgressIds: string[]; completedIds: string[] }>(() => {
    try {
      const raw = localStorage.getItem(`testcraft_jira_workbench_${project.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          queuedIds: Array.isArray(parsed.queuedIds) ? parsed.queuedIds : [],
          inProgressIds: Array.isArray(parsed.inProgressIds) ? parsed.inProgressIds : [],
          completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
        };
      }
    } catch {
      // ignore storage errors
    }
    return { queuedIds: [], inProgressIds: [], completedIds: [] };
  });

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(`testcraft_jira_workbench_${project.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setWorkbench({
          queuedIds: Array.isArray(parsed.queuedIds) ? parsed.queuedIds : [],
          inProgressIds: Array.isArray(parsed.inProgressIds) ? parsed.inProgressIds : [],
          completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
        });
      } else {
        setWorkbench({ queuedIds: [], inProgressIds: [], completedIds: [] });
      }
    } catch {
      setWorkbench({ queuedIds: [], inProgressIds: [], completedIds: [] });
    }
  }, [project.id]);

  const updateWorkbench = (
    updater: (prev: { queuedIds: string[]; inProgressIds: string[]; completedIds: string[] }) => {
      queuedIds: string[];
      inProgressIds: string[];
      completedIds: string[];
    }
  ) => {
    setWorkbench((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(`testcraft_jira_workbench_${project.id}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const pendingWorkbenchCount =
    workbench.queuedIds.filter((id) => !workbench.inProgressIds.includes(id) && !workbench.completedIds.includes(id)).length +
    workbench.inProgressIds.filter((id) => !workbench.completedIds.includes(id)).length;

  const openAiGenerateModal = (story: JiraStory) => {
    setAiGenStory(story);
  };

  const isConfigured = Boolean(jiraConfig?.baseUrl && jiraConfig?.email && jiraConfig?.hasToken);
  const [generateFromAC, setGenerateFromAC] = useState(true);

  const [addCaseStory, setAddCaseStory] = useState<{ story: JiraStory; suite: TestSuite } | null>(null);
  const [kbStory, setKbStory] = useState<JiraStory | null>(null);
  const [kbAiProvider, setKbAiProvider] = useState<AiProviderId>('builtin');
  const [kbGenerating, setKbGenerating] = useState(false);
  const [kbAiError, setKbAiError] = useState<string | null>(null);
  const [kbAiMerged, setKbAiMerged] = useState(false);
  const [kbForm, setKbForm] = useState<{
    mode: 'new' | 'extend';
    targetDocId: string;
    folder: string;
    title: string;
    category: KnowledgeCategory;
    content: string;
  }>({
    mode: 'new',
    targetDocId: '',
    folder: 'General',
    title: '',
    category: 'Feature Spec',
    content: '',
  });

  const openSaveToKbModal = (story: JiraStory) => {
    const acLines =
      story.acceptanceCriteria.length > 0
        ? `\n\nAcceptance Criteria:\n${story.acceptanceCriteria.map((ac, i) => `${i + 1}. ${ac}`).join('\n')}`
        : '';
    const prefilledContent = `[${story.storyKey}] ${story.title}${story.description ? `\n${story.description}` : ''}${acLines}`;
    const preferred = aiConfig?.defaultProvider || 'gemini';
    const hasPreferredKey =
      preferred === 'gemini'
        ? aiConfig?.gemini?.hasKey
        : preferred === 'claude'
          ? aiConfig?.claude?.hasKey
          : preferred === 'openai'
            ? aiConfig?.openai?.hasKey
            : preferred === 'copilot'
              ? aiConfig?.copilot?.hasKey
              : preferred === 'local';

    setKbStory(story);
    setKbAiProvider(hasPreferredKey ? preferred : 'builtin');
    setKbAiError(null);
    setKbAiMerged(false);
    setKbForm({
      mode: knowledgeDocs.length > 0 ? 'extend' : 'new',
      targetDocId: knowledgeDocs[0]?.id || '',
      folder: story.epic && story.epic !== 'Backlog' ? story.epic : 'General',
      title: `${story.storyKey}: ${story.title}`,
      category: 'Feature Spec',
      content: prefilledContent,
    });
  };
  const [caseForm, setCaseForm] = useState({
    title: '',
    description: '',
    priority: 'High' as Priority,
    action: '',
    expected: '',
  });

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storyForm.storyKey.trim() || !storyForm.title.trim()) return;
    const acList = storyForm.acceptanceCriteriaText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const created = await api.createJiraStory({
      projectId: project.id,
      storyKey: storyForm.storyKey,
      title: storyForm.title,
      description: storyForm.description,
      acceptanceCriteria: acList,
      epic: storyForm.epic,
      sprint: storyForm.sprint,
      assignee: storyForm.assignee,
      jiraStatus: storyForm.jiraStatus,
      jiraUrl: storyForm.jiraUrl,
    });
    setStoryForm({
      storyKey: '',
      title: '',
      description: '',
      acceptanceCriteriaText: '',
      epic: '',
      sprint: 'Sprint 43',
      assignee: 'QA Lead',
      jiraStatus: 'In Progress',
      jiraUrl: '',
    });
    setShowStoryModal(false);
    await onRefresh();
    onToast(`Added Jira story ${created.storyKey}`);
  };

  const handleCreateSuiteFromStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createSuiteStory) return;
    const res = await api.createSuiteFromJiraStory(createSuiteStory.id, {
      suiteName: suiteNameInput,
      generateFromAC,
    });
    setCreateSuiteStory(null);
    await onRefresh();
    onToast(
      `Created suite "${res.suite.name}"${
        res.createdCases.length > 0 ? ` with ${res.createdCases.length} test cases` : ''
      }`
    );
  };

  const handleAddCaseToStorySuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addCaseStory || !caseForm.title.trim()) return;
    const created = await api.createTestCase({
      projectId: project.id,
      suiteId: addCaseStory.suite.id,
      title: caseForm.title,
      description: caseForm.description,
      priority: caseForm.priority,
      type: 'Functional',
      status: 'Ready',
      jiraStoryKey: addCaseStory.story.storyKey,
      tags: [`jira-${addCaseStory.story.storyKey}`],
      steps:
        caseForm.action.trim() || caseForm.expected.trim()
          ? [{ id: `st-${Date.now()}`, action: caseForm.action, expected: caseForm.expected }]
          : [],
    });
    setAddCaseStory(null);
    setCaseForm({ title: '', description: '', priority: 'High', action: '', expected: '' });
    await onRefresh();
    onToast(`Added ${created.caseKey} to ${addCaseStory.story.storyKey} suite`);
  };

  const openAiSettingsModal = () => {
    setAiForm({
      defaultProvider: aiConfig?.defaultProvider || 'gemini',
      geminiModel: aiConfig?.gemini?.model || 'gemini-2.5-flash',
      geminiKey: aiConfig?.gemini?.apiKeyMasked || '',
      claudeModel: aiConfig?.claude?.model || 'claude-3-5-sonnet-latest',
      claudeKey: aiConfig?.claude?.apiKeyMasked || '',
      copilotModel: aiConfig?.copilot?.model || 'gpt-4o',
      copilotKey: aiConfig?.copilot?.apiKeyMasked || '',
    });
    setShowAiConfigModal(true);
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">
      {aiGenStory ? (
        <AiGenerateCasesPage
          key={aiGenStory.id}
          project={project}
          story={aiGenStory}
          aiConfig={aiConfig}
          suites={suites}
          testCases={testCases}
          knowledgeDocs={knowledgeDocs}
          onBack={() => setAiGenStory(null)}
          onCasesImported={(storyId) => {
            updateWorkbench((prev) => {
              const wasInWorkbench =
                prev.queuedIds.includes(storyId) ||
                prev.inProgressIds.includes(storyId) ||
                prev.completedIds.includes(storyId);
              if (!wasInWorkbench) return prev;
              return {
                queuedIds: prev.queuedIds.filter((id) => id !== storyId),
                inProgressIds: prev.inProgressIds.filter((id) => id !== storyId),
                completedIds: prev.completedIds.includes(storyId) ? prev.completedIds : [storyId, ...prev.completedIds],
              };
            });
          }}
          onOpenAiSettings={onOpenSettings}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      ) : (
        <>
      <div className="px-5 py-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-400" />
              Jira User Stories & Test Suite Traceability
            </h2>
            {isConfigured ? (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Connected: {jiraConfig?.baseUrl}
              </span>
            ) : (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                Manual Mode (Not Configured)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure your Jira Cloud/Server connection to sync User Stories automatically, or add them manually.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-slate-950/90 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setJiraSubPage('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                jiraSubPage === 'all' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Stories ({jiraStories.length})
            </button>
            <button
              type="button"
              onClick={() => setJiraSubPage('workbench')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                jiraSubPage === 'workbench' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              Story Workbench
              {pendingWorkbenchCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/15 font-mono text-[10px]">
                  {pendingWorkbenchCount}
                </span>
              )}
            </button>
          </div>
          <button
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
          >
            <Settings className="w-3.5 h-3.5" />
            Integrations
          </button>
          <button
            disabled={syncing}
            onClick={async () => {
              if (!isConfigured) {
                onOpenSettings();
                return;
              }
              setSyncing(true);
              try {
                const res = await api.syncJiraStories({ projectId: project.id });
                await onRefresh();
                onToast(`Synced ${res.syncedCount} user stor${res.syncedCount === 1 ? 'y' : 'ies'} from Jira`);
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Jira sync failed');
              } finally {
                setSyncing(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30 disabled:opacity-50 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync from Jira'}
          </button>
          <button
            onClick={() => setShowStoryModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Story
          </button>
        </div>
      </div>

      {jiraSubPage === 'workbench' ? (
        <div className="flex-1 overflow-y-auto pb-2">
          <JiraWorkbenchView
            project={project}
            jiraStories={jiraStories}
            jiraConfig={jiraConfig}
            suites={suites}
            testCases={testCases}
            queuedIds={workbench.queuedIds}
            inProgressIds={workbench.inProgressIds}
            completedIds={workbench.completedIds}
            onAddToQueue={(storyIds) => {
              updateWorkbench((prev) => {
                const nextQueued = [...prev.queuedIds];
                const nextInProgress = prev.inProgressIds.filter((id) => !storyIds.includes(id));
                const nextCompleted = prev.completedIds.filter((id) => !storyIds.includes(id));
                for (const id of storyIds) {
                  if (!nextQueued.includes(id)) nextQueued.unshift(id);
                }
                return { queuedIds: nextQueued, inProgressIds: nextInProgress, completedIds: nextCompleted };
              });
            }}
            onStartStory={(storyId) => {
              updateWorkbench((prev) => ({
                queuedIds: prev.queuedIds.filter((id) => id !== storyId),
                inProgressIds: prev.inProgressIds.includes(storyId) ? prev.inProgressIds : [storyId, ...prev.inProgressIds],
                completedIds: prev.completedIds.filter((id) => id !== storyId),
              }));
            }}
            onMoveToQueue={(storyId) => {
              updateWorkbench((prev) => ({
                queuedIds: prev.queuedIds.includes(storyId) ? prev.queuedIds : [storyId, ...prev.queuedIds],
                inProgressIds: prev.inProgressIds.filter((id) => id !== storyId),
                completedIds: prev.completedIds.filter((id) => id !== storyId),
              }));
            }}
            onRemoveFromWorkbench={(storyId) => {
              updateWorkbench((prev) => ({
                queuedIds: prev.queuedIds.filter((id) => id !== storyId),
                inProgressIds: prev.inProgressIds.filter((id) => id !== storyId),
                completedIds: prev.completedIds.filter((id) => id !== storyId),
              }));
            }}
            onClearCompleted={() => {
              updateWorkbench((prev) => ({
                ...prev,
                completedIds: [],
              }));
              onToast('Cleared completed stories from Workbench');
            }}
            onOpenGenerate={(story) => openAiGenerateModal(story)}
            onOpenSuite={onOpenSuite}
            onOpenSettings={onOpenSettings}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto grid grid-cols-1 xl:grid-cols-2 gap-4 pb-2 content-start">
        {jiraStories.map((story) => {
          const linkedSuite = story.linkedSuiteId
            ? suites.find((s) => s.id === story.linkedSuiteId)
            : undefined;
          const linkedCases = linkedSuite
            ? testCases.filter((tc) => tc.suiteId === linkedSuite.id)
            : [];

          return (
            <div
              key={story.id}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30">
                      {story.storyKey}
                    </span>
                    <JiraStatusBadge status={story.jiraStatus} />
                    {story.source === 'manual' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                        Manual
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400">
                      {story.epic} • {story.sprint}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSaveToKbModal(story)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 text-[11px] font-medium"
                      title="Create or extend Knowledge Base skill from this story"
                    >
                      <BookPlus className="w-3 h-3" />
                      Save to KB
                    </button>
                    {story.source !== 'manual' && story.jiraUrl && (
                      <a
                        href={story.jiraUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-500 hover:text-blue-400 p-1"
                        title="Open in Jira"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-100">{story.title}</h3>
                  {story.description && (
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{story.description}</p>
                  )}
                </div>

                {story.acceptanceCriteria.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Acceptance Criteria
                    </div>
                    {story.acceptanceCriteria.map((ac, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{ac}</span>
                      </div>
                    ))}
                  </div>
                )}

                {story.comments && story.comments.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-2 max-h-36 overflow-y-auto">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Jira Comments ({story.comments.length})
                    </div>
                    {story.comments.map((c) => (
                      <div key={c.id} className="text-xs border-l-2 border-blue-500/40 pl-2.5 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="font-semibold text-slate-300">{c.author}</span>
                          <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                        </div>
                        <p className="text-slate-300 leading-relaxed">{c.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Suite Section */}
              <div className="pt-3 border-t border-slate-800/80">
                {linkedSuite ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                          Linked Test Suite ({linkedCases.length} cases)
                        </div>
                        <div className="text-xs font-medium text-slate-200 truncate">{linkedSuite.name}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                          onClick={() => openAiGenerateModal(story)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/30 hover:bg-violet-500/25 text-xs font-medium"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          AI Generate
                        </button>
                        <button
                          onClick={() => setAddCaseStory({ story, suite: linkedSuite })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 text-xs font-medium"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          Add Test Case
                        </button>
                        <button
                          onClick={() => onOpenSuite(linkedSuite.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                        >
                          Open Suite
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        {linkedCases.length > 0 && (
                          <button
                            type="button"
                            disabled={pushingStoryId === story.id}
                            onClick={async () => {
                              if (!isConfigured) {
                                onOpenSettings();
                                return;
                              }
                              setPushingStoryId(story.id);
                              try {
                                const res = await api.pushTestCasesToJiraExcel({
                                  projectId: project.id,
                                  issueKey: story.storyKey,
                                  suiteId: linkedSuite.id,
                                  addComment: true,
                                });
                                onToast(`Attached ${res.fileName} (${res.count} cases) to ${res.issueKey}`);
                              } catch (err) {
                                onToast(err instanceof Error ? err.message : 'Failed to push Excel to Jira');
                              } finally {
                                setPushingStoryId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 hover:bg-blue-500/25 disabled:opacity-50 text-xs font-medium"
                            title={`Attach Excel workbook of ${linkedCases.length} test cases to ${story.storyKey}`}
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            {pushingStoryId === story.id ? 'Pushing...' : 'Push Excel'}
                          </button>
                        )}
                      </div>
                    </div>

                    {linkedCases.length > 0 && (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {linkedCases.map((tc) => (
                          <div
                            key={tc.id}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/50 border border-slate-800/60 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-indigo-400 shrink-0">{tc.caseKey}</span>
                              <span className="text-slate-300 truncate">{tc.title}</span>
                            </div>
                            <PriorityBadge priority={tc.priority} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-slate-500">No test suite created for this story yet.</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openAiGenerateModal(story)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-500/15 text-violet-300 border border-violet-500/30 hover:bg-violet-500/25 text-xs font-medium"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        AI Generate
                      </button>
                      <button
                        onClick={() => {
                          setCreateSuiteStory(story);
                          setSuiteNameInput(`${story.storyKey}: ${story.title}`);
                          setGenerateFromAC(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        Create Suite for Story
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {jiraStories.length === 0 && (
          <div className="col-span-full py-16 text-center text-sm text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800/60">
            No Jira user stories added for {project.name} yet.
          </div>
        )}
      </div>
      )}
        </>
      )}

      {/* Modal: Add User Story (Manual) */}
      <Modal open={showStoryModal} onClose={() => setShowStoryModal(false)} title="Add User Story" maxWidth="max-w-xl">
        <form onSubmit={handleCreateStory} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Story Key *</label>
              <input
                type="text"
                required
                value={storyForm.storyKey}
                onChange={(e) => setStoryForm({ ...storyForm, storyKey: e.target.value })}
                placeholder="e.g., US-101"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Story Summary *</label>
              <input
                type="text"
                required
                value={storyForm.title}
                onChange={(e) => setStoryForm({ ...storyForm, title: e.target.value })}
                placeholder="e.g., One-click Reorder from Order History"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={2}
              value={storyForm.description}
              onChange={(e) => setStoryForm({ ...storyForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Acceptance Criteria (one per line — can auto-generate test cases!)
            </label>
            <textarea
              rows={3}
              value={storyForm.acceptanceCriteriaText}
              onChange={(e) => setStoryForm({ ...storyForm, acceptanceCriteriaText: e.target.value })}
              placeholder={"Reorder button adds all in-stock items to cart\nOut-of-stock items show a warning toast"}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Epic</label>
              <input
                type="text"
                value={storyForm.epic}
                onChange={(e) => setStoryForm({ ...storyForm, epic: e.target.value })}
                placeholder="Checkout"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Sprint</label>
              <input
                type="text"
                value={storyForm.sprint}
                onChange={(e) => setStoryForm({ ...storyForm, sprint: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
              <select
                value={storyForm.jiraStatus}
                onChange={(e) => setStoryForm({ ...storyForm, jiraStatus: e.target.value as JiraStatus })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="To Do">To Do</option>
                <option value="In Progress">In Progress</option>
                <option value="In Review">In Review</option>
                <option value="Done">Done</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowStoryModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              Save Jira Story
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create Suite from Jira Story */}
      <Modal
        open={Boolean(createSuiteStory)}
        onClose={() => setCreateSuiteStory(null)}
        title={`Create Test Suite for ${createSuiteStory?.storyKey}`}
      >
        <form onSubmit={handleCreateSuiteFromStory} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Suite Name</label>
            <input
              type="text"
              required
              value={suiteNameInput}
              onChange={(e) => setSuiteNameInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {createSuiteStory && createSuiteStory.acceptanceCriteria.length > 0 && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 cursor-pointer">
              <input
                type="checkbox"
                checked={generateFromAC}
                onChange={(e) => setGenerateFromAC(e.target.checked)}
                className="mt-0.5 accent-indigo-500"
              />
              <div className="text-xs">
                <div className="font-medium text-indigo-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  Auto-generate {createSuiteStory.acceptanceCriteria.length} starter test cases from Acceptance Criteria
                </div>
                <div className="text-slate-400 mt-0.5">
                  Each acceptance criterion will be created as a ready test case inside the new suite.
                </div>
              </div>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateSuiteStory(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Create Linked Suite
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Quick Add Test Case to Story Suite */}
      <Modal
        open={Boolean(addCaseStory)}
        onClose={() => setAddCaseStory(null)}
        title={`Add Test Case to ${addCaseStory?.story.storyKey}`}
        subtitle={addCaseStory?.suite.name}
      >
        <form onSubmit={handleAddCaseToStorySuite} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Test Case Title *</label>
            <input
              type="text"
              required
              value={caseForm.title}
              onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })}
              placeholder="e.g., Verify refund confirmation email is sent on cancel"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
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
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Step 1 Action</label>
              <input
                type="text"
                value={caseForm.action}
                onChange={(e) => setCaseForm({ ...caseForm, action: e.target.value })}
                placeholder="Click Cancel Order..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Expected Result</label>
            <input
              type="text"
              value={caseForm.expected}
              onChange={(e) => setCaseForm({ ...caseForm, expected: e.target.value })}
              placeholder="Order status updates to Cancelled and refund is queued"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddCaseStory(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Add Test Case
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create or Extend Knowledge Base from Jira User Story (with AI) */}
      <Modal
        open={Boolean(kbStory)}
        onClose={() => setKbStory(null)}
        title={`Save ${kbStory?.storyKey} to Knowledge Base`}
        subtitle={kbStory?.title}
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!kbStory) return;
            if (kbForm.mode === 'extend' && kbForm.targetDocId) {
              const target = knowledgeDocs.find((d) => d.id === kbForm.targetDocId);
              if (!target) return;
              const nextContent = kbAiMerged
                ? kbForm.content.trim()
                : target.content
                  ? `${target.content}\n\n${kbForm.content.trim()}`
                  : kbForm.content.trim();
              await api.updateKnowledgeDoc(target.id, { content: nextContent });
              setKbStory(null);
              await onRefresh();
              onToast(`Updated "${target.title}" with ${kbStory.storyKey}`);
            } else {
              if (!kbForm.title.trim()) return;
              const created = await api.createKnowledgeDoc({
                projectId: project.id,
                folder: kbForm.folder.trim() || 'General',
                title: kbForm.title.trim(),
                category: kbForm.category,
                content: kbForm.content.trim(),
              });
              setKbStory(null);
              await onRefresh();
              onToast(`Created Knowledge Skill "${created.title}"`);
            }
          }}
          className="space-y-4"
        >
          {knowledgeDocs.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setKbForm({ ...kbForm, mode: 'extend' });
                  setKbAiMerged(false);
                }}
                className={`px-3 py-1.5 rounded-lg font-medium ${
                  kbForm.mode === 'extend' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Extend Existing Knowledge Skill
              </button>
              <button
                type="button"
                onClick={() => {
                  setKbForm({ ...kbForm, mode: 'new' });
                  setKbAiMerged(false);
                }}
                className={`px-3 py-1.5 rounded-lg font-medium ${
                  kbForm.mode === 'new' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Create New Knowledge Skill
              </button>
            </div>
          )}

          {/* AI Assistant Bar for Drafting / Smart-Merging Knowledge */}
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
              <select
                value={kbAiProvider}
                onChange={(e) => setKbAiProvider(e.target.value as AiProviderId)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="gemini">Gemini ({aiConfig?.gemini?.model || 'gemini-2.5-flash'})</option>
                <option value="claude">Claude ({aiConfig?.claude?.model || 'claude-3-5-sonnet-latest'})</option>
                <option value="openai">OpenAI ({aiConfig?.openai?.model || 'gpt-4o'})</option>
                <option value="copilot">GitHub Copilot ({aiConfig?.copilot?.model || 'gpt-4o'})</option>
                <option value="mscopilot">Microsoft Copilot ({aiConfig?.mscopilot?.model || 'gpt-4o'})</option>
                <option value="amazonq">Amazon Q ({aiConfig?.amazonq?.model || 'amazon.nova-pro-v1:0'})</option>
                <option value="local">Local LLM ({aiConfig?.local?.model || 'llama3.2'})</option>
                <option value="builtin">Built-in Formatter</option>
              </select>
            </div>

            <button
              type="button"
              disabled={kbGenerating}
              onClick={async () => {
                if (!kbStory) return;
                setKbGenerating(true);
                setKbAiError(null);
                try {
                  const res = await api.generateKnowledgeFromStory(kbStory.id, {
                    provider: kbAiProvider,
                    mode: kbForm.mode,
                    targetDocId: kbForm.mode === 'extend' ? kbForm.targetDocId : undefined,
                  });
                  setKbForm((f) => ({ ...f, content: res.content }));
                  if (kbForm.mode === 'extend') setKbAiMerged(true);
                  onToast(
                    kbForm.mode === 'extend'
                      ? `Smart-merged with ${res.provider} / ${res.model}`
                      : `Drafted with ${res.provider} / ${res.model}`
                  );
                } catch (err) {
                  setKbAiError(err instanceof Error ? err.message : 'AI knowledge generation failed');
                } finally {
                  setKbGenerating(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {kbGenerating
                ? 'Synthesizing...'
                : kbForm.mode === 'extend'
                  ? 'Smart-Merge Existing + Story with AI'
                  : 'Draft Knowledge Skill with AI'}
            </button>
          </div>

          {kbAiError && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {kbAiError}
            </div>
          )}

          {kbForm.mode === 'extend' && knowledgeDocs.length > 0 ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Select Existing Knowledge Skill *</label>
              <select
                value={kbForm.targetDocId}
                onChange={(e) => {
                  setKbForm({ ...kbForm, targetDocId: e.target.value });
                  setKbAiMerged(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {knowledgeDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.folder ? `${d.folder} / ${d.title}` : d.title} ({d.category})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Folder *</label>
                <input
                  type="text"
                  required
                  value={kbForm.folder}
                  onChange={(e) => setKbForm({ ...kbForm, folder: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Skill Title *</label>
                <input
                  type="text"
                  required
                  value={kbForm.title}
                  onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                <select
                  value={kbForm.category}
                  onChange={(e) => setKbForm({ ...kbForm, category: e.target.value as KnowledgeCategory })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="Feature Spec">Feature Spec</option>
                  <option value="Business Rules">Business Rules</option>
                  <option value="Architecture">Architecture</option>
                  <option value="API / Integration">API / Integration</option>
                  <option value="Known Constraints">Known Constraints</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {kbForm.mode === 'extend'
                ? kbAiMerged
                  ? 'AI-Merged Knowledge Skill (Replaces existing doc on save) *'
                  : 'Content to Append (or click Smart-Merge with AI above) *'
                : 'Knowledge Content *'}
            </label>
            <textarea
              rows={8}
              required
              value={kbForm.content}
              onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setKbStory(null)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              {kbForm.mode === 'extend'
                ? kbAiMerged
                  ? 'Save Merged Knowledge Skill'
                  : 'Append to Knowledge Skill'
                : 'Create Knowledge Skill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
