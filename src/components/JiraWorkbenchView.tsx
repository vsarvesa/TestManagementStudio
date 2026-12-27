import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  Inbox,
  Clock,
  Plus,
  RefreshCw,
  Trash2,
  ArrowUpRight,
  X,
  ExternalLink,
  Search,
  Settings,
  FileSpreadsheet,
} from 'lucide-react';
import type { JiraConfig, JiraStory, Project, TestCase, TestSuite } from '../types';
import { JiraStatusBadge } from './Badges';
import { api } from '../api';

interface Props {
  project: Project;
  jiraStories: JiraStory[];
  jiraConfig?: JiraConfig;
  suites: TestSuite[];
  testCases: TestCase[];
  queuedIds: string[];
  inProgressIds: string[];
  completedIds: string[];
  onAddToQueue: (storyIds: string[]) => void;
  onStartStory: (storyId: string) => void;
  onMoveToQueue: (storyId: string) => void;
  onRemoveFromWorkbench: (storyId: string) => void;
  onClearCompleted: () => void;
  onOpenGenerate: (story: JiraStory) => void;
  onOpenSuite: (suiteId: string) => void;
  onOpenSettings: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function JiraWorkbenchView({
  project,
  jiraStories,
  jiraConfig,
  suites,
  testCases,
  queuedIds,
  inProgressIds,
  completedIds,
  onAddToQueue,
  onStartStory,
  onMoveToQueue,
  onRemoveFromWorkbench,
  onClearCompleted,
  onOpenGenerate,
  onOpenSuite,
  onOpenSettings,
  onRefresh,
  onToast,
}: Props) {
  const [fetchMode, setFetchMode] = useState<'keys' | 'jql'>('keys');
  const [keysInput, setKeysInput] = useState('');
  const [jqlInput, setJqlInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'pending' | 'inProgress' | 'completed'>('pending');
  const [pickStoryId, setPickStoryId] = useState('');
  const [pushingStoryId, setPushingStoryId] = useState<string | null>(null);

  const storyById = useMemo(() => new Map(jiraStories.map((s) => [s.id, s])), [jiraStories]);

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const inProgressSet = useMemo(() => new Set(inProgressIds), [inProgressIds]);
  const queuedSet = useMemo(() => new Set(queuedIds), [queuedIds]);

  const pendingStories = useMemo(
    () =>
      queuedIds
        .filter((id) => !inProgressSet.has(id) && !completedSet.has(id))
        .map((id) => storyById.get(id))
        .filter((s): s is JiraStory => Boolean(s)),
    [queuedIds, inProgressSet, completedSet, storyById]
  );

  const inProgressStories = useMemo(
    () =>
      inProgressIds
        .filter((id) => !completedSet.has(id))
        .map((id) => storyById.get(id))
        .filter((s): s is JiraStory => Boolean(s)),
    [inProgressIds, completedSet, storyById]
  );

  const completedStories = useMemo(
    () =>
      completedIds
        .map((id) => storyById.get(id))
        .filter((s): s is JiraStory => Boolean(s)),
    [completedIds, storyById]
  );

  const availableToPick = useMemo(
    () => jiraStories.filter((s) => !queuedSet.has(s.id) && !inProgressSet.has(s.id) && !completedSet.has(s.id)),
    [jiraStories, queuedSet, inProgressSet, completedSet]
  );

  const handleFetchSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetchError(null);

    const parsedKeys = keysInput
      .split(/[\s,;]+/)
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean);

    if (fetchMode === 'keys' && parsedKeys.length === 0) {
      setFetchError('Enter at least one Jira story key (e.g. ECOM-204, ECOM-208).');
      return;
    }
    if (fetchMode === 'jql' && !jqlInput.trim()) {
      setFetchError('Enter a JQL query to fetch matching stories.');
      return;
    }

    setFetching(true);
    try {
      const res = await api.fetchSelectedJiraStories({
        projectId: project.id,
        ...(fetchMode === 'keys' ? { storyKeys: parsedKeys } : { jql: jqlInput.trim() }),
      });
      await onRefresh();
      if (res.stories.length > 0) {
        onAddToQueue(res.stories.map((s) => s.id));
        setKeysInput('');
        setActiveTab('pending');
        onToast(`Fetched ${res.fetchedCount} stor${res.fetchedCount === 1 ? 'y' : 'ies'} into Workbench`);
      } else {
        setFetchError('No matching Jira stories found.');
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch Jira stories.');
    } finally {
      setFetching(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Targeted Fetch Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Fetch Specific Jira Stories (Focused Queue)
            </h3>
            <p className="text-xs text-slate-400">
              Pull only the 1–5 stories you are working on now. Stories move to Completed automatically once test cases are generated.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setFetchMode('keys')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                fetchMode === 'keys' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              By Story Keys
            </button>
            <button
              type="button"
              onClick={() => setFetchMode('jql')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                fetchMode === 'jql' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              By JQL
            </button>
          </div>
        </div>

        <form onSubmit={handleFetchSelected} className="flex flex-wrap items-center gap-2">
          {fetchMode === 'keys' ? (
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keysInput}
                onChange={(e) => setKeysInput(e.target.value)}
                placeholder={`Enter Jira keys (e.g., ${project.key}-101, ${project.key}-104)`}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          ) : (
            <input
              type="text"
              value={jqlInput}
              onChange={(e) => setJqlInput(e.target.value)}
              placeholder={`e.g., project = ${jiraConfig?.defaultProjectKey || project.key} AND sprint in openSprints()`}
              className="flex-1 min-w-[240px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          )}

          <button
            type="submit"
            disabled={fetching}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fetching ? 'animate-spin' : ''}`} />
            {fetching ? 'Fetching...' : 'Fetch & Queue'}
          </button>

          {!jiraConfig?.hasToken && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              <Settings className="w-3.5 h-3.5" />
              Configure Jira
            </button>
          )}
        </form>

        {availableToPick.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/60">
            <span className="text-[11px] text-slate-400">Or pick from already-synced stories:</span>
            <select
              value={pickStoryId}
              onChange={(e) => setPickStoryId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 max-w-md"
            >
              <option value="">-- Select a story to add to queue --</option>
              {availableToPick.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.storyKey} — {s.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!pickStoryId}
              onClick={() => {
                if (!pickStoryId) return;
                onAddToQueue([pickStoryId]);
                setPickStoryId('');
                setActiveTab('pending');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to Queue
            </button>
          </div>
        )}

        {fetchError && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {fetchError}
          </div>
        )}
      </div>

      {/* Inbox-Zero Split Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === 'pending'
                ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-200'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            To Generate
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 font-mono text-[11px]">
              {pendingStories.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inProgress')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === 'inProgress'
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            In Progress
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 font-mono text-[11px]">
              {inProgressStories.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              activeTab === 'completed'
                ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-200'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Completed
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 font-mono text-[11px]">
              {completedStories.length}
            </span>
          </button>
        </div>

        {activeTab === 'completed' && completedStories.length > 0 && (
          <button
            type="button"
            onClick={onClearCompleted}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
            title="Clear completed items from this workbench view (stories and generated suites remain saved)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Completed
          </button>
        )}
      </div>

      {/* Tab Content */}
      {activeTab === 'pending' ? (
        pendingStories.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
            <div className="text-sm font-semibold text-slate-200">Workbench Queue is Clear</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Fetch specific Jira story keys above or pick a synced story to start generating test cases without clutter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pendingStories.map((story) => (
              <div
                key={story.id}
                className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/25">
                        {story.storyKey}
                      </span>
                      <JiraStatusBadge status={story.jiraStatus} />
                      <span className="text-[11px] text-slate-500">
                        {story.acceptanceCriteria.length} AC • {story.comments?.length || 0} comments
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {story.jiraUrl && (
                        <a
                          href={story.jiraUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 text-slate-400 hover:text-blue-300"
                          title="Open in Jira"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveFromWorkbench(story.id)}
                        className="p-1 text-slate-500 hover:text-rose-400"
                        title="Remove from workbench"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <h4 className="text-sm font-semibold text-slate-100">{story.title}</h4>
                  {story.description && (
                    <p className="text-xs text-slate-400 line-clamp-2">{story.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => {
                      onStartStory(story.id);
                      onOpenGenerate(story);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate Test Cases
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : activeTab === 'inProgress' ? (
        inProgressStories.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center text-xs text-slate-400">
            No stories currently in progress. Stories move here automatically when you start generating test cases for them.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {inProgressStories.map((story) => (
              <div
                key={story.id}
                className="p-4 rounded-2xl bg-slate-900/70 border border-amber-500/30 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/25">
                        {story.storyKey}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <Clock className="w-2.5 h-2.5" />
                        In Progress
                      </span>
                      <JiraStatusBadge status={story.jiraStatus} />
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveFromWorkbench(story.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
                      title="Remove from workbench"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h4 className="text-sm font-semibold text-slate-100">{story.title}</h4>
                  {story.description && (
                    <p className="text-xs text-slate-400 line-clamp-2">{story.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => onMoveToQueue(story.id)}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                  >
                    Move back to To Generate
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenGenerate(story)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Continue Generating
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : completedStories.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center text-xs text-slate-400">
          No completed stories in this workbench yet. Once you generate test cases for a queued story, it will appear here.
        </div>
      ) : (
        <div className="space-y-2.5">
          {completedStories.map((story) => {
            const linkedSuite = story.linkedSuiteId ? suites.find((s) => s.id === story.linkedSuiteId) : null;
            const caseCount = linkedSuite
              ? testCases.filter((tc) => tc.suiteId === linkedSuite.id).length
              : testCases.filter((tc) => tc.jiraStoryKey === story.storyKey).length;

            return (
              <div
                key={story.id}
                className="px-4 py-3 rounded-xl bg-slate-900/60 border border-emerald-500/20 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-mono text-xs font-semibold text-blue-300">{story.storyKey}</span>
                  <span className="text-xs font-medium text-slate-200 truncate">{story.title}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                    {caseCount} case{caseCount === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {linkedSuite && (
                    <button
                      type="button"
                      onClick={() => onOpenSuite(linkedSuite.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 text-xs font-medium"
                    >
                      Open Suite
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {caseCount > 0 && (
                    <button
                      type="button"
                      disabled={pushingStoryId === story.id}
                      onClick={async () => {
                        if (!jiraConfig?.hasToken) {
                          onOpenSettings();
                          return;
                        }
                        setPushingStoryId(story.id);
                        try {
                          const res = await api.pushTestCasesToJiraExcel({
                            projectId: project.id,
                            issueKey: story.storyKey,
                            ...(linkedSuite
                              ? { suiteId: linkedSuite.id }
                              : {
                                  testCaseIds: testCases
                                    .filter((tc) => tc.jiraStoryKey === story.storyKey)
                                    .map((tc) => tc.id),
                                }),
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
                      title={`Attach Excel workbook to ${story.storyKey}`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      {pushingStoryId === story.id ? 'Pushing...' : 'Push Excel'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onMoveToQueue(story.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                    title="Move back to To Generate"
                  >
                    → To Generate
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartStory(story.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-medium"
                    title="Move to In Progress"
                  >
                    → In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartStory(story.id);
                      onOpenGenerate(story);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFromWorkbench(story.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                    title="Dismiss from completed list"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
