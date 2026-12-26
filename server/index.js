import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSeedData } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'studio.json');
const KEY_PATH = path.join(DATA_DIR, '.secret.key');

const ENC_PREFIX = 'enc:v1:';

function getEncryptionKey() {
  if (process.env.TESTCRAFT_SECRET_KEY) {
    return crypto.createHash('sha256').update(process.env.TESTCRAFT_SECRET_KEY).digest();
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(KEY_PATH)) {
    const hex = fs.readFileSync(KEY_PATH, 'utf-8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, key.toString('hex'), { encoding: 'utf-8', mode: 0o600 });
  return key;
}

function encryptSecret(plain) {
  const text = String(plain || '').trim();
  if (!text) return '';
  if (text.startsWith(ENC_PREFIX)) return text;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(stored) {
  const val = String(stored || '').trim();
  if (!val) return '';
  // Backward compatibility if an older studio.json has a plaintext token
  if (!val.startsWith(ENC_PREFIX)) return val;
  try {
    const parts = val.slice(ENC_PREFIX.length).split(':');
    if (parts.length !== 3) return '';
    const [ivHex, tagHex, dataHex] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  } catch {
    // Graceful fallback if key was rotated/deleted or ciphertext was tampered with
    return '';
  }
}

const uid = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const nowIso = () => new Date().toISOString();

function loadDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  return JSON.parse(raw);
}

function saveDb(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), { encoding: 'utf-8', mode: 0o600 });
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Health
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: nowIso() });
});

function sanitizeJiraConfig(cfg) {
  if (!cfg) return undefined;
  const token = decryptSecret(cfg.apiToken);
  return {
    projectId: cfg.projectId || '',
    baseUrl: cfg.baseUrl || '',
    email: cfg.email || '',
    defaultProjectKey: cfg.defaultProjectKey || '',
    lastSyncedAt: cfg.lastSyncedAt || '',
    hasToken: Boolean(token),
    apiTokenMasked: token ? `••••${token.slice(-4)}` : '',
  };
}

function sanitizeJiraConfigs(configs) {
  if (!configs || typeof configs !== 'object') return {};
  const result = {};
  for (const [projId, cfg] of Object.entries(configs)) {
    result[projId] = sanitizeJiraConfig(cfg);
  }
  return result;
}

function sanitizeAiConfig(ai) {
  const defaults = {
    defaultProvider: 'gemini',
    gemini: { model: 'gemini-2.5-flash', apiKey: '' },
    claude: { model: 'claude-3-5-sonnet-latest', apiKey: '' },
    openai: { model: 'gpt-4o', apiKey: '' },
    copilot: { model: 'gpt-4o', apiKey: '' },
    local: { baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2' },
  };
  const cfg = ai || {};
  const mask = (p, def) => {
    const item = cfg[p] || {};
    const key = decryptSecret(item.apiKey);
    return {
      model: item.model || def.model,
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
    local: {
      baseUrl: normalizeBaseUrl(localItem.baseUrl || defaults.local.baseUrl),
      model: localItem.model || defaults.local.model,
      hasKey: Boolean(localItem.baseUrl || defaults.local.baseUrl),
    },
  };
}

// Get entire studio state
app.get('/api/studio', (_req, res) => {
  const db = loadDb();
  res.json({
    ...db,
    knowledgeDocs: db.knowledgeDocs || [],
    jiraConfigs: sanitizeJiraConfigs(db.jiraConfigs),
    aiConfig: sanitizeAiConfig(db.aiConfig),
  });
});

// Reset demo data
app.post('/api/reset-demo', (_req, res) => {
  const seed = createSeedData();
  saveDb(seed);
  res.json(seed);
});

// --- Projects ---
app.post('/api/projects', (req, res) => {
  const db = loadDb();
  const { name, key, description = '', color = '#6366f1' } = req.body;
  if (!name?.trim() || !key?.trim()) {
    return res.status(400).json({ error: 'Project name and key are required.' });
  }
  const project = {
    id: uid('proj'),
    name: name.trim(),
    key: key.trim().toUpperCase().slice(0, 8),
    description: description.trim(),
    color,
    createdAt: nowIso(),
  };
  db.projects.push(project);
  saveDb(db);
  res.status(201).json(project);
});

app.delete('/api/projects/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;
  db.projects = db.projects.filter((p) => p.id !== id);
  const removedRegIds = new Set(db.regressionSuites.filter((r) => r.projectId === id).map((r) => r.id));
  db.suites = db.suites.filter((s) => s.projectId !== id);
  db.testCases = db.testCases.filter((t) => t.projectId !== id);
  db.milestones = db.milestones.filter((m) => m.projectId !== id);
  db.regressionSuites = db.regressionSuites.filter((r) => r.projectId !== id);
  db.regressionItems = db.regressionItems.filter((ri) => !removedRegIds.has(ri.regressionSuiteId));
  db.executionHistory = db.executionHistory.filter((eh) => eh.projectId !== id);
  db.jiraStories = db.jiraStories.filter((j) => j.projectId !== id);
  db.knowledgeDocs = (db.knowledgeDocs || []).filter((k) => k.projectId !== id);
  if (db.jiraConfigs && db.jiraConfigs[id]) {
    delete db.jiraConfigs[id];
  }
  saveDb(db);
  res.json({ ok: true });
});

// --- Test Case Suites ---
app.post('/api/suites', (req, res) => {
  const db = loadDb();
  const { projectId, name, description = '', jiraStoryId } = req.body;
  if (!projectId || !name?.trim()) {
    return res.status(400).json({ error: 'projectId and suite name are required.' });
  }
  const suite = {
    id: uid('suite'),
    projectId,
    name: name.trim(),
    description: description.trim(),
    ...(jiraStoryId ? { jiraStoryId } : {}),
    createdAt: nowIso(),
  };
  db.suites.push(suite);
  if (jiraStoryId) {
    const story = db.jiraStories.find((j) => j.id === jiraStoryId);
    if (story) story.linkedSuiteId = suite.id;
  }
  saveDb(db);
  res.status(201).json(suite);
});

app.patch('/api/suites/:id', (req, res) => {
  const db = loadDb();
  const suite = db.suites.find((s) => s.id === req.params.id);
  if (!suite) return res.status(404).json({ error: 'Suite not found' });
  if (req.body.name !== undefined) suite.name = req.body.name.trim();
  if (req.body.description !== undefined) suite.description = req.body.description.trim();
  saveDb(db);
  res.json(suite);
});

app.delete('/api/suites/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;
  const removedCaseIds = new Set(db.testCases.filter((tc) => tc.suiteId === id).map((tc) => tc.id));
  db.suites = db.suites.filter((s) => s.id !== id);
  db.testCases = db.testCases.filter((tc) => tc.suiteId !== id);
  db.regressionItems = db.regressionItems.filter((ri) => !removedCaseIds.has(ri.testCaseId));
  db.jiraStories.forEach((j) => {
    if (j.linkedSuiteId === id) delete j.linkedSuiteId;
  });
  saveDb(db);
  res.json({ ok: true });
});

// --- Test Cases ---
app.post('/api/testcases', (req, res) => {
  const db = loadDb();
  const {
    projectId,
    suiteId,
    title,
    description = '',
    preconditions = '',
    priority = 'Medium',
    type = 'Functional',
    status = 'Ready',
    tags = [],
    steps = [],
    jiraStoryKey,
    reviewComment = '',
    needsExtension = false,
  } = req.body;

  if (!projectId || !suiteId || !title?.trim()) {
    return res.status(400).json({ error: 'projectId, suiteId, and title are required.' });
  }

  const caseNum = db.nextCaseNumber || 100;
  db.nextCaseNumber = caseNum + 1;

  const testCase = {
    id: uid('tc'),
    caseKey: `TC-${caseNum}`,
    projectId,
    suiteId,
    title: title.trim(),
    description: description.trim(),
    preconditions: preconditions.trim(),
    priority,
    type,
    status,
    tags: Array.isArray(tags) ? tags : [],
    steps: (Array.isArray(steps) ? steps : []).map((st) => ({
      id: st.id || uid('step'),
      action: st.action || '',
      expected: st.expected || '',
    })),
    ...(jiraStoryKey ? { jiraStoryKey } : {}),
    ...(reviewComment.trim() ? { reviewComment: reviewComment.trim() } : {}),
    ...(needsExtension ? { needsExtension: true } : {}),
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  db.testCases.push(testCase);
  saveDb(db);
  res.status(201).json(testCase);
});

app.post('/api/testcases/bulk', (req, res) => {
  const db = loadDb();
  const { projectId, suiteId, items } = req.body;
  if (!projectId || !suiteId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'projectId, suiteId, and non-empty items array are required.' });
  }
  if (items.length > 500) {
    return res.status(400).json({ error: 'Maximum 500 test cases allowed per bulk import.' });
  }

  let caseNum = db.nextCaseNumber || 100;
  const created = [];

  for (const item of items) {
    if (!item?.title?.trim()) continue;
    const tc = {
      id: uid('tc'),
      caseKey: `TC-${caseNum}`,
      projectId,
      suiteId: item.suiteId || suiteId,
      title: item.title.trim(),
      description: (item.description || '').trim(),
      preconditions: (item.preconditions || '').trim(),
      priority: item.priority || 'Medium',
      type: item.type || 'Functional',
      status: item.status || 'Ready',
      tags: Array.isArray(item.tags) ? item.tags : [],
      steps: (Array.isArray(item.steps) ? item.steps : []).map((st) => ({
        id: uid('step'),
        action: (st.action || '').trim(),
        expected: (st.expected || '').trim(),
      })),
      ...(item.jiraStoryKey ? { jiraStoryKey: item.jiraStoryKey.trim() } : {}),
      ...(item.reviewComment?.trim() ? { reviewComment: item.reviewComment.trim() } : {}),
      ...(item.needsExtension ? { needsExtension: true } : {}),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    caseNum += 1;
    db.testCases.push(tc);
    created.push(tc);
  }

  db.nextCaseNumber = caseNum;
  saveDb(db);
  res.status(201).json({ count: created.length, created });
});

app.patch('/api/testcases/:id', (req, res) => {
  const db = loadDb();
  const tc = db.testCases.find((t) => t.id === req.params.id);
  if (!tc) return res.status(404).json({ error: 'Test case not found' });

  const fields = [
    'title',
    'description',
    'preconditions',
    'priority',
    'type',
    'status',
    'tags',
    'suiteId',
    'jiraStoryKey',
    'reviewComment',
    'needsExtension',
  ];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      tc[f] = req.body[f];
    }
  }
  if (req.body.steps !== undefined) {
    tc.steps = req.body.steps.map((st) => ({
      id: st.id || uid('step'),
      action: st.action || '',
      expected: st.expected || '',
    }));
  }
  tc.updatedAt = nowIso();
  saveDb(db);
  res.json(tc);
});

app.delete('/api/testcases/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;
  db.testCases = db.testCases.filter((t) => t.id !== id);
  db.regressionItems = db.regressionItems.filter((ri) => ri.testCaseId !== id);
  saveDb(db);
  res.json({ ok: true });
});

// Move test cases between suites (single or bulk)
app.post('/api/testcases/move', (req, res) => {
  const db = loadDb();
  const { testCaseIds, targetSuiteId } = req.body;
  if (!Array.isArray(testCaseIds) || !targetSuiteId) {
    return res.status(400).json({ error: 'testCaseIds and targetSuiteId are required.' });
  }
  const targetSuite = db.suites.find((s) => s.id === targetSuiteId);
  if (!targetSuite) {
    return res.status(404).json({ error: 'Target suite not found.' });
  }
  const idSet = new Set(testCaseIds);
  let movedCount = 0;
  db.testCases.forEach((tc) => {
    if (idSet.has(tc.id)) {
      tc.suiteId = targetSuiteId;
      tc.projectId = targetSuite.projectId;
      tc.updatedAt = nowIso();
      movedCount++;
    }
  });
  saveDb(db);
  res.json({ ok: true, movedCount });
});

// --- Milestones ---
app.post('/api/milestones', (req, res) => {
  const db = loadDb();
  const { projectId, name, description = '', targetDate = '', status = 'Active' } = req.body;
  if (!projectId || !name?.trim()) {
    return res.status(400).json({ error: 'projectId and milestone name are required.' });
  }
  const milestone = {
    id: uid('ms'),
    projectId,
    name: name.trim(),
    description: description.trim(),
    targetDate,
    status,
    createdAt: nowIso(),
  };
  db.milestones.push(milestone);
  saveDb(db);
  res.status(201).json(milestone);
});

app.patch('/api/milestones/:id', (req, res) => {
  const db = loadDb();
  const ms = db.milestones.find((m) => m.id === req.params.id);
  if (!ms) return res.status(404).json({ error: 'Milestone not found' });
  ['name', 'description', 'targetDate', 'status'].forEach((f) => {
    if (req.body[f] !== undefined) ms[f] = req.body[f];
  });
  saveDb(db);
  res.json(ms);
});

app.delete('/api/milestones/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;
  const regIds = new Set(db.regressionSuites.filter((r) => r.milestoneId === id).map((r) => r.id));
  db.milestones = db.milestones.filter((m) => m.id !== id);
  db.regressionSuites = db.regressionSuites.filter((r) => r.milestoneId !== id);
  db.regressionItems = db.regressionItems.filter((ri) => !regIds.has(ri.regressionSuiteId));
  saveDb(db);
  res.json({ ok: true });
});

// --- Regression Suites (inside Milestones) ---
app.post('/api/regression-suites', (req, res) => {
  const db = loadDb();
  const { projectId, milestoneId, name, description = '', environment = 'Staging' } = req.body;
  if (!projectId || !milestoneId || !name?.trim()) {
    return res.status(400).json({ error: 'projectId, milestoneId, and name are required.' });
  }
  const regSuite = {
    id: uid('reg'),
    projectId,
    milestoneId,
    name: name.trim(),
    description: description.trim(),
    environment: environment.trim() || 'Staging',
    createdAt: nowIso(),
  };
  db.regressionSuites.push(regSuite);
  saveDb(db);
  res.status(201).json(regSuite);
});

app.delete('/api/regression-suites/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;
  db.regressionSuites = db.regressionSuites.filter((r) => r.id !== id);
  db.regressionItems = db.regressionItems.filter((ri) => ri.regressionSuiteId !== id);
  saveDb(db);
  res.json({ ok: true });
});

// Add test cases from Test Case Suites into a Regression Suite
app.post('/api/regression-suites/:id/items', (req, res) => {
  const db = loadDb();
  const regressionSuiteId = req.params.id;
  const { testCaseIds } = req.body;
  if (!Array.isArray(testCaseIds)) {
    return res.status(400).json({ error: 'testCaseIds array is required.' });
  }
  const existing = new Set(
    db.regressionItems.filter((ri) => ri.regressionSuiteId === regressionSuiteId).map((ri) => ri.testCaseId)
  );
  const added = [];
  for (const tcId of testCaseIds) {
    if (!existing.has(tcId)) {
      const item = {
        id: uid('ri'),
        regressionSuiteId,
        testCaseId: tcId,
        status: 'Untested',
      };
      db.regressionItems.push(item);
      added.push(item);
      existing.add(tcId);
    }
  }
  saveDb(db);
  res.status(201).json({ added, count: added.length });
});

app.delete('/api/regression-items/:id', (req, res) => {
  const db = loadDb();
  db.regressionItems = db.regressionItems.filter((ri) => ri.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// Execute a test case in a regression suite and record Execution History
app.post('/api/regression-items/:id/execute', (req, res) => {
  const db = loadDb();
  const item = db.regressionItems.find((ri) => ri.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Regression item not found' });

  const { status, executedBy = 'QA Engineer', notes = '', durationSec } = req.body;
  if (!['Passed', 'Failed', 'Blocked', 'Skipped'].includes(status)) {
    return res.status(400).json({ error: 'Invalid execution status.' });
  }

  const regSuite = db.regressionSuites.find((r) => r.id === item.regressionSuiteId);
  const milestone = regSuite ? db.milestones.find((m) => m.id === regSuite.milestoneId) : null;
  const executedAt = nowIso();

  item.status = status;
  item.lastExecutedAt = executedAt;
  item.executedBy = executedBy.trim() || 'QA Engineer';
  item.notes = notes.trim();

  const historyEntry = {
    id: uid('eh'),
    projectId: regSuite?.projectId || '',
    testCaseId: item.testCaseId,
    regressionSuiteId: item.regressionSuiteId,
    regressionSuiteName: regSuite?.name || 'Regression Suite',
    milestoneId: milestone?.id || '',
    milestoneName: milestone?.name || 'Milestone',
    status,
    executedBy: item.executedBy,
    executedAt,
    ...(durationSec ? { durationSec: Number(durationSec) } : {}),
    notes: item.notes,
  };

  db.executionHistory.unshift(historyEntry);
  saveDb(db);
  res.json({ item, historyEntry });
});

// --- Jira User Stories ---
app.post('/api/jira-stories', (req, res) => {
  const db = loadDb();
  const {
    projectId,
    storyKey,
    title,
    description = '',
    acceptanceCriteria = [],
    epic = 'Backlog',
    sprint = 'Current Sprint',
    assignee = 'Unassigned',
    jiraStatus = 'To Do',
    jiraUrl = '',
  } = req.body;

  if (!projectId || !storyKey?.trim() || !title?.trim()) {
    return res.status(400).json({ error: 'projectId, storyKey, and title are required.' });
  }

  const safeUrl =
    jiraUrl.trim() && /^https?:\/\//i.test(jiraUrl.trim())
      ? jiraUrl.trim()
      : `https://jira.example.com/browse/${storyKey.trim().toUpperCase()}`;

  const story = {
    id: uid('jira'),
    projectId,
    storyKey: storyKey.trim().toUpperCase(),
    title: title.trim(),
    description: description.trim(),
    acceptanceCriteria: Array.isArray(acceptanceCriteria)
      ? acceptanceCriteria.map((s) => s.trim()).filter(Boolean)
      : [],
    epic: epic.trim() || 'Backlog',
    sprint: sprint.trim() || 'Current Sprint',
    assignee: assignee.trim() || 'Unassigned',
    jiraStatus,
    jiraUrl: safeUrl,
    createdAt: nowIso(),
  };

  db.jiraStories.unshift(story);
  saveDb(db);
  res.status(201).json(story);
});

// Create a Test Case Suite for a Jira User Story (and optionally auto-generate starter test cases from Acceptance Criteria)
app.post('/api/jira-stories/:id/create-suite', (req, res) => {
  const db = loadDb();
  const story = db.jiraStories.find((j) => j.id === req.params.id);
  if (!story) return res.status(404).json({ error: 'Jira story not found' });

  const { suiteName, generateFromAC = true } = req.body || {};

  // If already linked, return existing
  if (story.linkedSuiteId) {
    const existingSuite = db.suites.find((s) => s.id === story.linkedSuiteId);
    if (existingSuite) {
      return res.json({ suite: existingSuite, createdCases: [] });
    }
  }

  const suite = {
    id: uid('suite'),
    projectId: story.projectId,
    name: (suiteName && suiteName.trim()) || `${story.storyKey}: ${story.title}`,
    description: `Test suite for Jira user story ${story.storyKey}. ${story.description}`.trim(),
    jiraStoryId: story.id,
    createdAt: nowIso(),
  };
  db.suites.push(suite);
  story.linkedSuiteId = suite.id;

  const createdCases = [];
  if (generateFromAC && story.acceptanceCriteria.length > 0) {
    for (const ac of story.acceptanceCriteria) {
      const caseNum = db.nextCaseNumber || 100;
      db.nextCaseNumber = caseNum + 1;
      const tc = {
        id: uid('tc'),
        caseKey: `TC-${caseNum}`,
        projectId: story.projectId,
        suiteId: suite.id,
        title: `Verify: ${ac}`,
        description: `Derived from acceptance criterion of ${story.storyKey}: ${ac}`,
        preconditions: `Feature branch for ${story.storyKey} is deployed.`,
        priority: 'High',
        type: 'Functional',
        status: 'Ready',
        tags: [`jira-${story.storyKey}`],
        jiraStoryKey: story.storyKey,
        steps: [
          { id: uid('step'), action: `Execute scenario for: ${ac}`, expected: ac },
        ],
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      db.testCases.push(tc);
      createdCases.push(tc);
    }
  }

  saveDb(db);
  res.status(201).json({ suite, createdCases });
});

// --- Jira Configuration & Live Sync ---
function extractAdfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractAdfText).join(node.type === 'paragraph' ? '\n' : ' ').trim();
  }
  return '';
}

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

app.post('/api/jira-config', (req, res) => {
  const db = loadDb();
  const { projectId, baseUrl = '', email = '', apiToken, defaultProjectKey = '' } = req.body;
  if (!projectId) {
    return res.status(400).json({ error: 'projectId is required for Jira configuration.' });
  }
  if (!db.jiraConfigs) db.jiraConfigs = {};

  const existingToken = db.jiraConfigs[projectId]?.apiToken || '';
  const nextToken =
    apiToken && !String(apiToken).startsWith('••••') ? encryptSecret(apiToken) : encryptSecret(existingToken);

  db.jiraConfigs[projectId] = {
    projectId,
    baseUrl: normalizeBaseUrl(baseUrl),
    email: String(email).trim(),
    apiToken: nextToken,
    defaultProjectKey: String(defaultProjectKey).trim().toUpperCase(),
    lastSyncedAt: db.jiraConfigs[projectId]?.lastSyncedAt || '',
  };
  saveDb(db);
  res.json(sanitizeJiraConfig(db.jiraConfigs[projectId]));
});

app.post('/api/jira-config/test', async (req, res) => {
  const db = loadDb();
  const { projectId } = req.body;
  const saved = projectId ? db.jiraConfigs?.[projectId] : undefined;
  const baseUrl = normalizeBaseUrl(req.body.baseUrl || saved?.baseUrl);
  const email = String(req.body.email || saved?.email || '').trim();
  const rawToken = req.body.apiToken;
  const apiToken =
    rawToken && !String(rawToken).startsWith('••••') ? String(rawToken).trim() : decryptSecret(saved?.apiToken);

  if (!baseUrl || !email || !apiToken) {
    return res.status(400).json({ error: 'Jira Base URL, Email, and API Token are required.' });
  }

  try {
    const auth = Buffer.from(`${email}:${apiToken}`).toString('base64');
    const resp = await fetch(`${baseUrl}/rest/api/3/myself`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    });
    if (!resp.ok) {
      const text = await resp.text();
      return res.status(resp.status).json({ error: `Jira returned ${resp.status}: ${text.slice(0, 180)}` });
    }
    const me = await resp.json();
    res.json({ ok: true, displayName: me.displayName || me.name, emailAddress: me.emailAddress || email });
  } catch (err) {
    res.status(502).json({ error: `Could not reach Jira: ${err.message}` });
  }
});

app.post('/api/jira-stories/sync', async (req, res) => {
  const db = loadDb();
  const { projectId, jiraProjectKey } = req.body;
  const cfg = projectId ? db.jiraConfigs?.[projectId] : undefined;
  const decryptedToken = decryptSecret(cfg?.apiToken);
  if (!cfg?.baseUrl || !cfg?.email || !decryptedToken) {
    return res.status(400).json({ error: 'Jira is not configured for this project. Open Jira Settings to add its URL, email, and API token.' });
  }

  const studioProject = db.projects.find((p) => p.id === projectId);
  const targetKey = (jiraProjectKey || cfg.defaultProjectKey || studioProject?.key || '').trim().toUpperCase();
  if (!targetKey || !/^[A-Z0-9_]{1,20}$/.test(targetKey)) {
    return res.status(400).json({ error: 'A valid alphanumeric Jira Project Key (1-20 chars) is required to sync stories.' });
  }

  try {
    const auth = Buffer.from(`${cfg.email}:${decryptedToken}`).toString('base64');
    const jql = encodeURIComponent(`project = "${targetKey}" AND issuetype = Story ORDER BY updated DESC`);
    let resp = await fetch(`${cfg.baseUrl}/rest/api/3/search/jql?jql=${jql}&maxResults=50&fields=summary,description,status,assignee`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    });
    if (resp.status === 404) {
      resp = await fetch(`${cfg.baseUrl}/rest/api/2/search?jql=${jql}&maxResults=50&fields=summary,description,status,assignee`, {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      });
    }
    if (!resp.ok) {
      const text = await resp.text();
      return res.status(resp.status).json({ error: `Jira sync failed (${resp.status}): ${text.slice(0, 180)}` });
    }

    const data = await resp.json();
    const issues = Array.isArray(data.issues) ? data.issues : [];
    let syncedCount = 0;

    for (const issue of issues) {
      const key = issue.key;
      const fields = issue.fields || {};
      const title = fields.summary || key;
      const desc = typeof fields.description === 'string' ? fields.description : extractAdfText(fields.description);
      const statusName = fields.status?.name || 'To Do';
      const mappedStatus = ['To Do', 'In Progress', 'In Review', 'Done'].includes(statusName) ? statusName : 'In Progress';
      const assignee = fields.assignee?.displayName || 'Unassigned';

      const existing = db.jiraStories.find((s) => s.projectId === projectId && s.storyKey === key);
      if (existing) {
        existing.title = title;
        existing.description = desc;
        existing.jiraStatus = mappedStatus;
        existing.assignee = assignee;
        existing.jiraUrl = `${cfg.baseUrl}/browse/${key}`;
      } else {
        db.jiraStories.unshift({
          id: uid('jira'),
          projectId,
          storyKey: key,
          title,
          description: desc,
          acceptanceCriteria: [],
          epic: targetKey,
          sprint: 'Synced from Jira',
          assignee,
          jiraStatus: mappedStatus,
          jiraUrl: `${cfg.baseUrl}/browse/${key}`,
          createdAt: nowIso(),
        });
      }
      syncedCount++;
    }

    db.jiraConfigs[projectId].lastSyncedAt = nowIso();
    saveDb(db);
    res.json({ ok: true, syncedCount });
  } catch (err) {
    res.status(502).json({ error: `Jira sync error: ${err.message}` });
  }
});

// --- Project Knowledge Base ---
app.post('/api/knowledge', (req, res) => {
  const db = loadDb();
  const { projectId, folder = 'General', title, category = 'Feature Spec', content = '' } = req.body;
  if (!projectId || !title?.trim()) {
    return res.status(400).json({ error: 'projectId and title are required.' });
  }
  if (!db.knowledgeDocs) db.knowledgeDocs = [];
  const doc = {
    id: uid('kb'),
    projectId,
    folder: String(folder || 'General').trim() || 'General',
    title: title.trim(),
    category,
    content: content.trim(),
    updatedAt: nowIso(),
  };
  db.knowledgeDocs.unshift(doc);
  saveDb(db);
  res.status(201).json(doc);
});

app.patch('/api/knowledge/:id', (req, res) => {
  const db = loadDb();
  const doc = (db.knowledgeDocs || []).find((k) => k.id === req.params.id);
  if (!doc) return res.status(404).json({ error: 'Knowledge doc not found' });
  if (req.body.folder !== undefined) doc.folder = String(req.body.folder || 'General').trim() || 'General';
  if (req.body.title !== undefined) doc.title = req.body.title.trim();
  if (req.body.category !== undefined) doc.category = req.body.category;
  if (req.body.content !== undefined) doc.content = req.body.content.trim();
  doc.updatedAt = nowIso();
  saveDb(db);
  res.json(doc);
});

app.delete('/api/knowledge/:id', (req, res) => {
  const db = loadDb();
  db.knowledgeDocs = (db.knowledgeDocs || []).filter((k) => k.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
});

// --- AI Integrations (Gemini, Claude, OpenAI, GitHub Copilot, Local LLM) ---
app.post('/api/ai-config', (req, res) => {
  const db = loadDb();
  const prev = db.aiConfig || {};
  const { defaultProvider = 'gemini', gemini = {}, claude = {}, openai = {}, copilot = {}, local = {} } = req.body;

  const mergeProvider = (incoming, existing, defaultModel) => {
    const rawKey = incoming.apiKey;
    const nextKey =
      rawKey !== undefined && !String(rawKey).startsWith('••••')
        ? encryptSecret(rawKey)
        : encryptSecret(existing?.apiKey);
    return {
      model: String(incoming.model || existing?.model || defaultModel).trim(),
      apiKey: nextKey,
    };
  };

  db.aiConfig = {
    defaultProvider,
    gemini: mergeProvider(gemini, prev.gemini, 'gemini-2.5-flash'),
    claude: mergeProvider(claude, prev.claude, 'claude-3-5-sonnet-latest'),
    openai: mergeProvider(openai, prev.openai, 'gpt-4o'),
    copilot: mergeProvider(copilot, prev.copilot, 'gpt-4o'),
    local: {
      baseUrl: normalizeBaseUrl(local.baseUrl || prev.local?.baseUrl || 'http://127.0.0.1:11434'),
      model: String(local.model || prev.local?.model || 'llama3.2').trim(),
    },
  };
  saveDb(db);
  res.json(sanitizeAiConfig(db.aiConfig));
});

app.post('/api/ai-models', async (req, res) => {
  const db = loadDb();
  const { provider, apiKey: rawKey, baseUrl: rawBaseUrl } = req.body || {};

  if (provider === 'local') {
    const localUrl = normalizeBaseUrl(rawBaseUrl || db.aiConfig?.local?.baseUrl || 'http://127.0.0.1:11434');
    if (!/^https?:\/\//i.test(localUrl)) {
      return res.status(400).json({ error: 'Local LLM URL must start with http:// or https://' });
    }
    try {
      // Try Ollama /api/tags first, then OpenAI-compatible /v1/models (LM Studio / LocalAI)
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
  const apiKey =
    rawKey && !String(rawKey).startsWith('••••') ? String(rawKey).trim() : savedKey;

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
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
      if (!resp.ok) {
        const text = await resp.text();
        return res.status(resp.status).json({ error: `Claude models error (${resp.status}): ${text.slice(0, 180)}` });
      }
      const data = await resp.json();
      const models = (data.data || [])
        .filter((m) => !/^(claude-2|claude-3-(opus|sonnet|haiku)-2024)/i.test(String(m.id || '')))
        .map((m) => ({
          id: m.id,
          name: m.display_name || m.id,
        }));
      return res.json({ models });
    }

    if (provider === 'openai') {
      const resp = await fetch('https://api.openai.com/v1/models', {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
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
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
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

    return res.status(400).json({ error: `Unsupported provider: ${provider}` });
  } catch (err) {
    res.status(502).json({ error: `Failed to fetch models: ${err.message}` });
  }
});

function parseAiJsonArray(rawText) {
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
    steps: Array.isArray(item.steps)
      ? item.steps.map((s) => ({
          id: uid('step'),
          action: String(s.action || '').trim(),
          expected: String(s.expected || '').trim(),
        }))
      : [],
  }));
}

function buildBuiltinGeneratedCases(story, contextSuites, contextCases) {
  const domainHint = contextSuites.length > 0 ? ` (aligned with ${contextSuites.map((s) => s.name).join(', ')})` : '';
  const cases = [];

  if (story.acceptanceCriteria.length > 0) {
    story.acceptanceCriteria.forEach((ac, idx) => {
      cases.push({
        title: `Verify ${story.storyKey}: ${ac}`,
        description: `Validates acceptance criterion #${idx + 1} for ${story.storyKey}${domainHint}.`,
        preconditions: `User is authenticated and feature ${story.storyKey} is enabled in test environment.`,
        priority: idx === 0 ? 'Critical' : 'High',
        type: 'Functional',
        tags: [`jira-${story.storyKey}`, 'acceptance'],
        steps: [
          { id: uid('step'), action: `Navigate to the feature area for ${story.storyKey}`, expected: 'Feature UI loads cleanly without errors' },
          { id: uid('step'), action: `Perform action to satisfy: ${ac}`, expected: ac },
        ],
      });
    });
  } else {
    cases.push({
      title: `Verify happy path for ${story.storyKey}: ${story.title}`,
      description: story.description || `Core positive verification for ${story.storyKey}${domainHint}.`,
      preconditions: `Feature ${story.storyKey} is deployed.`,
      priority: 'High',
      type: 'Functional',
      tags: [`jira-${story.storyKey}`, 'happy-path'],
      steps: [
        { id: uid('step'), action: `Execute primary workflow for "${story.title}"`, expected: 'Workflow completes successfully as specified' },
      ],
    });
  }

  cases.push({
    title: `Verify negative / validation handling for ${story.storyKey}`,
    description: `Ensure invalid inputs or interrupted states for ${story.title} fail gracefully${domainHint}.`,
    preconditions: `User is on the ${story.storyKey} workflow screen.`,
    priority: 'Medium',
    type: 'Functional',
    tags: [`jira-${story.storyKey}`, 'negative'],
    steps: [
      { id: uid('step'), action: 'Submit incomplete or invalid data in the workflow', expected: 'Clear validation error is displayed and no corrupted state is saved' },
    ],
  });

  if (contextCases.length > 0) {
    cases.push({
      title: `Regression check: ${story.storyKey} compatibility with ${contextSuites[0]?.name || 'existing suite'}`,
      description: `Verify ${story.storyKey} does not regress existing behavior covered by ${contextCases[0].caseKey}.`,
      preconditions: `Existing test data from ${contextCases[0].caseKey} is configured.`,
      priority: 'High',
      type: 'Regression',
      tags: [`jira-${story.storyKey}`, 'regression'],
      steps: [
        { id: uid('step'), action: `Run ${story.storyKey} flow alongside ${contextCases[0].title}`, expected: 'Both new and existing flows succeed without conflict' },
      ],
    });
  }

  return cases;
}

app.post('/api/jira-stories/:id/generate-cases', async (req, res) => {
  const db = loadDb();
  const story = db.jiraStories.find((j) => j.id === req.params.id);
  if (!story) return res.status(404).json({ error: 'Jira story not found' });

  const {
    provider = db.aiConfig?.defaultProvider || 'builtin',
    contextSuiteIds = [],
    contextTestCaseIds,
    knowledgeDocIds = [],
    extraInstructions = '',
  } = req.body || {};

  const hasExplicitCases = Array.isArray(contextTestCaseIds);
  const contextCases = hasExplicitCases
    ? db.testCases.filter((tc) => contextTestCaseIds.includes(tc.id))
    : db.testCases.filter((tc) => contextSuiteIds.includes(tc.suiteId)).slice(0, 25);

  const activeSuiteIdSet = hasExplicitCases
    ? new Set(contextCases.map((c) => c.suiteId))
    : new Set(contextSuiteIds);
  const contextSuites = db.suites.filter((s) => activeSuiteIdSet.has(s.id));
  const knowledgeDocs = (db.knowledgeDocs || []).filter((k) => knowledgeDocIds.includes(k.id));

  if (provider === 'builtin') {
    const generatedCases = buildBuiltinGeneratedCases(story, contextSuites, contextCases);
    if (knowledgeDocs.length > 0 && generatedCases.length > 0) {
      generatedCases[0].description = `${generatedCases[0].description} Context: ${knowledgeDocs.map((d) => d.title).join(', ')}.`;
    }
    return res.json({ provider: 'builtin', model: 'built-in-template', generatedCases });
  }

  const aiCfg = db.aiConfig?.[provider];
  const aiApiKey = decryptSecret(aiCfg?.apiKey);
  if (provider !== 'local' && !aiApiKey) {
    return res.status(400).json({
      error: `No API key configured for ${provider}. Open Integrations & Settings to add your key, or use Local LLM / Built-in Smart Generator.`,
    });
  }

  const knowledgeBlock =
    knowledgeDocs.length > 0
      ? knowledgeDocs
          .map((d) => `### [${d.category}] ${d.title}\n${d.content}`)
          .join('\n\n')
      : 'None provided.';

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

  const prompt = `You are a senior QA Engineer. Generate 4 to 6 thorough, non-duplicate test cases for the following Jira User Story.
Use the Project Knowledge Base to understand business rules, existing functionality, and constraints.
Match the terminology, style, and coverage level of the provided Existing Project Test Suites context, and avoid duplicating existing cases.

JIRA USER STORY:
- Key: ${story.storyKey}
- Title: ${story.title}
- Description: ${story.description || 'N/A'}
- Acceptance Criteria:
${story.acceptanceCriteria.length > 0 ? story.acceptanceCriteria.map((ac, i) => `  ${i + 1}. ${ac}`).join('\n') : '  None listed'}

PROJECT KNOWLEDGE BASE (FEATURE SPECS & BUSINESS RULES):
${knowledgeBlock}

EXISTING PROJECT TEST SUITES CONTEXT:
${contextBlock}

${extraInstructions ? `ADDITIONAL INSTRUCTIONS:\n${extraInstructions}\n` : ''}
Return ONLY a valid JSON array (no markdown, no explanation) where each element has:
{
  "title": "string",
  "description": "string",
  "preconditions": "string",
  "priority": "Critical" | "High" | "Medium" | "Low",
  "type": "Functional" | "Regression" | "Smoke" | "Integration" | "Security" | "UI/UX",
  "tags": ["string"],
  "steps": [{ "action": "string", "expected": "string" }]
}`;

  try {
    let rawOutput = '';

    if (provider === 'gemini') {
      const model = aiCfg.model || 'gemini-2.5-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3 },
          }),
        }
      );
      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ error: `Gemini error (${resp.status}): ${errText.slice(0, 200)}` });
      }
      const data = await resp.json();
      rawOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (provider === 'claude') {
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
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ error: `Claude error (${resp.status}): ${errText.slice(0, 200)}` });
      }
      const data = await resp.json();
      rawOutput = data?.content?.[0]?.text || '';
    } else if (provider === 'openai') {
      const model = aiCfg.model || 'gpt-4o';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiApiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: 'You are a senior QA Engineer who outputs strictly JSON arrays.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ error: `OpenAI error (${resp.status}): ${errText.slice(0, 200)}` });
      }
      const data = await resp.json();
      rawOutput = data?.choices?.[0]?.message?.content || '';
    } else if (provider === 'local') {
      const localUrl = normalizeBaseUrl(aiCfg?.baseUrl || 'http://127.0.0.1:11434').replace(/\/v1$/, '');
      const model = aiCfg?.model || 'llama3.2';
      const resp = await fetch(`${localUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: 'You are a senior QA Engineer who outputs strictly JSON arrays.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ error: `Local LLM error (${resp.status}): ${errText.slice(0, 200)}` });
      }
      const data = await resp.json();
      rawOutput = data?.choices?.[0]?.message?.content || '';
    } else if (provider === 'copilot') {
      const model = aiCfg.model || 'gpt-4o';
      const resp = await fetch('https://models.inference.ai.azure.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiApiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: 'You are a senior QA Engineer who outputs strictly JSON arrays.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ error: `GitHub Copilot error (${resp.status}): ${errText.slice(0, 200)}` });
      }
      const data = await resp.json();
      rawOutput = data?.choices?.[0]?.message?.content || '';
    } else {
      return res.status(400).json({ error: `Unknown AI provider: ${provider}` });
    }

    const generatedCases = parseAiJsonArray(rawOutput);
    res.json({ provider, model: aiCfg.model, generatedCases });
  } catch (err) {
    res.status(502).json({ error: `AI generation failed: ${err.message}` });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || (isProd ? 3000 : 5173);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`TestCraft Studio running at http://${host}:${port}`);
  });
}

startServer();
