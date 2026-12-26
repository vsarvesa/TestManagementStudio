import express from 'express';
import path from 'path';
import {
  ROOT_DIR,
  uid,
  nowIso,
  loadDb,
  saveDb,
} from './utils/storage.js';
import { createSeedData } from './seed.js';
import { createJiraRouter, sanitizeJiraConfigs } from './routes/jira.js';
import { createAiRouter, sanitizeAiConfig } from './routes/ai.js';

const app = express();
app.use(express.json({ limit: '5mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: nowIso() });
});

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
  res.json({
    ...seed,
    jiraConfigs: sanitizeJiraConfigs(seed.jiraConfigs),
    aiConfig: sanitizeAiConfig(seed.aiConfig),
  });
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

// --- Test Case Suites (supports nested sub-suites via parentSuiteId) ---
app.post('/api/suites', (req, res) => {
  const db = loadDb();
  const { projectId, parentSuiteId, name, description = '', jiraStoryId } = req.body;
  if (!projectId || !name?.trim()) {
    return res.status(400).json({ error: 'projectId and suite name are required.' });
  }
  const suite = {
    id: uid('suite'),
    projectId,
    ...(parentSuiteId ? { parentSuiteId } : {}),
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
  if (req.body.parentSuiteId !== undefined) {
    if (req.body.parentSuiteId) {
      suite.parentSuiteId = req.body.parentSuiteId;
    } else {
      delete suite.parentSuiteId;
    }
  }
  saveDb(db);
  res.json(suite);
});

app.delete('/api/suites/:id', (req, res) => {
  const db = loadDb();
  const { id } = req.params;

  // Collect this suite and all nested descendant sub-suites recursively
  const suiteIdsToDelete = new Set([id]);
  let added = true;
  while (added) {
    added = false;
    for (const s of db.suites) {
      if (s.parentSuiteId && suiteIdsToDelete.has(s.parentSuiteId) && !suiteIdsToDelete.has(s.id)) {
        suiteIdsToDelete.add(s.id);
        added = true;
      }
    }
  }

  const removedCaseIds = new Set(
    db.testCases.filter((tc) => suiteIdsToDelete.has(tc.suiteId)).map((tc) => tc.id)
  );
  db.suites = db.suites.filter((s) => !suiteIdsToDelete.has(s.id));
  db.testCases = db.testCases.filter((tc) => !suiteIdsToDelete.has(tc.suiteId));
  db.regressionItems = db.regressionItems.filter((ri) => !removedCaseIds.has(ri.testCaseId));
  db.jiraStories.forEach((j) => {
    if (j.linkedSuiteId && suiteIdsToDelete.has(j.linkedSuiteId)) delete j.linkedSuiteId;
  });
  saveDb(db);
  res.json({ ok: true, deletedSuiteIds: [...suiteIdsToDelete] });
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
    testFormat = 'steps',
    gherkin = '',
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
    testFormat: testFormat === 'gherkin' ? 'gherkin' : 'steps',
    ...(gherkin.trim() ? { gherkin: gherkin.trim() } : {}),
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
      testFormat: item.testFormat === 'gherkin' ? 'gherkin' : 'steps',
      ...(item.gherkin?.trim() ? { gherkin: item.gherkin.trim() } : {}),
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
    'testFormat',
    'gherkin',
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

// Modular Jira & AI routers
app.use('/api', createJiraRouter());
app.use('/api', createAiRouter());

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
