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
} from 'lucide-react';
import type {
  AiIntegrationsConfig,
  AiProviderId,
  JiraConfig,
  JiraStatus,
  JiraStory,
  KnowledgeDoc,
  Priority,
  Project,
  TestCase,
  TestSuite,
} from '../types';
import { JiraStatusBadge, PriorityBadge } from './Badges';
import { Modal } from './Modal';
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

  // AI Generate Cases Modal state
  const [aiGenStory, setAiGenStory] = useState<JiraStory | null>(null);
  const [genProvider, setGenProvider] = useState<AiProviderId>('builtin');
  const [contextSuiteIds, setContextSuiteIds] = useState<Set<string>>(new Set());
  const [contextKnowledgeIds, setContextKnowledgeIds] = useState<Set<string>>(new Set());
  const [extraInstructions, setExtraInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [generatedCases, setGeneratedCases] = useState<Array<Partial<TestCase> & { title: string }>>([]);
  const [selectedGenIndices, setSelectedGenIndices] = useState<Set<number>>(new Set());

  const openAiGenerateModal = (story: JiraStory) => {
    setAiGenStory(story);
    const preferred = aiConfig?.defaultProvider || 'gemini';
    const hasPreferredKey =
      preferred === 'gemini'
        ? aiConfig?.gemini?.hasKey
        : preferred === 'claude'
          ? aiConfig?.claude?.hasKey
          : preferred === 'copilot'
            ? aiConfig?.copilot?.hasKey
            : false;
    setGenProvider(hasPreferredKey ? preferred : 'builtin');
    setContextSuiteIds(new Set(suites.map((s) => s.id)));
    setContextKnowledgeIds(new Set(knowledgeDocs.map((k) => k.id)));
    setExtraInstructions('');
    setGenError(null);
    setGeneratedCases([]);
    setSelectedGenIndices(new Set());
  };

  const isConfigured = Boolean(jiraConfig?.baseUrl && jiraConfig?.email && jiraConfig?.hasToken);
  const [generateFromAC, setGenerateFromAC] = useState(true);

  const [addCaseStory, setAddCaseStory] = useState<{ story: JiraStory; suite: TestSuite } | null>(null);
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

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">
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
          <button
            onClick={() => {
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
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 text-xs font-medium"
          >
            <Bot className="w-3.5 h-3.5" />
            AI Integrations
          </button>
          <button
            onClick={() => {
              setCfgForm({
                baseUrl: jiraConfig?.baseUrl || '',
                email: jiraConfig?.email || '',
                apiToken: jiraConfig?.apiTokenMasked || '',
                defaultProjectKey: jiraConfig?.defaultProjectKey || project.key,
              });
              setTestResult(null);
              setShowConfigModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
          >
            <Settings className="w-3.5 h-3.5" />
            Jira Settings
          </button>
          <button
            disabled={syncing}
            onClick={async () => {
              if (!isConfigured) {
                setTestResult(null);
                setShowConfigModal(true);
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
                    <span className="text-[11px] text-slate-400">
                      {story.epic} • {story.sprint}
                    </span>
                  </div>
                  <a
                    href={story.jiraUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-500 hover:text-blue-400 p-1"
                    title="Open in Jira"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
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

      {/* Modal: Add Jira Story */}
      <Modal open={showStoryModal} onClose={() => setShowStoryModal(false)} title="Add Jira User Story" maxWidth="max-w-xl">
        <form onSubmit={handleCreateStory} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Jira Key *</label>
              <input
                type="text"
                required
                value={storyForm.storyKey}
                onChange={(e) => setStoryForm({ ...storyForm, storyKey: e.target.value })}
                placeholder="e.g., ECOM-245"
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
      {/* Modal: Jira Configuration */}
      <Modal
        open={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        title={`Jira Settings — ${project.name}`}
        subtitle={`Per-project Jira Cloud or Server / Data Center connection (${project.key})`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.saveJiraConfig({ projectId: project.id, ...cfgForm });
            setShowConfigModal(false);
            await onRefresh();
            onToast(`Saved Jira configuration for ${project.name}`);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Jira Base URL *</label>
            <input
              type="url"
              required
              value={cfgForm.baseUrl}
              onChange={(e) => setCfgForm({ ...cfgForm, baseUrl: e.target.value })}
              placeholder="https://your-company.atlassian.net"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Jira Account Email *</label>
              <input
                type="email"
                required
                value={cfgForm.email}
                onChange={(e) => setCfgForm({ ...cfgForm, email: e.target.value })}
                placeholder="qa-lead@company.com"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Jira Project Key *</label>
              <input
                type="text"
                required
                value={cfgForm.defaultProjectKey}
                onChange={(e) => setCfgForm({ ...cfgForm, defaultProjectKey: e.target.value.toUpperCase() })}
                placeholder="ECOM"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                Jira API Token *
              </label>
              <div className="flex items-center gap-2">
                {jiraConfig?.hasToken && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Saved ({jiraConfig.apiTokenMasked})
                  </span>
                )}
                <a
                  href="https://id.atlassian.com/manage-profile/security/api-tokens"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-blue-400 hover:underline inline-flex items-center gap-0.5"
                >
                  Generate token
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                required={!jiraConfig?.hasToken}
                value={cfgForm.apiToken}
                onFocus={() => {
                  if (cfgForm.apiToken.startsWith('••••')) {
                    setCfgForm({ ...cfgForm, apiToken: '' });
                  }
                }}
                onChange={(e) => setCfgForm({ ...cfgForm, apiToken: e.target.value })}
                placeholder={jiraConfig?.hasToken ? 'Enter new token to replace saved token' : 'Paste your Atlassian API token'}
                className="w-full pl-3 pr-10 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-200"
                title={showToken ? 'Hide API token' : 'Show API token'}
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Stored locally in your studio workspace (`data/studio.json`) and used only by your local backend to sync stories.
            </p>
          </div>

          {testResult && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                testResult.ok
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              }`}
            >
              {testResult.msg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={async () => {
                setTestResult(null);
                try {
                  const res = await api.testJiraConfig({ projectId: project.id, ...cfgForm });
                  setTestResult({ ok: true, msg: `Connected as ${res.displayName} (${res.emailAddress})` });
                } catch (err) {
                  setTestResult({ ok: false, msg: err instanceof Error ? err.message : 'Connection failed' });
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              Test Connection
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: AI Integrations Settings (Gemini, Claude, GitHub Copilot) */}
      <Modal
        open={showAiConfigModal}
        onClose={() => setShowAiConfigModal(false)}
        title="AI Test Generation Integrations"
        subtitle="Configure Google Gemini, Anthropic Claude, and GitHub Copilot to generate test cases"
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.saveAiConfig({
              defaultProvider: aiForm.defaultProvider,
              gemini: { model: aiForm.geminiModel, apiKey: aiForm.geminiKey },
              claude: { model: aiForm.claudeModel, apiKey: aiForm.claudeKey },
              copilot: { model: aiForm.copilotModel, apiKey: aiForm.copilotKey },
            });
            setShowAiConfigModal(false);
            await onRefresh();
            onToast('Saved AI integration settings');
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Default AI Provider</label>
            <select
              value={aiForm.defaultProvider}
              onChange={(e) => setAiForm({ ...aiForm, defaultProvider: e.target.value as AiProviderId })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="gemini">Google Gemini</option>
              <option value="claude">Anthropic Claude</option>
              <option value="copilot">GitHub Copilot (GitHub Models)</option>
              <option value="builtin">Built-in Smart Generator (No API Key Needed)</option>
            </select>
          </div>

          {[
            {
              id: 'gemini' as const,
              title: 'Google Gemini',
              hasKey: aiConfig?.gemini?.hasKey,
              masked: aiConfig?.gemini?.apiKeyMasked,
              modelVal: aiForm.geminiModel,
              onModelChange: (v: string) => setAiForm({ ...aiForm, geminiModel: v }),
              keyVal: aiForm.geminiKey,
              onKeyChange: (v: string) => setAiForm({ ...aiForm, geminiKey: v }),
              placeholderKey: 'AIza... (Google AI Studio API Key)',
              modelPlaceholder: 'gemini-2.5-flash',
            },
            {
              id: 'claude' as const,
              title: 'Anthropic Claude',
              hasKey: aiConfig?.claude?.hasKey,
              masked: aiConfig?.claude?.apiKeyMasked,
              modelVal: aiForm.claudeModel,
              onModelChange: (v: string) => setAiForm({ ...aiForm, claudeModel: v }),
              keyVal: aiForm.claudeKey,
              onKeyChange: (v: string) => setAiForm({ ...aiForm, claudeKey: v }),
              placeholderKey: 'sk-ant-... (Anthropic API Key)',
              modelPlaceholder: 'claude-3-5-sonnet-latest',
            },
            {
              id: 'copilot' as const,
              title: 'GitHub Copilot (GitHub Models)',
              hasKey: aiConfig?.copilot?.hasKey,
              masked: aiConfig?.copilot?.apiKeyMasked,
              modelVal: aiForm.copilotModel,
              onModelChange: (v: string) => setAiForm({ ...aiForm, copilotModel: v }),
              keyVal: aiForm.copilotKey,
              onKeyChange: (v: string) => setAiForm({ ...aiForm, copilotKey: v }),
              placeholderKey: 'ghp_... / github_pat_... (GitHub Token with models:read)',
              modelPlaceholder: 'gpt-4o',
            },
          ].map((p) => {
            const options = fetchedModels[p.id] || DEFAULT_MODELS[p.id];
            const hasCurrentInOptions = options.some((o) => o.id === p.modelVal);
            return (
              <div key={p.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">{p.title}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={fetchingProvider === p.id}
                      onClick={async () => {
                        setFetchingProvider(p.id);
                        setFetchModelError(null);
                        try {
                          const res = await api.fetchAiModels({ provider: p.id, apiKey: p.keyVal });
                          if (res.models.length > 0) {
                            setFetchedModels((prev) => ({ ...prev, [p.id]: res.models }));
                            if (!res.models.some((m) => m.id === p.modelVal)) {
                              p.onModelChange(res.models[0].id);
                            }
                            onToast(`Fetched ${res.models.length} ${p.title} models`);
                          } else {
                            setFetchModelError(`No models returned for ${p.title}.`);
                          }
                        } catch (err) {
                          setFetchModelError(err instanceof Error ? err.message : `Failed to fetch ${p.title} models`);
                        } finally {
                          setFetchingProvider(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[11px] text-slate-200 font-medium"
                    >
                      <RefreshCw className={`w-3 h-3 ${fetchingProvider === p.id ? 'animate-spin' : ''}`} />
                      {fetchingProvider === p.id ? 'Fetching...' : 'Fetch Models'}
                    </button>
                    {p.hasKey ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        Connected ({p.masked})
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">Not configured</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      type={showAiKeys[p.id] ? 'text' : 'password'}
                      value={p.keyVal}
                      onFocus={() => {
                        if (p.keyVal.startsWith('••••')) p.onKeyChange('');
                      }}
                      onChange={(e) => p.onKeyChange(e.target.value)}
                      placeholder={p.placeholderKey}
                      className="w-full pl-3 pr-9 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiKeys((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showAiKeys[p.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <select
                    value={p.modelVal}
                    onChange={(e) => p.onModelChange(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {!hasCurrentInOptions && p.modelVal && (
                      <option value={p.modelVal}>{p.modelVal}</option>
                    )}
                    {options.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}

          {fetchModelError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {fetchModelError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAiConfigModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Save AI Integrations
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: AI Generate Test Cases from Jira Story + Existing Suite Context */}
      <Modal
        open={Boolean(aiGenStory)}
        onClose={() => setAiGenStory(null)}
        title={`AI Generate Test Cases — ${aiGenStory?.storyKey}`}
        subtitle={aiGenStory?.title}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">AI Provider</label>
              <select
                value={genProvider}
                onChange={(e) => setGenProvider(e.target.value as AiProviderId)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="gemini">
                  Google Gemini {aiConfig?.gemini?.hasKey ? `(${aiConfig.gemini.model})` : '(Key not set)'}
                </option>
                <option value="claude">
                  Anthropic Claude {aiConfig?.claude?.hasKey ? `(${aiConfig.claude.model})` : '(Key not set)'}
                </option>
                <option value="copilot">
                  GitHub Copilot {aiConfig?.copilot?.hasKey ? `(${aiConfig.copilot.model})` : '(Key not set)'}
                </option>
                <option value="builtin">Built-in Smart Generator (Offline / Instant)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Additional Instructions (optional)</label>
              <input
                type="text"
                value={extraInstructions}
                onChange={(e) => setExtraInstructions(e.target.value)}
                placeholder="e.g., Focus on security & negative edge cases"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Project Knowledge Base Context */}
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Project Knowledge Base Context ({contextKnowledgeIds.size} selected)
              </span>
              {knowledgeDocs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (contextKnowledgeIds.size === knowledgeDocs.length) setContextKnowledgeIds(new Set());
                    else setContextKnowledgeIds(new Set(knowledgeDocs.map((k) => k.id)));
                  }}
                  className="text-[11px] text-indigo-400 hover:underline"
                >
                  {contextKnowledgeIds.size === knowledgeDocs.length ? 'Clear All' : 'Select All'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Feature specs, business rules, and constraints from your project's Knowledge Base.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 max-h-24 overflow-y-auto">
              {knowledgeDocs.map((doc) => {
                const checked = contextKnowledgeIds.has(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      const next = new Set(contextKnowledgeIds);
                      if (next.has(doc.id)) next.delete(doc.id);
                      else next.add(doc.id);
                      setContextKnowledgeIds(next);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                      checked
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    <span>{doc.title}</span>
                    <span className="text-[10px] opacity-75">({doc.category})</span>
                  </button>
                );
              })}
              {knowledgeDocs.length === 0 && (
                <span className="text-xs text-slate-500">
                  No Knowledge Base docs yet — add them in the Knowledge Base tab.
                </span>
              )}
            </div>
          </div>

          {/* Existing Project Test Suites as Context */}
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Existing Project Suites for Context ({contextSuiteIds.size} selected)
              </span>
              <button
                type="button"
                onClick={() => {
                  if (contextSuiteIds.size === suites.length) setContextSuiteIds(new Set());
                  else setContextSuiteIds(new Set(suites.map((s) => s.id)));
                }}
                className="text-[11px] text-indigo-400 hover:underline"
              >
                {contextSuiteIds.size === suites.length ? 'Clear All' : 'Select All'}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Selected suites' existing test cases are sent as context so generated cases match your project's style and avoid duplicates.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 max-h-28 overflow-y-auto">
              {suites.map((s) => {
                const checked = contextSuiteIds.has(s.id);
                const count = testCases.filter((tc) => tc.suiteId === s.id).length;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      const next = new Set(contextSuiteIds);
                      if (next.has(s.id)) next.delete(s.id);
                      else next.add(s.id);
                      setContextSuiteIds(next);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                      checked
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    <span>{s.name}</span>
                    <span className="font-mono text-[10px] opacity-75">({count})</span>
                  </button>
                );
              })}
              {suites.length === 0 && <span className="text-xs text-slate-500">No existing suites in this project yet.</span>}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setAiGenStory(null);
                setShowAiConfigModal(true);
              }}
              className="text-xs text-indigo-400 hover:underline"
            >
              Configure Gemini / Claude / Copilot Keys →
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={async () => {
                if (!aiGenStory) return;
                setGenerating(true);
                setGenError(null);
                try {
                  const res = await api.generateCasesFromJiraStory(aiGenStory.id, {
                    provider: genProvider,
                    contextSuiteIds: Array.from(contextSuiteIds),
                    knowledgeDocIds: Array.from(contextKnowledgeIds),
                    extraInstructions,
                  });
                  setGeneratedCases(res.generatedCases);
                  setSelectedGenIndices(new Set(res.generatedCases.map((_, idx) => idx)));
                } catch (err) {
                  setGenError(err instanceof Error ? err.message : 'Generation failed');
                } finally {
                  setGenerating(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Generating...' : 'Generate Test Cases'}
            </button>
          </div>

          {genError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {genError}
            </div>
          )}

          {generatedCases.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-emerald-300">
                Generated {generatedCases.length} Test Cases ({selectedGenIndices.size} selected to import):
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-xl bg-slate-950/60">
                {generatedCases.map((gc, idx) => {
                  const checked = selectedGenIndices.has(idx);
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        const next = new Set(selectedGenIndices);
                        if (next.has(idx)) next.delete(idx);
                        else next.add(idx);
                        setSelectedGenIndices(next);
                      }}
                      className="p-3 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-800/40 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100">{gc.title}</div>
                          {gc.preconditions && (
                            <div className="text-[11px] text-amber-300/90 mt-0.5">Pre: {gc.preconditions}</div>
                          )}
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {gc.steps?.length || 0} steps • {gc.type || 'Functional'}
                          </div>
                        </div>
                      </div>
                      <PriorityBadge priority={(gc.priority as Priority) || 'High'} />
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAiGenStory(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedGenIndices.size === 0 || !aiGenStory}
                  onClick={async () => {
                    if (!aiGenStory) return;
                    let targetSuiteId = aiGenStory.linkedSuiteId;
                    if (!targetSuiteId) {
                      const createdSuite = await api.createSuiteFromJiraStory(aiGenStory.id, {
                        suiteName: `${aiGenStory.storyKey}: ${aiGenStory.title}`,
                        generateFromAC: false,
                      });
                      targetSuiteId = createdSuite.suite.id;
                    }
                    const itemsToSave = generatedCases
                      .filter((_, i) => selectedGenIndices.has(i))
                      .map((gc) => ({
                        ...gc,
                        jiraStoryKey: aiGenStory.storyKey,
                        tags: Array.from(new Set([...(gc.tags || []), `jira-${aiGenStory.storyKey}`])),
                      }));
                    const res = await api.bulkCreateTestCases({
                      projectId: project.id,
                      suiteId: targetSuiteId,
                      items: itemsToSave,
                    });
                    setAiGenStory(null);
                    await onRefresh();
                    onToast(`Added ${res.count} AI-generated test cases to ${aiGenStory.storyKey} suite`);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  Add {selectedGenIndices.size} Test Cases to Story Suite
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
