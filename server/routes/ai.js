import { Router } from 'express';
import { encryptSecret, decryptSecret } from '../utils/crypto.js';
import { loadDb, saveDb, uid, normalizeBaseUrl } from '../utils/storage.js';

export function sanitizeAiConfig(ai) {
  const defaults = {
    defaultProvider: 'gemini',
    gemini: { model: 'gemini-2.5-flash', apiKey: '' },
    claude: { model: 'claude-3-5-sonnet-latest', apiKey: '' },
    openai: { model: 'gpt-4o', apiKey: '' },
    copilot: { model: 'gpt-4o', apiKey: '' },
    mscopilot: { model: 'gpt-4o', baseUrl: '', apiKey: '' },
    amazonq: { model: 'amazon.nova-pro-v1:0', region: 'us-east-1', baseUrl: '', apiKey: '' },
    local: { baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2' },
  };
  const cfg = ai || {};
  const mask = (p, def) => {
    const item = cfg[p] || {};
    const key = decryptSecret(item.apiKey);
    return {
      model: item.model || def.model,
      ...(def.baseUrl !== undefined ? { baseUrl: normalizeBaseUrl(item.baseUrl || def.baseUrl) } : {}),
      ...(def.region !== undefined ? { region: item.region || def.region } : {}),
      hasKey: Boolean(key),
      apiKeyMasked: key ? `••••${key.slice(-4)}` : '',
    };
  };
  const localItem = cfg.local || {};
  return {
    defaultProvider: cfg.defaultProvider || defaults.defaultProvider,
    gemini: mask('gemini', defaults.gemini),
    claude: mask('claude', defaults.claude),
    openai: mask('openai', defaults.openai),
    copilot: mask('copilot', defaults.copilot),
    mscopilot: mask('mscopilot', defaults.mscopilot),
    amazonq: mask('amazonq', defaults.amazonq),
    local: {
      baseUrl: normalizeBaseUrl(localItem.baseUrl || defaults.local.baseUrl),
      model: localItem.model || defaults.local.model,
      hasKey: Boolean(localItem.baseUrl || defaults.local.baseUrl),
    },
  };
}

function parseAiJsonArray(rawText, defaultFormat = 'steps') {
  const cleaned = String(rawText || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI response did not contain a valid JSON array of test cases.');
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error('Expected JSON array.');
  return parsed.map((item) => ({
    title: String(item.title || 'Generated Test Case').trim(),
    description: String(item.description || '').trim(),
    preconditions: String(item.preconditions || '').trim(),
    priority: ['Critical', 'High', 'Medium', 'Low'].includes(item.priority) ? item.priority : 'High',
    type: ['Functional', 'Regression', 'Smoke', 'Integration', 'Security', 'UI/UX'].includes(item.type)
      ? item.type
      : 'Functional',
    tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
    testFormat: item.testFormat === 'gherkin' || (defaultFormat === 'gherkin' && item.gherkin) ? 'gherkin' : 'steps',
    ...(item.gherkin ? { gherkin: String(item.gherkin).trim() } : {}),
    steps: Array.isArray(item.steps)
      ? item.steps.map((s) => ({
          id: uid('step'),
          action: String(s.action || '').trim(),
          expected: String(s.expected || '').trim(),
        }))
      : [],
  }));
}

function buildBuiltinGeneratedCases(story, contextSuites, contextCases, format = 'steps') {
  const domainHint = contextSuites.length > 0 ? ` (aligned with ${contextSuites.map((s) => s.name).join(', ')})` : '';
  const cases = [];

  const makeGherkin = (scenarioTitle, given, when, then) =>
    `Feature: ${story.storyKey} - ${story.title}\n\n  Scenario: ${scenarioTitle}\n    Given ${given}\n    When ${when}\n    Then ${then}`;

  if (story.acceptanceCriteria.length > 0) {
    story.acceptanceCriteria.forEach((ac, idx) => {
      const title = `Verify ${story.storyKey}: ${ac}`;
      cases.push({
        title,
        description: `Validates acceptance criterion #${idx + 1} for ${story.storyKey}${domainHint}.`,
        preconditions: `User is authenticated and feature ${story.storyKey} is enabled in test environment.`,
        priority: idx === 0 ? 'Critical' : 'High',
        type: 'Functional',
        tags: [`jira-${story.storyKey}`, 'acceptance', ...(format === 'gherkin' ? ['bdd', 'cucumber'] : [])],
        testFormat: format,
        ...(format === 'gherkin'
          ? {
              gherkin: makeGherkin(
                title,
                `the user is authenticated and ${story.storyKey} is enabled`,
                `the user executes the workflow for "${ac}"`,
                ac
              ),
            }
          : {}),
        steps: [
          { id: uid('step'), action: `Navigate to the feature area for ${story.storyKey}`, expected: 'Feature UI loads cleanly without errors' },
          { id: uid('step'), action: `Perform action to satisfy: ${ac}`, expected: ac },
        ],
      });
    });
  } else {
    const title = `Verify happy path for ${story.storyKey}: ${story.title}`;
    cases.push({
      title,
      description: story.description || `Core positive verification for ${story.storyKey}${domainHint}.`,
      preconditions: `Feature ${story.storyKey} is deployed.`,
      priority: 'High',
      type: 'Functional',
      tags: [`jira-${story.storyKey}`, 'happy-path', ...(format === 'gherkin' ? ['bdd', 'cucumber'] : [])],
      testFormat: format,
      ...(format === 'gherkin'
        ? {
            gherkin: makeGherkin(
              title,
              `the feature ${story.storyKey} is deployed and available`,
              `the user completes the primary workflow for "${story.title}"`,
              'the workflow succeeds as expected'
            ),
          }
        : {}),
      steps: [
        { id: uid('step'), action: `Execute primary workflow for "${story.title}"`, expected: 'Workflow completes successfully as specified' },
      ],
    });
  }

  const negTitle = `Verify negative / validation handling for ${story.storyKey}`;
  cases.push({
    title: negTitle,
    description: `Ensure invalid inputs or interrupted states for ${story.title} fail gracefully${domainHint}.`,
    preconditions: `User is on the ${story.storyKey} workflow screen.`,
    priority: 'Medium',
    type: 'Functional',
    tags: [`jira-${story.storyKey}`, 'negative', ...(format === 'gherkin' ? ['bdd', 'cucumber'] : [])],
    testFormat: format,
    ...(format === 'gherkin'
      ? {
          gherkin: makeGherkin(
            negTitle,
            `the user is on the ${story.storyKey} workflow screen`,
            'the user submits incomplete or invalid data',
            'a clear validation error is displayed and no corrupted state is saved'
          ),
        }
      : {}),
    steps: [
      { id: uid('step'), action: 'Submit incomplete or invalid data in the workflow', expected: 'Clear validation error is displayed and no corrupted state is saved' },
    ],
  });

  if (contextCases.length > 0) {
    const regTitle = `Regression check: ${story.storyKey} compatibility with ${contextSuites[0]?.name || 'existing suite'}`;
    cases.push({
      title: regTitle,
      description: `Verify ${story.storyKey} does not regress existing behavior covered by ${contextCases[0].caseKey}.`,
      preconditions: `Existing test data from ${contextCases[0].caseKey} is configured.`,
      priority: 'High',
      type: 'Regression',
      tags: [`jira-${story.storyKey}`, 'regression', ...(format === 'gherkin' ? ['bdd', 'cucumber'] : [])],
      testFormat: format,
      ...(format === 'gherkin'
        ? {
            gherkin: makeGherkin(
              regTitle,
              `existing test data from ${contextCases[0].caseKey} is configured`,
              `the user runs ${story.storyKey} alongside ${contextCases[0].title}`,
              'both new and existing flows succeed without conflict'
            ),
          }
        : {}),
      steps: [
        { id: uid('step'), action: `Run ${story.storyKey} flow alongside ${contextCases[0].title}`, expected: 'Both new and existing flows succeed without conflict' },
      ],
    });
  }

  return cases;
}

async function callAiText(provider, aiCfg, aiApiKey, systemPrompt, userPrompt) {
  if (provider === 'gemini') {
    const model = aiCfg.model || 'gemini-2.5-flash';
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig: { temperature: 0.3 },
        }),
      }
    );
    if (!resp.ok) {
      const errText = await resp.text();
      const e = new Error(`Gemini error (${resp.status}): ${errText.slice(0, 200)}`);
      e.status = resp.status;
      throw e;
    }
    const data = await resp.json();
    return { model, text: data?.candidates?.[0]?.content?.parts?.[0]?.text || '' };
  }

  if (provider === 'claude') {
    const model = aiCfg.model || 'claude-3-5-sonnet-latest';
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': aiApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      const e = new Error(`Claude error (${resp.status}): ${errText.slice(0, 200)}`);
      e.status = resp.status;
      throw e;
    }
    const data = await resp.json();
    return { model, text: data?.content?.[0]?.text || '' };
  }

  if (provider === 'openai' || provider === 'copilot' || provider === 'local') {
    const endpoint =
      provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : provider === 'copilot'
          ? 'https://models.inference.ai.azure.com/chat/completions'
          : `${normalizeBaseUrl(aiCfg?.baseUrl || 'http://127.0.0.1:11434').replace(/\/v1$/, '')}/v1/chat/completions`;
    const model = aiCfg?.model || (provider === 'local' ? 'llama3.2' : 'gpt-4o');
    const headers = { 'Content-Type': 'application/json' };
    if (provider !== 'local') headers.Authorization = `Bearer ${aiApiKey}`;

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        ...(provider === 'local' ? { max_tokens: 2048 } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      const label = provider === 'openai' ? 'OpenAI' : provider === 'copilot' ? 'GitHub Copilot' : 'Local LLM';
      const hint =
        provider === 'local' && (resp.status === 500 || /compute error|context/i.test(errText))
          ? ' — Hint: Local model server ran out of context window (n_ctx) or GPU VRAM, or hit a backend compute error. Try deselecting some Knowledge Base docs, increasing context length, or using a smaller model.'
          : '';
      const e = new Error(`${label} error (${resp.status}): ${errText.slice(0, 200)}${hint}`);
      e.status = resp.status;
      throw e;
    }
    const data = await resp.json();
    return { model, text: data?.choices?.[0]?.message?.content || '' };
  }

  if (provider === 'mscopilot') {
    const baseUrl = normalizeBaseUrl(aiCfg?.baseUrl);
    if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
      const e = new Error('Microsoft Copilot (Azure OpenAI) endpoint URL is required (https://...).');
      e.status = 400;
      throw e;
    }
    const model = aiCfg?.model || 'gpt-4o';
    const endpoint = `${baseUrl}/openai/deployments/${encodeURIComponent(model)}/chat/completions?api-version=2024-10-21`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': aiApiKey,
      },
      body: JSON.stringify({
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      const e = new Error(`Microsoft Copilot error (${resp.status}): ${errText.slice(0, 200)}`);
      e.status = resp.status;
      throw e;
    }
    const data = await resp.json();
    return { model, text: data?.choices?.[0]?.message?.content || '' };
  }

  if (provider === 'amazonq') {
    const model = aiCfg?.model || 'amazon.nova-pro-v1:0';
    const region = String(aiCfg?.region || 'us-east-1').trim() || 'us-east-1';
    const customBase = normalizeBaseUrl(aiCfg?.baseUrl);

    if (customBase && !/amazonaws\.com/i.test(customBase)) {
      if (!/^https?:\/\//i.test(customBase)) {
        const e = new Error('Amazon Q custom gateway URL must start with http:// or https://');
        e.status = 400;
        throw e;
      }
      const resp = await fetch(`${customBase.replace(/\/v1$/, '')}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiApiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        const e = new Error(`Amazon Q Gateway error (${resp.status}): ${errText.slice(0, 200)}`);
        e.status = resp.status;
        throw e;
      }
      const data = await resp.json();
      return { model, text: data?.choices?.[0]?.message?.content || '' };
    }

    const endpoint = `https://bedrock-runtime.${encodeURIComponent(region)}.amazonaws.com/model/${encodeURIComponent(model)}/converse`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiApiKey}`,
      },
      body: JSON.stringify({
        system: [{ text: systemPrompt }],
        messages: [{ role: 'user', content: [{ text: userPrompt }] }],
        inferenceConfig: { temperature: 0.3, maxTokens: 4096 },
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      const e = new Error(`Amazon Q / Bedrock error (${resp.status}): ${errText.slice(0, 200)}`);
      e.status = resp.status;
      throw e;
    }
    const data = await resp.json();
    const text =
      data?.output?.message?.content?.map((c) => c.text || '').join('') || '';
    return { model, text };
  }

  const e = new Error(`Unknown AI provider: ${provider}`);
  e.status = 400;
  throw e;
}

export function createAiRouter() {
  const router = Router();

  router.post('/ai-config', (req, res) => {
    const db = loadDb();
    const prev = db.aiConfig || {};
    const {
      defaultProvider = 'gemini',
      gemini = {},
      claude = {},
      openai = {},
      copilot = {},
      mscopilot = {},
      amazonq = {},
      local = {},
    } = req.body;

    const mergeProvider = (incoming, existing, defaultModel, extra = {}) => {
      const rawKey = incoming.apiKey;
      const nextKey =
        rawKey !== undefined && !String(rawKey).startsWith('••••')
          ? encryptSecret(rawKey)
          : encryptSecret(existing?.apiKey);
      return {
        model: String(incoming.model || existing?.model || defaultModel).trim(),
        ...extra,
        apiKey: nextKey,
      };
    };

    db.aiConfig = {
      defaultProvider,
      gemini: mergeProvider(gemini, prev.gemini, 'gemini-2.5-flash'),
      claude: mergeProvider(claude, prev.claude, 'claude-3-5-sonnet-latest'),
      openai: mergeProvider(openai, prev.openai, 'gpt-4o'),
      copilot: mergeProvider(copilot, prev.copilot, 'gpt-4o'),
      mscopilot: mergeProvider(mscopilot, prev.mscopilot, 'gpt-4o', {
        baseUrl: normalizeBaseUrl(mscopilot.baseUrl ?? prev.mscopilot?.baseUrl ?? ''),
      }),
      amazonq: mergeProvider(amazonq, prev.amazonq, 'amazon.nova-pro-v1:0', {
        region: String(amazonq.region ?? prev.amazonq?.region ?? 'us-east-1').trim() || 'us-east-1',
        baseUrl: normalizeBaseUrl(amazonq.baseUrl ?? prev.amazonq?.baseUrl ?? ''),
      }),
      local: {
        baseUrl: normalizeBaseUrl(local.baseUrl || prev.local?.baseUrl || 'http://127.0.0.1:11434'),
        model: String(local.model || prev.local?.model || 'llama3.2').trim(),
      },
    };
    saveDb(db);
    res.json(sanitizeAiConfig(db.aiConfig));
  });

  router.post('/ai-models', async (req, res) => {
    const db = loadDb();
    const { provider, apiKey: rawKey, baseUrl: rawBaseUrl } = req.body || {};

    if (provider === 'local') {
      const localUrl = normalizeBaseUrl(rawBaseUrl || db.aiConfig?.local?.baseUrl || 'http://127.0.0.1:11434');
      if (!/^https?:\/\//i.test(localUrl)) {
        return res.status(400).json({ error: 'Local LLM URL must start with http:// or https://' });
      }
      try {
        let resp = await fetch(`${localUrl}/api/tags`);
        if (resp.ok) {
          const data = await resp.json();
          const models = (data.models || []).map((m) => ({
            id: m.name || m.model,
            name: m.name || m.model,
          }));
          return res.json({ models });
        }
        resp = await fetch(`${localUrl.replace(/\/v1$/, '')}/v1/models`);
        if (!resp.ok) {
          return res.status(resp.status).json({ error: `Local LLM server returned ${resp.status}. Is Ollama or LM Studio running?` });
        }
        const data = await resp.json();
        const models = (data.data || []).map((m) => ({ id: m.id, name: m.id }));
        return res.json({ models });
      } catch (err) {
        return res.status(502).json({ error: `Could not reach Local LLM at ${localUrl}: ${err.message}` });
      }
    }

    const savedKey = decryptSecret(db.aiConfig?.[provider]?.apiKey);
    const apiKey = rawKey && !String(rawKey).startsWith('••••') ? String(rawKey).trim() : savedKey;

    if (!apiKey) {
      return res.status(400).json({ error: `Enter or save an API key for ${provider} first.` });
    }

    try {
      if (provider === 'gemini') {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
        );
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `Gemini models error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const models = (data.models || [])
          .filter((m) => {
            const id = String(m.name || '').replace(/^models\//, '').toLowerCase();
            const desc = String(m.description || '').toLowerCase();
            const supportsGen =
              Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent');
            if (!supportsGen) return false;
            if (/deprecated|discontinued|legacy|retired/.test(desc)) return false;
            if (/^(gemini-1\.|gemini-2\.0|embedding|aqa|imagen|veo)/.test(id)) return false;
            if (/(tts|native-audio|robotics|computer-use|image-generation)/.test(id)) return false;
            return id.startsWith('gemini-');
          })
          .map((m) => ({
            id: String(m.name || '').replace(/^models\//, ''),
            name: m.displayName || String(m.name || '').replace(/^models\//, ''),
          }));
        return res.json({ models });
      }

      if (provider === 'claude') {
        const resp = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        });
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `Claude models error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const models = (data.data || [])
          .filter((m) => !/^(claude-2|claude-3-(opus|sonnet|haiku)-2024)/i.test(String(m.id || '')))
          .map((m) => ({ id: m.id, name: m.display_name || m.id }));
        return res.json({ models });
      }

      if (provider === 'openai') {
        const resp = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        });
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `OpenAI models error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const models = (data.data || [])
          .filter((m) => {
            const id = String(m.id || '').toLowerCase();
            if (!/^(gpt-4|gpt-5|o1|o3|o4|chatgpt-)/.test(id)) return false;
            if (/(audio|realtime|transcribe|tts|instruct|search|image|vision-preview)/.test(id)) return false;
            return true;
          })
          .map((m) => ({ id: m.id, name: m.id }))
          .sort((a, b) => a.id.localeCompare(b.id));
        return res.json({ models });
      }

      if (provider === 'copilot') {
        const resp = await fetch('https://models.inference.ai.azure.com/models', {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        });
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `GitHub Models error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const list = Array.isArray(data) ? data : data.data || data.models || [];
        const models = list
          .filter((m) => {
            const task = String(m.task || '').toLowerCase();
            return !task || task === 'chat-completion' || task === 'chat';
          })
          .map((m) => ({
            id: m.name || m.id,
            name: m.friendlyName || m.friendly_name || m.name || m.id,
          }));
        return res.json({ models });
      }

      if (provider === 'mscopilot') {
        const baseUrl = normalizeBaseUrl(rawBaseUrl || db.aiConfig?.mscopilot?.baseUrl);
        if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
          return res.status(400).json({ error: 'Enter your Microsoft Copilot / Azure OpenAI endpoint URL first.' });
        }
        const resp = await fetch(`${baseUrl}/openai/models?api-version=2024-10-21`, {
          headers: { 'api-key': apiKey, Accept: 'application/json' },
        });
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `Microsoft Copilot error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const list = Array.isArray(data.data) ? data.data : [];
        const models = list
          .filter((m) => !/(embedding|whisper|dall-e|tts|audio)/i.test(String(m.id || '')))
          .map((m) => ({ id: m.id, name: m.id }));
        return res.json({ models });
      }

      if (provider === 'amazonq') {
        const region = String(req.body?.region || db.aiConfig?.amazonq?.region || 'us-east-1').trim() || 'us-east-1';
        const resp = await fetch(
          `https://bedrock.${encodeURIComponent(region)}.amazonaws.com/foundation-models?byOutputModality=TEXT`,
          {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          }
        );
        if (!resp.ok) {
          const text = await resp.text();
          return res.status(resp.status).json({ error: `Amazon Q / Bedrock error (${resp.status}): ${text.slice(0, 180)}` });
        }
        const data = await resp.json();
        const list = Array.isArray(data.modelSummaries) ? data.modelSummaries : [];
        const models = list
          .filter((m) => m.modelLifecycle?.status !== 'LEGACY')
          .map((m) => ({
            id: m.modelId,
            name: m.modelName ? `${m.modelName} (${m.providerName || 'AWS'})` : m.modelId,
          }));
        return res.json({ models });
      }

      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    } catch (err) {
      res.status(502).json({ error: `Failed to fetch models: ${err.message}` });
    }
  });

  async function runTestCaseGeneration(db, targetSpec, options = {}) {
    const {
      provider = db.aiConfig?.defaultProvider || 'builtin',
      format = 'steps',
      depthPreset = 'standard',
      includeTestData = false,
      contextSuiteIds = [],
      contextTestCaseIds,
      knowledgeDocIds = [],
      extraInstructions = '',
    } = options;

    const testFormat = format === 'gherkin' ? 'gherkin' : 'steps';
    const hasExplicitCases = Array.isArray(contextTestCaseIds);
    const rawContextCases = hasExplicitCases
      ? db.testCases.filter((tc) => contextTestCaseIds.includes(tc.id))
      : db.testCases.filter((tc) => contextSuiteIds.includes(tc.suiteId)).slice(0, 25);
    const contextCases = provider === 'local' ? rawContextCases.slice(0, 10) : rawContextCases;

    const activeSuiteIdSet = hasExplicitCases
      ? new Set(contextCases.map((c) => c.suiteId))
      : new Set(contextSuiteIds);
    const contextSuites = db.suites.filter((s) => activeSuiteIdSet.has(s.id));
    const knowledgeDocs = (db.knowledgeDocs || []).filter((k) => knowledgeDocIds.includes(k.id));

    const storyLike =
      targetSpec.kind === 'jira'
        ? targetSpec.story
        : {
            storyKey: 'REQ',
            title: targetSpec.title || 'Feature Requirement',
            description: targetSpec.description || '',
            acceptanceCriteria: [],
            comments: [],
          };

    if (provider === 'builtin') {
      const generatedCases = buildBuiltinGeneratedCases(storyLike, contextSuites, contextCases, testFormat);
      if (knowledgeDocs.length > 0 && generatedCases.length > 0) {
        generatedCases[0].description = `${generatedCases[0].description} Context: ${knowledgeDocs.map((d) => d.title).join(', ')}.`;
      }
      return { provider: 'builtin', model: 'built-in-template', generatedCases };
    }

    const aiCfg = db.aiConfig?.[provider];
    const aiApiKey = decryptSecret(aiCfg?.apiKey);
    if (provider !== 'local' && !aiApiKey) {
      const err = new Error(
        `No API key configured for ${provider}. Open Integrations & Settings to add your key, or use Local LLM / Built-in Smart Generator.`
      );
      err.status = 400;
      throw err;
    }

    const rawKnowledgeBlock =
      knowledgeDocs.length > 0
        ? knowledgeDocs.map((d) => `### [${d.category}] ${d.title}\n${d.content}`).join('\n\n')
        : 'None provided.';
    const knowledgeBlock =
      provider === 'local' && rawKnowledgeBlock.length > 4500
        ? `${rawKnowledgeBlock.slice(0, 4500)}\n...[truncated for local model context]`
        : rawKnowledgeBlock;

    const contextBlock =
      contextSuites.length > 0
        ? contextSuites
            .map((s) => {
              const suiteCases = contextCases.filter((c) => c.suiteId === s.id);
              const lines = suiteCases.map(
                (c) =>
                  `  - [${c.caseKey}] (${c.priority}/${c.type}) ${c.title}${
                    c.preconditions ? ` | Preconditions: ${c.preconditions}` : ''
                  }`
              );
              return `Suite "${s.name}": ${s.description}\n${lines.join('\n')}`;
            })
            .join('\n\n')
        : 'None provided.';

    const depthDirectives = {
      smoke: 'Generate 3 to 4 focused Smoke / Happy-Path test cases covering the critical user journey only.',
      standard: 'Generate 4 to 6 balanced Functional test cases covering positive flows and key negative validations.',
      deep: 'Generate 6 to 8 thorough test cases covering positive flows, negative validations, boundary values, empty/null states, and edge cases.',
      security: 'Generate 4 to 6 Security & Input Validation test cases covering auth/permissions, injection/XSS, rate/boundary abuse, and error leakage.',
    };
    const depthInstruction = depthDirectives[depthPreset] || depthDirectives.standard;
    const dataInstruction = includeTestData
      ? testFormat === 'gherkin'
        ? 'Include concrete test data values and use Gherkin Scenario Outline with Examples tables where data-driven inputs apply.'
        : 'Include concrete valid, boundary, and invalid test data values directly inside step actions and expected results.'
      : '';

    const requirementBlock =
      targetSpec.kind === 'jira'
        ? `JIRA USER STORY:
- Key: ${storyLike.storyKey}
- Title: ${storyLike.title}
- Description: ${storyLike.description || 'N/A'}
- Acceptance Criteria:
${storyLike.acceptanceCriteria.length > 0 ? storyLike.acceptanceCriteria.map((ac, i) => `  ${i + 1}. ${ac}`).join('\n') : '  None listed'}
- Story Comments & Clarifications:
${
  Array.isArray(storyLike.comments) && storyLike.comments.length > 0
    ? storyLike.comments.map((c) => `  - [${c.author}]: ${c.body}`).join('\n')
    : '  None'
}`
        : `FEATURE / REQUIREMENT SPECIFICATION:
- Title: ${storyLike.title}
- Details: ${storyLike.description || 'Use the Project Knowledge Base context below.'}`;

    const prompt = `You are a senior QA Engineer. ${depthInstruction}
${dataInstruction ? `${dataInstruction}\n` : ''}Use the Project Knowledge Base to understand business rules, existing functionality, and constraints.
Match the terminology, style, and coverage level of the provided Existing Project Test Suites context, and avoid duplicating existing cases.

${requirementBlock}

PROJECT KNOWLEDGE BASE (FEATURE SPECS & BUSINESS RULES):
${knowledgeBlock}

EXISTING PROJECT TEST SUITES CONTEXT:
${contextBlock}

${extraInstructions ? `ADDITIONAL INSTRUCTIONS:\n${extraInstructions}\n` : ''}
${
  testFormat === 'gherkin'
    ? `OUTPUT FORMAT: CUCUMBER / GHERKIN BDD
Return ONLY a valid JSON array (no markdown, no explanation) where each element has:
{
  "title": "string (Scenario title)",
  "description": "string",
  "preconditions": "string",
  "priority": "Critical" | "High" | "Medium" | "Low",
  "type": "Functional" | "Regression" | "Smoke" | "Integration" | "Security" | "UI/UX",
  "tags": ["string"],
  "testFormat": "gherkin",
  "gherkin": "Feature: ...\\n\\n  Scenario: ...\\n    Given ...\\n    When ...\\n    Then ...",
  "steps": [{ "action": "Given/When step", "expected": "Then assertion" }]
}`
    : `Return ONLY a valid JSON array (no markdown, no explanation) where each element has:
{
  "title": "string",
  "description": "string",
  "preconditions": "string",
  "priority": "Critical" | "High" | "Medium" | "Low",
  "type": "Functional" | "Regression" | "Smoke" | "Integration" | "Security" | "UI/UX",
  "tags": ["string"],
  "testFormat": "steps",
  "steps": [{ "action": "string", "expected": "string" }]
}`
}`;

    const { model, text: rawOutput } = await callAiText(
      provider,
      aiCfg,
      aiApiKey,
      'You are a senior QA Engineer who outputs strictly JSON arrays.',
      prompt
    );
    const generatedCases = parseAiJsonArray(rawOutput, testFormat);
    return { provider, model, generatedCases };
  }

  router.post('/jira-stories/:id/generate-cases', async (req, res) => {
    const db = loadDb();
    const story = db.jiraStories.find((j) => j.id === req.params.id);
    if (!story) return res.status(404).json({ error: 'Jira story not found' });

    try {
      const result = await runTestCaseGeneration(db, { kind: 'jira', story }, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err.status || 502).json({ error: `AI generation failed: ${err.message}` });
    }
  });

  // Generate test cases without a Jira story (from Suite requirement or Knowledge Base doc)
  router.post('/ai/generate-cases', async (req, res) => {
    const db = loadDb();
    const { requirementTitle = '', requirementText = '' } = req.body || {};
    if (!String(requirementTitle).trim() && !String(requirementText).trim()) {
      return res.status(400).json({ error: 'Requirement title or specification text is required.' });
    }
    try {
      const result = await runTestCaseGeneration(
        db,
        {
          kind: 'requirement',
          title: String(requirementTitle).trim() || 'Feature Specification',
          description: String(requirementText).trim(),
        },
        req.body || {}
      );
      res.json(result);
    } catch (err) {
      res.status(err.status || 502).json({ error: `AI generation failed: ${err.message}` });
    }
  });

  // Refine a single generated test case in Step 2
  router.post('/ai/refine-case', async (req, res) => {
    const db = loadDb();
    const { provider = db.aiConfig?.defaultProvider || 'builtin', format = 'steps', testCase, instruction = '' } =
      req.body || {};
    if (!testCase || !String(instruction).trim()) {
      return res.status(400).json({ error: 'testCase and refinement instruction are required.' });
    }

    if (provider === 'builtin') {
      const refined = {
        ...testCase,
        description: `${testCase.description || ''}\n[Refined: ${instruction.trim()}]`.trim(),
      };
      return res.json({ provider: 'builtin', model: 'built-in-template', refinedCase: refined });
    }

    const aiCfg = db.aiConfig?.[provider];
    const aiApiKey = decryptSecret(aiCfg?.apiKey);
    if (provider !== 'local' && !aiApiKey) {
      return res.status(400).json({ error: `No API key configured for ${provider}.` });
    }

    const testFormat = format === 'gherkin' || testCase.testFormat === 'gherkin' ? 'gherkin' : 'steps';
    const prompt = `Refine the following single QA test case according to the user's instruction.
Keep the output format (${testFormat}) consistent. Return ONLY a JSON array containing exactly 1 refined test case object.

CURRENT TEST CASE:
${JSON.stringify(testCase, null, 2)}

REFINEMENT INSTRUCTION:
${instruction.trim()}`;

    try {
      const { model, text: rawOutput } = await callAiText(
        provider,
        aiCfg,
        aiApiKey,
        'You are a senior QA Engineer who outputs strictly a 1-element JSON array.',
        prompt
      );
      const parsed = parseAiJsonArray(rawOutput, testFormat);
      if (!parsed.length) {
        return res.status(502).json({ error: 'AI returned no refined test case.' });
      }
      res.json({ provider, model, refinedCase: parsed[0] });
    } catch (err) {
      res.status(err.status || 502).json({ error: `AI generation failed: ${err.message}` });
    }
  });

  router.post('/jira-stories/:id/generate-knowledge', async (req, res) => {
    const db = loadDb();
    const story = db.jiraStories.find((j) => j.id === req.params.id);
    if (!story) return res.status(404).json({ error: 'Jira story not found' });

    const {
      provider = db.aiConfig?.defaultProvider || 'builtin',
      mode = 'new',
      targetDocId = '',
    } = req.body || {};

    const targetDoc =
      mode === 'extend' && targetDocId
        ? (db.knowledgeDocs || []).find((k) => k.id === targetDocId)
        : null;

    const acText =
      story.acceptanceCriteria.length > 0
        ? story.acceptanceCriteria.map((ac, i) => `${i + 1}. ${ac}`).join('\n')
        : 'None listed';

    if (provider === 'builtin') {
      const storySummary = `Feature (${story.storyKey}): ${story.title}\n${
        story.description ? `${story.description}\n` : ''
      }Business Rules & Acceptance Criteria:\n${acText}`;
      const merged =
        targetDoc && targetDoc.content
          ? `${targetDoc.content}\n\n--- Added from ${story.storyKey} ---\n${storySummary}`
          : storySummary;
      return res.json({ provider: 'builtin', model: 'built-in-template', content: merged });
    }

    const aiCfg = db.aiConfig?.[provider];
    const aiApiKey = decryptSecret(aiCfg?.apiKey);
    if (provider !== 'local' && !aiApiKey) {
      return res.status(400).json({
        error: `No API key configured for ${provider}. Open Integrations & Settings to add your key, or use Local LLM / Built-in.`,
      });
    }

    const commentsText =
      Array.isArray(story.comments) && story.comments.length > 0
        ? story.comments.map((c) => `- [${c.author}]: ${c.body}`).join('\n')
        : 'None';

    const systemPrompt =
      'You are a senior Product & QA Architect. Write clear, concise, structured application Knowledge Base documentation in plain text/markdown bullets suitable as context for QA test case generation. Return ONLY the document body.';

    const userPrompt = targetDoc
      ? `Update and extend the following EXISTING Knowledge Base document by integrating the new requirements from the Jira User Story.
Preserve all still-valid existing rules, update anything modified by the story, avoid duplicate bullets, and organize cleanly.

EXISTING KNOWLEDGE BASE DOCUMENT (${targetDoc.category} — "${targetDoc.title}"):
${targetDoc.content || '(empty)'}

NEW JIRA USER STORY (${story.storyKey}):
- Title: ${story.title}
- Description: ${story.description || 'N/A'}
- Acceptance Criteria:
${acText}
- Story Comments:
${commentsText}

Return ONLY the complete, updated Knowledge Base document text:`
      : `Convert the following Jira User Story into a reusable Project Knowledge Base document covering Feature Overview, Business Rules, Edge Cases, and Constraints.

JIRA USER STORY (${story.storyKey}):
- Title: ${story.title}
- Description: ${story.description || 'N/A'}
- Acceptance Criteria:
${acText}
- Story Comments:
${commentsText}

Return ONLY the Knowledge Base document text:`;

    try {
      const { model, text } = await callAiText(provider, aiCfg, aiApiKey, systemPrompt, userPrompt);
      res.json({ provider, model, content: text.trim() });
    } catch (err) {
      res.status(err.status || 502).json({ error: `AI knowledge generation failed: ${err.message}` });
    }
  });

  return router;
}
