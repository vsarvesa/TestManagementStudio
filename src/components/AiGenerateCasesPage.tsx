import React, { useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  CheckSquare,
  Square,
  Flag,
  Folder,
  CheckCircle2,
  Bot,
  RefreshCw,
} from 'lucide-react';
import type {
  AiIntegrationsConfig,
  AiProviderId,
  JiraStory,
  KnowledgeDoc,
  Priority,
  Project,
  TestCase,
  TestSuite,
} from '../types';
import { JiraStatusBadge, PriorityBadge } from './Badges';
import { api } from '../api';

interface Props {
  project: Project;
  story: JiraStory;
  aiConfig?: AiIntegrationsConfig;
  suites: TestSuite[];
  testCases: TestCase[];
  knowledgeDocs: KnowledgeDoc[];
  onBack: () => void;
  onOpenAiSettings: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AiGenerateCasesPage({
  project,
  story,
  aiConfig,
  suites,
  testCases,
  knowledgeDocs,
  onBack,
  onOpenAiSettings,
  onRefresh,
  onToast,
}: Props) {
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
            : preferred === 'local'
              ? true
              : false;

  const [step, setStep] = useState<'context' | 'review'>('context');
  const [genProvider, setGenProvider] = useState<AiProviderId>(hasPreferredKey ? preferred : 'builtin');
  const [contextCaseIds, setContextCaseIds] = useState<Set<string>>(new Set());
  const [caseRefSearch, setCaseRefSearch] = useState('');
  const [contextKnowledgeIds, setContextKnowledgeIds] = useState<Set<string>>(
    () => new Set(knowledgeDocs.map((k) => k.id))
  );
  const [extraInstructions, setExtraInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [generatedCases, setGeneratedCases] = useState<Array<Partial<TestCase> & { title: string }>>([]);
  const [usedModelInfo, setUsedModelInfo] = useState<{ provider: string; model: string } | null>(null);
  const [selectedGenIndices, setSelectedGenIndices] = useState<Set<number>>(new Set());

  const activeModelName =
    genProvider === 'gemini'
      ? aiConfig?.gemini?.model || 'gemini-2.5-flash'
      : genProvider === 'claude'
        ? aiConfig?.claude?.model || 'claude-3-5-sonnet-latest'
        : genProvider === 'openai'
          ? aiConfig?.openai?.model || 'gpt-4o'
          : genProvider === 'copilot'
            ? aiConfig?.copilot?.model || 'gpt-4o'
            : genProvider === 'local'
              ? aiConfig?.local?.model || 'llama3.2'
              : 'built-in-template';
  const [activeGenIndex, setActiveGenIndex] = useState<number>(0);

  // Quick Knowledge Base update/add
  const [showQuickKb, setShowQuickKb] = useState(false);
  const [quickKbMode, setQuickKbMode] = useState<'append' | 'new'>(knowledgeDocs.length > 0 ? 'append' : 'new');
  const [quickKbTargetId, setQuickKbTargetId] = useState(knowledgeDocs[0]?.id || '');
  const [quickKbFolder, setQuickKbFolder] = useState('General');
  const [quickKbTitle, setQuickKbTitle] = useState('');
  const [quickKbContent, setQuickKbContent] = useState('');

  const handleGenerate = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await api.generateCasesFromJiraStory(story.id, {
        provider: genProvider,
        contextSuiteIds: [],
        contextTestCaseIds: Array.from(contextCaseIds),
        knowledgeDocIds: Array.from(contextKnowledgeIds),
        extraInstructions,
      });
      setGeneratedCases(res.generatedCases);
      setUsedModelInfo({ provider: res.provider, model: res.model });
      setSelectedGenIndices(new Set(res.generatedCases.map((_, idx) => idx)));
      setActiveGenIndex(0);
      setStep('review');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleImportSelected = async () => {
    let targetSuiteId = story.linkedSuiteId;
    if (!targetSuiteId) {
      const createdSuite = await api.createSuiteFromJiraStory(story.id, {
        suiteName: `${story.storyKey}: ${story.title}`,
        generateFromAC: false,
      });
      targetSuiteId = createdSuite.suite.id;
    }
    const itemsToSave = generatedCases
      .filter((_, i) => selectedGenIndices.has(i))
      .map((gc) => ({
        ...gc,
        jiraStoryKey: story.storyKey,
        tags: Array.from(new Set([...(gc.tags || []), `jira-${story.storyKey}`])),
      }));
    const res = await api.bulkCreateTestCases({
      projectId: project.id,
      suiteId: targetSuiteId,
      items: itemsToSave,
    });
    await onRefresh();
    onToast(`Added ${res.count} AI-generated test cases to ${story.storyKey} suite`);
    onBack();
  };

  const activeCase = generatedCases[activeGenIndex] || null;

  return (
    <div className="h-full flex flex-col bg-slate-900/70 border border-slate-800/80 rounded-2xl overflow-hidden">
      {/* Top Navigation Header */}
      <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={step === 'review' ? () => setStep('context') : onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-xs font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {step === 'review' ? 'Edit Context' : 'Back to Jira Stories'}
          </button>

          <div className="text-xs text-slate-400 truncate">
            <span className="font-mono font-semibold text-blue-400">{story.storyKey}</span>
            <span className="mx-1.5 text-slate-600">•</span>
            <span className="text-slate-200 font-medium">
              {step === 'context' ? 'Step 1 of 2: Select Context' : 'Step 2 of 2: Review & Import'}
            </span>
            {step === 'review' && usedModelInfo && (
              <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 font-mono text-[11px] text-indigo-300">
                <Bot className="w-3 h-3" />
                {usedModelInfo.provider} / {usedModelInfo.model}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {step === 'context' ? (
            <>
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
              >
                <Bot className="w-3.5 h-3.5" />
                AI Keys
              </button>
              {generatedCases.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStep('review')}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-medium"
                >
                  View Generated ({generatedCases.length})
                </button>
              )}
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generating ? 'Generating...' : 'Generate Test Cases'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                {generating ? 'Regenerating...' : 'Regenerate'}
              </button>
              <button
                type="button"
                disabled={selectedGenIndices.size === 0}
                onClick={handleImportSelected}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold shadow-sm"
              >
                Add {selectedGenIndices.size} Test Cases to Suite
              </button>
            </>
          )}
        </div>
      </div>

      {/* STEP 1: CONTEXT & CONFIGURATION */}
      {step === 'context' ? (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Compact Story Summary */}
            <div className="p-4 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  {story.storyKey}
                </span>
                <JiraStatusBadge status={story.jiraStatus} />
                <h2 className="text-sm font-semibold text-slate-100">{story.title}</h2>
              </div>
              {story.description && <p className="text-xs text-slate-400 leading-relaxed">{story.description}</p>}
              {story.acceptanceCriteria.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {story.acceptanceCriteria.map((ac, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      {ac}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {genError && (
              <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                {genError}
              </div>
            )}

            {/* Provider & Instructions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">AI Provider</label>
                  <span className="text-[11px] font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2 py-0.5 rounded-md">
                    Model: {activeModelName}
                  </span>
                </div>
                <select
                  value={genProvider}
                  onChange={(e) => setGenProvider(e.target.value as AiProviderId)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="gemini">
                    Google Gemini {aiConfig?.gemini?.hasKey ? `(${aiConfig.gemini.model})` : '(Key not set)'}
                  </option>
                  <option value="claude">
                    Anthropic Claude {aiConfig?.claude?.hasKey ? `(${aiConfig.claude.model})` : '(Key not set)'}
                  </option>
                  <option value="openai">
                    OpenAI {aiConfig?.openai?.hasKey ? `(${aiConfig.openai.model})` : '(Key not set)'}
                  </option>
                  <option value="copilot">
                    GitHub Copilot {aiConfig?.copilot?.hasKey ? `(${aiConfig.copilot.model})` : '(Key not set)'}
                  </option>
                  <option value="local">
                    Local LLM — Ollama / LM Studio ({aiConfig?.local?.model || 'llama3.2'})
                  </option>
                  <option value="builtin">Built-in Smart Generator (Template / No LLM)</option>
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">Additional Instructions (optional)</label>
                  {extraInstructions && (
                    <button
                      type="button"
                      onClick={() => setExtraInstructions('')}
                      className="text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={extraInstructions}
                  onChange={(e) => setExtraInstructions(e.target.value)}
                  placeholder="Click a prompt hint below or write custom instructions..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    {
                      label: 'Edge & Negative Cases',
                      prompt:
                        'Focus on boundary values, invalid inputs, empty states, and graceful error handling with clear validation messages.',
                    },
                    {
                      label: 'Security & Permissions',
                      prompt:
                        'Include role-based access control, unauthorized access attempts, session expiry, and input sanitization test cases.',
                    },
                    {
                      label: 'E2E & Regression',
                      prompt:
                        'Generate end-to-end happy paths plus regression checks ensuring adjacent features in the Knowledge Base are unaffected.',
                    },
                    {
                      label: 'API & Data Integrity',
                      prompt:
                        'Verify API response handling, duplicate submission prevention, state persistence across reloads, and concurrency edge cases.',
                    },
                    {
                      label: 'UI / UX & Mobile',
                      prompt:
                        'Cover loading/disabled button states, form state preservation on errors, mobile responsiveness, and keyboard accessibility.',
                    },
                  ].map((hint) => (
                    <button
                      key={hint.label}
                      type="button"
                      title={hint.prompt}
                      onClick={() =>
                        setExtraInstructions((prev) =>
                          prev.trim()
                            ? prev.includes(hint.prompt)
                              ? prev
                              : `${prev.trim()} ${hint.prompt}`
                            : hint.prompt
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-indigo-500/15 border border-slate-800 hover:border-indigo-500/35 text-[11px] text-slate-300 hover:text-indigo-200 transition-colors"
                    >
                      + {hint.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Part 1: Application Knowledge Base */}
            <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-emerald-300">
                    1. Application Knowledge Base ({contextKnowledgeIds.size} skills selected)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Select Knowledge Skill Sets (folders) so AI knows your application&apos;s features, rules, and constraints.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickKb((prev) => !prev);
                      setQuickKbMode(knowledgeDocs.length > 0 ? 'append' : 'new');
                      setQuickKbTargetId(knowledgeDocs[0]?.id || '');
                    }}
                    className="text-xs text-emerald-400 hover:underline font-medium"
                  >
                    {showQuickKb ? 'Close' : '+ Update / Add'}
                  </button>
                  {knowledgeDocs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (contextKnowledgeIds.size === knowledgeDocs.length) setContextKnowledgeIds(new Set());
                        else setContextKnowledgeIds(new Set(knowledgeDocs.map((k) => k.id)));
                      }}
                      className="text-xs text-indigo-400 hover:underline"
                    >
                      {contextKnowledgeIds.size === knowledgeDocs.length ? 'Clear All' : 'Select All'}
                    </button>
                  )}
                </div>
              </div>

              {showQuickKb && (
                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-emerald-500/30 space-y-2.5">
                  {knowledgeDocs.length > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setQuickKbMode('append')}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          quickKbMode === 'append' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        Append to Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickKbMode('new')}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          quickKbMode === 'new' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        Create New Skill
                      </button>
                    </div>
                  )}

                  {quickKbMode === 'append' && knowledgeDocs.length > 0 ? (
                    <>
                      <select
                        value={quickKbTargetId || knowledgeDocs[0]?.id || ''}
                        onChange={(e) => setQuickKbTargetId(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      >
                        {knowledgeDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.folder ? `${d.folder} / ${d.title}` : d.title}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={quickKbContent}
                        onChange={(e) => setQuickKbContent(e.target.value)}
                        placeholder="Add extra rules, edge cases, or feature notes..."
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!quickKbContent.trim()}
                          onClick={async () => {
                            const targetId = quickKbTargetId || knowledgeDocs[0]?.id;
                            const targetDoc = knowledgeDocs.find((d) => d.id === targetId);
                            if (!targetDoc) return;
                            const merged = targetDoc.content
                              ? `${targetDoc.content}\n${quickKbContent.trim()}`
                              : quickKbContent.trim();
                            await api.updateKnowledgeDoc(targetDoc.id, { content: merged });
                            setQuickKbContent('');
                            setShowQuickKb(false);
                            setContextKnowledgeIds((prev) => new Set([...prev, targetDoc.id]));
                            await onRefresh();
                            onToast(`Updated "${targetDoc.title}" with new context`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
                        >
                          Append &amp; Select
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={quickKbFolder}
                          onChange={(e) => setQuickKbFolder(e.target.value)}
                          placeholder="Folder (e.g., Payments)"
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          value={quickKbTitle}
                          onChange={(e) => setQuickKbTitle(e.target.value)}
                          placeholder="Skill title"
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={quickKbContent}
                        onChange={(e) => setQuickKbContent(e.target.value)}
                        placeholder="Describe feature behavior, business rules, or constraints..."
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!quickKbTitle.trim()}
                          onClick={async () => {
                            const created = await api.createKnowledgeDoc({
                              projectId: project.id,
                              folder: quickKbFolder.trim() || 'General',
                              title: quickKbTitle.trim(),
                              category: 'Feature Spec',
                              content: quickKbContent.trim(),
                            });
                            setQuickKbTitle('');
                            setQuickKbContent('');
                            setShowQuickKb(false);
                            setContextKnowledgeIds((prev) => new Set([...prev, created.id]));
                            await onRefresh();
                            onToast(`Added "${created.title}" to Knowledge Base`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
                        >
                          Save &amp; Select
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {(() => {
                  const byFolder = new Map<string, KnowledgeDoc[]>();
                  knowledgeDocs.forEach((doc) => {
                    const f = doc.folder?.trim() || 'General';
                    if (!byFolder.has(f)) byFolder.set(f, []);
                    byFolder.get(f)!.push(doc);
                  });
                  if (byFolder.size === 0) {
                    return (
                      <div className="col-span-full text-xs text-slate-500 py-3">
                        No Knowledge Base skills yet — click &quot;+ Update / Add&quot; or open the Knowledge Base tab.
                      </div>
                    );
                  }
                  return Array.from(byFolder.entries()).map(([folderName, docsInFolder]) => {
                    const allSelected = docsInFolder.every((d) => contextKnowledgeIds.has(d.id));
                    return (
                      <div key={folderName} className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = new Set(contextKnowledgeIds);
                            if (allSelected) docsInFolder.forEach((d) => next.delete(d.id));
                            else docsInFolder.forEach((d) => next.add(d.id));
                            setContextKnowledgeIds(next);
                          }}
                          className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-emerald-300"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {allSelected ? (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="truncate">{folderName}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {docsInFolder.filter((d) => contextKnowledgeIds.has(d.id)).length}/{docsInFolder.length}
                          </span>
                        </button>
                        <div className="flex flex-wrap gap-1.5 pl-5">
                          {docsInFolder.map((doc) => {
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
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                                  checked
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                    : 'bg-slate-950 border-slate-800 text-slate-400'
                                }`}
                              >
                                {checked ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3" />}
                                <span>{doc.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Part 2: Reference Test Cases */}
            <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-indigo-300">
                    2. Reference Test Cases ({contextCaseIds.size} selected)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Pick only the specific test cases (or toggle a suite) you want AI to reference for structure &amp; navigation.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={caseRefSearch}
                    onChange={(e) => setCaseRefSearch(e.target.value)}
                    placeholder="Filter by TC key or title..."
                    className="w-56 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  {testCases.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (contextCaseIds.size === testCases.length) setContextCaseIds(new Set());
                        else setContextCaseIds(new Set(testCases.map((tc) => tc.id)));
                      }}
                      className="text-xs text-indigo-400 hover:underline shrink-0"
                    >
                      {contextCaseIds.size === testCases.length ? 'Clear All' : 'Select All'}
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-1">
                {suites.map((s) => {
                  const suiteCases = testCases.filter((tc) => {
                    if (tc.suiteId !== s.id) return false;
                    if (!caseRefSearch.trim()) return true;
                    const q = caseRefSearch.toLowerCase();
                    return tc.caseKey.toLowerCase().includes(q) || tc.title.toLowerCase().includes(q);
                  });
                  if (suiteCases.length === 0) return null;
                  const allChecked = suiteCases.every((tc) => contextCaseIds.has(tc.id));
                  const selectedInSuite = suiteCases.filter((tc) => contextCaseIds.has(tc.id)).length;

                  return (
                    <div key={s.id} className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = new Set(contextCaseIds);
                          if (allChecked) suiteCases.forEach((tc) => next.delete(tc.id));
                          else suiteCases.forEach((tc) => next.add(tc.id));
                          setContextCaseIds(next);
                        }}
                        className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-indigo-300"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {allChecked ? (
                            <CheckSquare className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">{s.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {selectedInSuite}/{suiteCases.length}
                        </span>
                      </button>

                      <div className="flex flex-wrap gap-1.5 pl-5">
                        {suiteCases.map((tc) => {
                          const checked = contextCaseIds.has(tc.id);
                          return (
                            <button
                              key={tc.id}
                              type="button"
                              onClick={() => {
                                const next = new Set(contextCaseIds);
                                if (next.has(tc.id)) next.delete(tc.id);
                                else next.add(tc.id);
                                setContextCaseIds(next);
                              }}
                              title={tc.title}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                                checked
                                  ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                                  : 'bg-slate-950 border-slate-800 text-slate-400'
                              }`}
                            >
                              {checked ? <CheckSquare className="w-3 h-3 shrink-0" /> : <Square className="w-3 h-3 shrink-0" />}
                              <span className="font-mono text-[10px] shrink-0">{tc.caseKey}</span>
                              <span>{tc.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {suites.length === 0 && (
                  <div className="text-xs text-slate-500 py-3">No existing suites in this project yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* STEP 2: FULL-HEIGHT MASTER-DETAIL REVIEW & IMPORT */
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Generated Cases List */}
          <div className="lg:col-span-5 divide-y divide-slate-800/60 border-b lg:border-b-0 lg:border-r border-slate-800 overflow-y-auto">
            {generatedCases.map((gc, idx) => {
              const checked = selectedGenIndices.has(idx);
              const isActive = activeGenIndex === idx;
              return (
                <div
                  key={idx}
                  onClick={() => setActiveGenIndex(idx)}
                  className={`p-4 flex items-start justify-between gap-2.5 cursor-pointer text-xs transition-colors ${
                    isActive ? 'bg-indigo-500/15' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = new Set(selectedGenIndices);
                        if (next.has(idx)) next.delete(idx);
                        else next.add(idx);
                        setSelectedGenIndices(next);
                      }}
                      className="mt-0.5 shrink-0"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-indigo-400" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-100 leading-snug">{gc.title}</div>
                      <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-400">
                        <span>{gc.steps?.length || 0} steps</span>
                        <span>•</span>
                        <span>{gc.type || 'Functional'}</span>
                        {gc.needsExtension && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <Flag className="w-2.5 h-2.5" />
                            Extend
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <PriorityBadge priority={(gc.priority as Priority) || 'High'} />
                </div>
              );
            })}
          </div>

          {/* Right: Detailed Steps & Extension Marker */}
          <div className="lg:col-span-7 p-6 space-y-5 overflow-y-auto bg-slate-950/30">
            {activeCase && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-100">{activeCase.title}</h2>
                  <PriorityBadge priority={(activeCase.priority as Priority) || 'High'} />
                </div>

                {activeCase.description && (
                  <p className="text-xs text-slate-300 leading-relaxed">{activeCase.description}</p>
                )}

                {activeCase.preconditions && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                    <span className="font-semibold">Preconditions: </span>
                    {activeCase.preconditions}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Steps ({activeCase.steps?.length || 0})
                  </div>
                  {(activeCase.steps || []).map((st, sIdx) => (
                    <div
                      key={st.id || sIdx}
                      className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-1 text-xs"
                    >
                      <div className="text-slate-200">
                        <span className="font-mono text-indigo-400 mr-1.5">{sIdx + 1}.</span>
                        {st.action}
                      </div>
                      {st.expected && (
                        <div className="text-emerald-400/90 pl-4">Expected: {st.expected}</div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-slate-800/80 space-y-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeCase.needsExtension)}
                      onChange={(e) => {
                        const next = [...generatedCases];
                        next[activeGenIndex] = { ...next[activeGenIndex], needsExtension: e.target.checked };
                        setGeneratedCases(next);
                      }}
                      className="accent-amber-500"
                    />
                    <Flag className="w-3.5 h-3.5" />
                    Flag to extend manually later
                  </label>
                  <input
                    type="text"
                    value={activeCase.reviewComment || ''}
                    onChange={(e) => {
                      const next = [...generatedCases];
                      next[activeGenIndex] = {
                        ...next[activeGenIndex],
                        reviewComment: e.target.value,
                        needsExtension: e.target.value.trim() ? true : next[activeGenIndex].needsExtension,
                      };
                      setGeneratedCases(next);
                    }}
                    placeholder="Add a marker/comment (e.g., Add negative edge-case step manually later)..."
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
