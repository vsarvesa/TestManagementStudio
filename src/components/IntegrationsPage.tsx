import React, { useEffect, useState } from 'react';
import {
  Settings,
  Link2,
  Bot,
  KeyRound,
  Eye,
  EyeOff,
  ExternalLink,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type { AiIntegrationsConfig, AiProviderId, JiraConfig, Project } from '../types';
import { api } from '../api';

interface Props {
  project: Project;
  jiraConfig?: JiraConfig;
  aiConfig?: AiIntegrationsConfig;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const DEFAULT_MODELS: Record<'gemini' | 'claude' | 'openai' | 'copilot', Array<{ id: string; name: string }>> = {
  gemini: [
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
  ],
  claude: [
    { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet' },
    { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku' },
  ],
  openai: [
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'gpt-4.1', name: 'GPT-4.1' },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
    { id: 'o3-mini', name: 'o3-mini' },
  ],
  copilot: [
    { id: 'gpt-4o', name: 'GPT-4o (GitHub Models)' },
    { id: 'gpt-4.1', name: 'GPT-4.1 (GitHub Models)' },
    { id: 'o3-mini', name: 'o3-mini (GitHub Models)' },
    { id: 'Meta-Llama-3.1-70B-Instruct', name: 'Llama 3.1 70B Instruct' },
  ],
};

export function IntegrationsPage({ project, jiraConfig, aiConfig, onRefresh, onToast }: Props) {
  // Jira Form
  const [jiraForm, setJiraForm] = useState({
    baseUrl: jiraConfig?.baseUrl || '',
    email: jiraConfig?.email || '',
    apiToken: jiraConfig?.apiTokenMasked || '',
    defaultProjectKey: jiraConfig?.defaultProjectKey || project.key,
    acceptanceCriteriaFieldId: jiraConfig?.acceptanceCriteriaFieldId || '',
  });
  const [showJiraToken, setShowJiraToken] = useState(false);
  const [jiraTestResult, setJiraTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [jiraFields, setJiraFields] = useState<Array<{ id: string; name: string; custom?: boolean }>>([]);
  const [fetchingJiraFields, setFetchingJiraFields] = useState(false);

  useEffect(() => {
    setJiraForm({
      baseUrl: jiraConfig?.baseUrl || '',
      email: jiraConfig?.email || '',
      apiToken: jiraConfig?.apiTokenMasked || '',
      defaultProjectKey: jiraConfig?.defaultProjectKey || project.key,
      acceptanceCriteriaFieldId: jiraConfig?.acceptanceCriteriaFieldId || '',
    });
    setJiraTestResult(null);
    setJiraFields([]);
  }, [project.id, jiraConfig]);

  // AI Form
  const [aiForm, setAiForm] = useState({
    defaultProvider: (aiConfig?.defaultProvider || 'gemini') as AiProviderId,
    geminiModel: aiConfig?.gemini?.model || 'gemini-2.5-flash',
    geminiKey: aiConfig?.gemini?.apiKeyMasked || '',
    claudeModel: aiConfig?.claude?.model || 'claude-3-5-sonnet-latest',
    claudeKey: aiConfig?.claude?.apiKeyMasked || '',
    openaiModel: aiConfig?.openai?.model || 'gpt-4o',
    openaiKey: aiConfig?.openai?.apiKeyMasked || '',
    copilotModel: aiConfig?.copilot?.model || 'gpt-4o',
    copilotKey: aiConfig?.copilot?.apiKeyMasked || '',
    mscopilotUrl: aiConfig?.mscopilot?.baseUrl || '',
    mscopilotModel: aiConfig?.mscopilot?.model || 'gpt-4o',
    mscopilotKey: aiConfig?.mscopilot?.apiKeyMasked || '',
    amazonqRegion: aiConfig?.amazonq?.region || 'us-east-1',
    amazonqUrl: aiConfig?.amazonq?.baseUrl || '',
    amazonqModel: aiConfig?.amazonq?.model || 'amazon.nova-pro-v1:0',
    amazonqKey: aiConfig?.amazonq?.apiKeyMasked || '',
    localUrl: aiConfig?.local?.baseUrl || 'http://127.0.0.1:11434',
    localModel: aiConfig?.local?.model || 'llama3.2',
  });
  const [showAiKeys, setShowAiKeys] = useState<Record<string, boolean>>({});
  const [fetchedModels, setFetchedModels] = useState<Record<string, Array<{ id: string; name: string }>>>({});
  const [fetchingProvider, setFetchingProvider] = useState<string | null>(null);
  const [fetchModelError, setFetchModelError] = useState<string | null>(null);

  useEffect(() => {
    setAiForm({
      defaultProvider: (aiConfig?.defaultProvider || 'gemini') as AiProviderId,
      geminiModel: aiConfig?.gemini?.model || 'gemini-2.5-flash',
      geminiKey: aiConfig?.gemini?.apiKeyMasked || '',
      claudeModel: aiConfig?.claude?.model || 'claude-3-5-sonnet-latest',
      claudeKey: aiConfig?.claude?.apiKeyMasked || '',
      openaiModel: aiConfig?.openai?.model || 'gpt-4o',
      openaiKey: aiConfig?.openai?.apiKeyMasked || '',
      copilotModel: aiConfig?.copilot?.model || 'gpt-4o',
      copilotKey: aiConfig?.copilot?.apiKeyMasked || '',
      mscopilotUrl: aiConfig?.mscopilot?.baseUrl || '',
      mscopilotModel: aiConfig?.mscopilot?.model || 'gpt-4o',
      mscopilotKey: aiConfig?.mscopilot?.apiKeyMasked || '',
      amazonqRegion: aiConfig?.amazonq?.region || 'us-east-1',
      amazonqUrl: aiConfig?.amazonq?.baseUrl || '',
      amazonqModel: aiConfig?.amazonq?.model || 'amazon.nova-pro-v1:0',
      amazonqKey: aiConfig?.amazonq?.apiKeyMasked || '',
      localUrl: aiConfig?.local?.baseUrl || 'http://127.0.0.1:11434',
      localModel: aiConfig?.local?.model || 'llama3.2',
    });

    // Auto-fetch live valid models for any provider that already has a saved API key
    (['gemini', 'claude', 'openai', 'copilot'] as const).forEach((prov) => {
      if (aiConfig?.[prov]?.hasKey) {
        api
          .fetchAiModels({ provider: prov })
          .then((res) => {
            if (res.models.length > 0) {
              setFetchedModels((prev) => ({ ...prev, [prov]: res.models }));
            }
          })
          .catch(() => {
            // ignore background refresh error
          });
      }
    });
  }, [aiConfig]);

  const aiProviders = [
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
      tokenLink: 'https://aistudio.google.com/apikey',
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
      tokenLink: 'https://console.anthropic.com/',
    },
    {
      id: 'openai' as const,
      title: 'OpenAI',
      hasKey: aiConfig?.openai?.hasKey,
      masked: aiConfig?.openai?.apiKeyMasked,
      modelVal: aiForm.openaiModel,
      onModelChange: (v: string) => setAiForm({ ...aiForm, openaiModel: v }),
      keyVal: aiForm.openaiKey,
      onKeyChange: (v: string) => setAiForm({ ...aiForm, openaiKey: v }),
      placeholderKey: 'sk-... (OpenAI API Key)',
      tokenLink: 'https://platform.openai.com/api-keys',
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
      tokenLink: 'https://github.com/settings/tokens',
    },
  ];

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-6">
      {/* Page Header */}
      <div className="px-6 py-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-indigo-400">
            <Settings className="w-4 h-4" />
            Integrations &amp; Settings
          </div>
          <h1 className="text-xl font-semibold text-slate-100 mt-1">
            Jira &amp; AI Provider Configuration
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            All API keys and tokens are encrypted at rest with AES-256-GCM in your local studio workspace.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          Encrypted at Rest (AES-256-GCM)
        </div>
      </div>

      {/* Section 1: Per-Project Jira Configuration */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await api.saveJiraConfig({ projectId: project.id, ...jiraForm });
          await onRefresh();
          onToast(`Saved Jira settings for ${project.name}`);
        }}
        className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-400" />
              Jira Integration — {project.name} ({project.key})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Each project stores its own Jira Cloud or Server URL, project key, and API token.
            </p>
          </div>
          {jiraConfig?.hasToken ? (
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              Connected ({jiraConfig.apiTokenMasked})
            </span>
          ) : (
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
              Not Configured
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Jira Base URL *</label>
            <input
              type="url"
              required
              value={jiraForm.baseUrl}
              onChange={(e) => setJiraForm({ ...jiraForm, baseUrl: e.target.value })}
              placeholder="https://your-company.atlassian.net"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Jira Project Key *</label>
            <input
              type="text"
              required
              value={jiraForm.defaultProjectKey}
              onChange={(e) => setJiraForm({ ...jiraForm, defaultProjectKey: e.target.value.toUpperCase() })}
              placeholder="ECOM"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Jira Account Email *</label>
            <input
              type="email"
              required
              value={jiraForm.email}
              onChange={(e) => setJiraForm({ ...jiraForm, email: e.target.value })}
              placeholder="qa-lead@company.com"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                Jira API Token *
              </label>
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
            <div className="relative">
              <input
                type={showJiraToken ? 'text' : 'password'}
                required={!jiraConfig?.hasToken}
                value={jiraForm.apiToken}
                onFocus={() => {
                  if (jiraForm.apiToken.startsWith('••••')) {
                    setJiraForm({ ...jiraForm, apiToken: '' });
                  }
                }}
                onChange={(e) => setJiraForm({ ...jiraForm, apiToken: e.target.value })}
                placeholder={jiraConfig?.hasToken ? 'Enter new token to replace saved token' : 'Paste your Atlassian API token'}
                className="w-full pl-3.5 pr-10 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowJiraToken((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
              >
                {showJiraToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-300">
                Acceptance Criteria Custom Field (Optional)
              </label>
              <button
                type="button"
                disabled={fetchingJiraFields}
                onClick={async () => {
                  setFetchingJiraFields(true);
                  setJiraTestResult(null);
                  try {
                    const res = await api.fetchJiraFields({
                      projectId: project.id,
                      baseUrl: jiraForm.baseUrl,
                      email: jiraForm.email,
                      apiToken: jiraForm.apiToken,
                    });
                    setJiraFields(res.fields || []);
                    onToast(`Fetched ${res.fields?.length || 0} Jira fields`);
                  } catch (err) {
                    setJiraTestResult({
                      ok: false,
                      msg: err instanceof Error ? err.message : 'Failed to fetch Jira fields',
                    });
                  } finally {
                    setFetchingJiraFields(false);
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${fetchingJiraFields ? 'animate-spin' : ''}`} />
                {fetchingJiraFields ? 'Fetching fields...' : 'Fetch Jira Fields'}
              </button>
            </div>
            {jiraFields.length > 0 ? (
              <select
                value={jiraForm.acceptanceCriteriaFieldId}
                onChange={(e) => setJiraForm({ ...jiraForm, acceptanceCriteriaFieldId: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="">-- None (skip custom AC extraction) --</option>
                {jiraFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={jiraForm.acceptanceCriteriaFieldId}
                onChange={(e) => setJiraForm({ ...jiraForm, acceptanceCriteriaFieldId: e.target.value.trim() })}
                placeholder="e.g., customfield_10042 (or click Fetch Jira Fields above)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            )}
          </div>
        </div>

        {jiraTestResult && (
          <div
            className={`p-3 rounded-xl text-xs border ${
              jiraTestResult.ok
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            {jiraTestResult.msg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={async () => {
              setJiraTestResult(null);
              try {
                const res = await api.testJiraConfig({ projectId: project.id, ...jiraForm });
                setJiraTestResult({ ok: true, msg: `Connected as ${res.displayName} (${res.emailAddress})` });
              } catch (err) {
                setJiraTestResult({ ok: false, msg: err instanceof Error ? err.message : 'Connection failed' });
              }
            }}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
          >
            Test Connection
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            Save Jira Settings
          </button>
        </div>
      </form>

      {/* Section 2: AI Providers (Gemini, Claude, OpenAI, GitHub Copilot) */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await api.saveAiConfig({
            defaultProvider: aiForm.defaultProvider,
            gemini: { model: aiForm.geminiModel, apiKey: aiForm.geminiKey },
            claude: { model: aiForm.claudeModel, apiKey: aiForm.claudeKey },
            openai: { model: aiForm.openaiModel, apiKey: aiForm.openaiKey },
            copilot: { model: aiForm.copilotModel, apiKey: aiForm.copilotKey },
            mscopilot: {
              baseUrl: aiForm.mscopilotUrl,
              model: aiForm.mscopilotModel,
              apiKey: aiForm.mscopilotKey,
            },
            amazonq: {
              region: aiForm.amazonqRegion,
              baseUrl: aiForm.amazonqUrl,
              model: aiForm.amazonqModel,
              apiKey: aiForm.amazonqKey,
            },
            local: { baseUrl: aiForm.localUrl, model: aiForm.localModel },
          });
          await onRefresh();
          onToast('Saved AI integration settings');
        }}
        className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800/80 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-400" />
              AI Test Case Generation Providers
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure Google Gemini, Anthropic Claude, OpenAI, and GitHub Copilot, and fetch live models directly from each provider.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">Default Provider:</label>
            <select
              value={aiForm.defaultProvider}
              onChange={(e) => setAiForm({ ...aiForm, defaultProvider: e.target.value as AiProviderId })}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="gemini">Google Gemini</option>
              <option value="claude">Anthropic Claude</option>
              <option value="openai">OpenAI</option>
              <option value="copilot">GitHub Copilot (GitHub Models)</option>
              <option value="mscopilot">Microsoft Copilot (Azure OpenAI)</option>
              <option value="amazonq">Amazon Q (AWS Bedrock)</option>
              <option value="local">Local LLM (Ollama / LM Studio)</option>
              <option value="builtin">Built-in Smart Generator</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {aiProviders.map((p) => {
            const options = fetchedModels[p.id] || DEFAULT_MODELS[p.id];
            const hasCurrentInOptions = options.some((o) => o.id === p.modelVal);
            return (
              <div key={p.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-100">{p.title}</span>
                    <a
                      href={p.tokenLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      Get key
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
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
                      <span className="text-[10px] text-slate-500">Not set</span>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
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
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {!hasCurrentInOptions && p.modelVal && <option value={p.modelVal}>{p.modelVal}</option>}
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
        </div>

        {/* Enterprise Providers: Microsoft Copilot & Amazon Q */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Microsoft Copilot (Azure OpenAI / Foundry) */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-sky-500/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-sky-300">Microsoft Copilot (Azure OpenAI)</span>
                <a
                  href="https://ai.azure.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                >
                  Azure AI
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={fetchingProvider === 'mscopilot'}
                  onClick={async () => {
                    setFetchingProvider('mscopilot');
                    setFetchModelError(null);
                    try {
                      const res = await api.fetchAiModels({
                        provider: 'mscopilot',
                        apiKey: aiForm.mscopilotKey,
                        baseUrl: aiForm.mscopilotUrl,
                      });
                      if (res.models.length > 0) {
                        setFetchedModels((prev) => ({ ...prev, mscopilot: res.models }));
                        onToast(`Fetched ${res.models.length} Microsoft Copilot models`);
                      }
                    } catch (err) {
                      setFetchModelError(err instanceof Error ? err.message : 'Failed to fetch Microsoft Copilot models');
                    } finally {
                      setFetchingProvider(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[11px] text-slate-200 font-medium"
                >
                  <RefreshCw className={`w-3 h-3 ${fetchingProvider === 'mscopilot' ? 'animate-spin' : ''}`} />
                  {fetchingProvider === 'mscopilot' ? 'Fetching...' : 'Fetch Models'}
                </button>
                {aiConfig?.mscopilot?.hasKey ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Connected ({aiConfig.mscopilot.apiKeyMasked})
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">Not set</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="url"
                value={aiForm.mscopilotUrl}
                onChange={(e) => setAiForm({ ...aiForm, mscopilotUrl: e.target.value })}
                placeholder="https://your-resource.openai.azure.com"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
              />
              <div className="relative">
                <input
                  type={showAiKeys.mscopilot ? 'text' : 'password'}
                  value={aiForm.mscopilotKey}
                  onFocus={() => {
                    if (aiForm.mscopilotKey.startsWith('••••')) setAiForm({ ...aiForm, mscopilotKey: '' });
                  }}
                  onChange={(e) => setAiForm({ ...aiForm, mscopilotKey: e.target.value })}
                  placeholder="Azure OpenAI API Key"
                  className="w-full pl-3 pr-9 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowAiKeys((prev) => ({ ...prev, mscopilot: !prev.mscopilot }))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showAiKeys.mscopilot ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              {fetchedModels.mscopilot && fetchedModels.mscopilot.length > 0 ? (
                <select
                  value={aiForm.mscopilotModel}
                  onChange={(e) => setAiForm({ ...aiForm, mscopilotModel: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  {fetchedModels.mscopilot.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={aiForm.mscopilotModel}
                  onChange={(e) => setAiForm({ ...aiForm, mscopilotModel: e.target.value })}
                  placeholder="Deployment name (e.g., gpt-4o, gpt-4.1)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
                />
              )}
            </div>
          </div>

          {/* Amazon Q (AWS Bedrock / Gateway) */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-amber-500/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-amber-300">Amazon Q (AWS Bedrock)</span>
                <a
                  href="https://console.aws.amazon.com/bedrock/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                >
                  AWS Bedrock
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={fetchingProvider === 'amazonq'}
                  onClick={async () => {
                    setFetchingProvider('amazonq');
                    setFetchModelError(null);
                    try {
                      const res = await api.fetchAiModels({
                        provider: 'amazonq',
                        apiKey: aiForm.amazonqKey,
                        region: aiForm.amazonqRegion,
                      });
                      if (res.models.length > 0) {
                        setFetchedModels((prev) => ({ ...prev, amazonq: res.models }));
                        onToast(`Fetched ${res.models.length} Amazon Q / Bedrock models`);
                      }
                    } catch (err) {
                      setFetchModelError(err instanceof Error ? err.message : 'Failed to fetch Amazon Q models');
                    } finally {
                      setFetchingProvider(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[11px] text-slate-200 font-medium"
                >
                  <RefreshCw className={`w-3 h-3 ${fetchingProvider === 'amazonq' ? 'animate-spin' : ''}`} />
                  {fetchingProvider === 'amazonq' ? 'Fetching...' : 'Fetch Models'}
                </button>
                {aiConfig?.amazonq?.hasKey ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Connected ({aiConfig.amazonq.apiKeyMasked})
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">Not set</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={aiForm.amazonqRegion}
                  onChange={(e) => setAiForm({ ...aiForm, amazonqRegion: e.target.value })}
                  placeholder="AWS Region (us-east-1)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <input
                  type="url"
                  value={aiForm.amazonqUrl}
                  onChange={(e) => setAiForm({ ...aiForm, amazonqUrl: e.target.value })}
                  placeholder="Custom Gateway URL (optional)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="relative">
                <input
                  type={showAiKeys.amazonq ? 'text' : 'password'}
                  value={aiForm.amazonqKey}
                  onFocus={() => {
                    if (aiForm.amazonqKey.startsWith('••••')) setAiForm({ ...aiForm, amazonqKey: '' });
                  }}
                  onChange={(e) => setAiForm({ ...aiForm, amazonqKey: e.target.value })}
                  placeholder="Amazon Bedrock / Q API Key (Bearer Token)"
                  className="w-full pl-3 pr-9 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowAiKeys((prev) => ({ ...prev, amazonq: !prev.amazonq }))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showAiKeys.amazonq ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <select
                value={aiForm.amazonqModel}
                onChange={(e) => setAiForm({ ...aiForm, amazonqModel: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {!(fetchedModels.amazonq || []).some((m) => m.id === aiForm.amazonqModel) && (
                  <option value={aiForm.amazonqModel}>{aiForm.amazonqModel}</option>
                )}
                {(fetchedModels.amazonq || [
                  { id: 'amazon.nova-pro-v1:0', name: 'Amazon Nova Pro (amazon.nova-pro-v1:0)' },
                  { id: 'amazon.nova-lite-v1:0', name: 'Amazon Nova Lite (amazon.nova-lite-v1:0)' },
                  { id: 'anthropic.claude-3-5-sonnet-20241022-v2:0', name: 'Claude 3.5 Sonnet v2 (Bedrock)' },
                  { id: 'meta.llama3-3-70b-instruct-v1:0', name: 'Llama 3.3 70B Instruct (Bedrock)' },
                ]).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Local LLM Card (Ollama / LM Studio) */}
        <div className="p-4 rounded-xl bg-slate-950/60 border border-emerald-500/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-emerald-300">
                Local LLM (Ollama / LM Studio — Offline &amp; Private, No API Key Needed)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Run open-weight models locally via Ollama (`http://127.0.0.1:11434`) or LM Studio (`http://127.0.0.1:1234`).
              </p>
            </div>
            <button
              type="button"
              disabled={fetchingProvider === 'local'}
              onClick={async () => {
                setFetchingProvider('local');
                setFetchModelError(null);
                try {
                  const res = await api.fetchAiModels({ provider: 'local', baseUrl: aiForm.localUrl });
                  if (res.models.length > 0) {
                    setFetchedModels((prev) => ({ ...prev, local: res.models }));
                    if (!res.models.some((m) => m.id === aiForm.localModel)) {
                      setAiForm((f) => ({ ...f, localModel: res.models[0].id }));
                    }
                    onToast(`Found ${res.models.length} local models`);
                  } else {
                    setFetchModelError('No local models found. Run `ollama pull llama3.2` first.');
                  }
                } catch (err) {
                  setFetchModelError(err instanceof Error ? err.message : 'Failed to reach Local LLM');
                } finally {
                  setFetchingProvider(null);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[11px] text-slate-200 font-medium"
            >
              <RefreshCw className={`w-3 h-3 ${fetchingProvider === 'local' ? 'animate-spin' : ''}`} />
              {fetchingProvider === 'local' ? 'Checking...' : 'Fetch Local Models'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Local Server URL</label>
              <input
                type="url"
                value={aiForm.localUrl}
                onChange={(e) => setAiForm({ ...aiForm, localUrl: e.target.value })}
                placeholder="http://127.0.0.1:11434"
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Local Model</label>
              {fetchedModels.local && fetchedModels.local.length > 0 ? (
                <select
                  value={aiForm.localModel}
                  onChange={(e) => setAiForm({ ...aiForm, localModel: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  {fetchedModels.local.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={aiForm.localModel}
                  onChange={(e) => setAiForm({ ...aiForm, localModel: e.target.value })}
                  placeholder="llama3.2 / qwen2.5-coder / mistral"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              )}
            </div>
          </div>
        </div>

        {fetchModelError && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {fetchModelError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            Save AI Settings
          </button>
        </div>
      </form>
    </div>
  );
}
