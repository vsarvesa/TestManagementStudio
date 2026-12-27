import { Router } from 'express';
import * as XLSX from 'xlsx';
import { encryptSecret, decryptSecret } from '../utils/crypto.js';
import { loadDb, saveDb, uid, nowIso, normalizeBaseUrl, extractAdfText } from '../utils/storage.js';

export function sanitizeJiraConfig(cfg) {
  if (!cfg) return undefined;
  const token = decryptSecret(cfg.apiToken);
  return {
    projectId: cfg.projectId || '',
    baseUrl: cfg.baseUrl || '',
    email: cfg.email || '',
    defaultProjectKey: cfg.defaultProjectKey || '',
    acceptanceCriteriaFieldId: cfg.acceptanceCriteriaFieldId || '',
    lastSyncedAt: cfg.lastSyncedAt || '',
    hasToken: Boolean(token),
    apiTokenMasked: token ? `••••${token.slice(-4)}` : '',
  };
}

export function sanitizeJiraConfigs(configs) {
  if (!configs || typeof configs !== 'object') return {};
  const result = {};
  for (const [projId, cfg] of Object.entries(configs)) {
    result[projId] = sanitizeJiraConfig(cfg);
  }
  return result;
}

function parseAcceptanceCriteriaField(rawVal) {
  if (!rawVal) return [];
  const text = typeof rawVal === 'string' ? rawVal : extractAdfText(rawVal);
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter(Boolean);
}

async function fetchJiraSearchIssues({ baseUrl, email, apiToken, jql, fieldList, maxPages = 4, pageSize = 50 }) {
  const auth = Buffer.from(`${email}:${apiToken}`).toString('base64');
  const encodedJql = encodeURIComponent(jql);
  const allIssues = [];
  let nextPageToken = '';
  let startAt = 0;
  let useV2 = false;

  for (let page = 0; page < maxPages; page++) {
    let resp;
    if (!useV2) {
      const tokenParam = nextPageToken ? `&nextPageToken=${encodeURIComponent(nextPageToken)}` : '';
      resp = await fetch(
        `${baseUrl}/rest/api/3/search/jql?jql=${encodedJql}&maxResults=${pageSize}&fields=${encodeURIComponent(fieldList)}${tokenParam}`,
        { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } }
      );
      if (resp.status === 404) useV2 = true;
    }
    if (useV2) {
      resp = await fetch(
        `${baseUrl}/rest/api/2/search?jql=${encodedJql}&startAt=${startAt}&maxResults=${pageSize}&fields=${encodeURIComponent(fieldList)}`,
        { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } }
      );
    }
    if (!resp.ok) {
      const text = await resp.text();
      const err = new Error(`Jira sync failed (${resp.status}): ${text.slice(0, 180)}`);
      err.status = resp.status;
      throw err;
    }

    const data = await resp.json();
    const batch = Array.isArray(data.issues) ? data.issues : [];
    allIssues.push(...batch);

    if (useV2) {
      startAt += batch.length;
      if (batch.length < pageSize || (data.total && startAt >= data.total)) break;
    } else {
      if (!data.nextPageToken || batch.length === 0) break;
      nextPageToken = data.nextPageToken;
    }
  }
  return allIssues;
}

function upsertJiraIssueIntoDb(db, { projectId, baseUrl, issue, acFieldId, epicFallback }) {
  const key = issue.key;
  const fields = issue.fields || {};
  const title = fields.summary || key;
  const desc = typeof fields.description === 'string' ? fields.description : extractAdfText(fields.description);
  const statusName = fields.status?.name || 'To Do';
  const mappedStatus = ['To Do', 'In Progress', 'In Review', 'Done'].includes(statusName) ? statusName : 'In Progress';
  const assignee = fields.assignee?.displayName || 'Unassigned';
  const acParsed = acFieldId ? parseAcceptanceCriteriaField(fields[acFieldId]) : [];
  const rawComments = Array.isArray(fields.comment?.comments) ? fields.comment.comments : [];
  const comments = rawComments
    .map((c) => ({
      id: String(c.id || uid('cmt')),
      author: c.author?.displayName || 'Jira User',
      body: (typeof c.body === 'string' ? c.body : extractAdfText(c.body)).trim(),
      createdAt: c.created || nowIso(),
    }))
    .filter((c) => Boolean(c.body));

  const existing = db.jiraStories.find((s) => s.projectId === projectId && s.storyKey === key);
  if (existing) {
    existing.title = title;
    existing.description = desc;
    existing.jiraStatus = mappedStatus;
    existing.assignee = assignee;
    existing.comments = comments;
    if (acParsed.length > 0) existing.acceptanceCriteria = acParsed;
    existing.jiraUrl = `${baseUrl}/browse/${key}`;
    existing.source = 'jira';
    return existing;
  }

  const created = {
    id: uid('jira'),
    projectId,
    storyKey: key,
    title,
    description: desc,
    acceptanceCriteria: acParsed,
    comments,
    epic: epicFallback || key.split('-')[0] || 'Jira',
    sprint: 'Synced from Jira',
    assignee,
    jiraStatus: mappedStatus,
    jiraUrl: `${baseUrl}/browse/${key}`,
    source: 'jira',
    createdAt: nowIso(),
  };
  db.jiraStories.unshift(created);
  return created;
}

export function createJiraRouter() {
  const router = Router();

  router.post('/jira-stories', (req, res) => {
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
      jiraUrl.trim() && /^https?:\/\//i.test(jiraUrl.trim()) ? jiraUrl.trim() : '';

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
      source: 'manual',
      createdAt: nowIso(),
    };

    db.jiraStories.unshift(story);
    saveDb(db);
    res.status(201).json(story);
  });

  router.post('/jira-stories/:id/create-suite', (req, res) => {
    const db = loadDb();
    const story = db.jiraStories.find((j) => j.id === req.params.id);
    if (!story) return res.status(404).json({ error: 'Jira story not found' });

    const { suiteName, generateFromAC = true } = req.body || {};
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
          testFormat: 'steps',
          steps: [{ id: uid('step'), action: `Execute scenario for: ${ac}`, expected: ac }],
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

  router.post('/jira-config', (req, res) => {
    const db = loadDb();
    const {
      projectId,
      baseUrl = '',
      email = '',
      apiToken,
      defaultProjectKey = '',
      acceptanceCriteriaFieldId = '',
    } = req.body;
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
      acceptanceCriteriaFieldId: String(acceptanceCriteriaFieldId || '').trim(),
      lastSyncedAt: db.jiraConfigs[projectId]?.lastSyncedAt || '',
    };
    saveDb(db);
    res.json(sanitizeJiraConfig(db.jiraConfigs[projectId]));
  });

  router.post('/jira-config/test', async (req, res) => {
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

  // Fetch Jira Custom Fields for Acceptance Criteria mapping
  router.post('/jira-fields', async (req, res) => {
    const db = loadDb();
    const { projectId } = req.body || {};
    const saved = projectId ? db.jiraConfigs?.[projectId] : undefined;
    const baseUrl = normalizeBaseUrl(req.body.baseUrl || saved?.baseUrl);
    const email = String(req.body.email || saved?.email || '').trim();
    const rawToken = req.body.apiToken;
    const apiToken =
      rawToken && !String(rawToken).startsWith('••••') ? String(rawToken).trim() : decryptSecret(saved?.apiToken);

    if (!baseUrl || !email || !apiToken) {
      return res.status(400).json({ error: 'Jira Base URL, Email, and API Token are required to fetch fields.' });
    }

    try {
      const auth = Buffer.from(`${email}:${apiToken}`).toString('base64');
      let resp = await fetch(`${baseUrl}/rest/api/3/field`, {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      });
      if (resp.status === 404) {
        resp = await fetch(`${baseUrl}/rest/api/2/field`, {
          headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
        });
      }
      if (!resp.ok) {
        const text = await resp.text();
        return res.status(resp.status).json({ error: `Jira fields error (${resp.status}): ${text.slice(0, 180)}` });
      }
      const allFields = await resp.json();
      const customFields = (Array.isArray(allFields) ? allFields : [])
        .filter((f) => f.custom || /acceptance/i.test(String(f.name || '')))
        .map((f) => ({ id: f.id, name: f.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      res.json({ fields: customFields });
    } catch (err) {
      res.status(502).json({ error: `Failed to fetch Jira fields: ${err.message}` });
    }
  });

  // Paginated Jira Story Sync (including comments & optional Acceptance Criteria custom field)
  router.post('/jira-stories/sync', async (req, res) => {
    const db = loadDb();
    const { projectId, jiraProjectKey } = req.body;
    const cfg = projectId ? db.jiraConfigs?.[projectId] : undefined;
    const decryptedToken = decryptSecret(cfg?.apiToken);
    if (!cfg?.baseUrl || !cfg?.email || !decryptedToken) {
      return res.status(400).json({
        error: 'Jira is not configured for this project. Open Integrations & Settings to add its URL, email, and API token.',
      });
    }

    const studioProject = db.projects.find((p) => p.id === projectId);
    const targetKey = (jiraProjectKey || cfg.defaultProjectKey || studioProject?.key || '').trim().toUpperCase();
    if (!targetKey || !/^[A-Z0-9_]{1,20}$/.test(targetKey)) {
      return res.status(400).json({ error: 'A valid alphanumeric Jira Project Key (1-20 chars) is required to sync stories.' });
    }

    const acFieldId = cfg.acceptanceCriteriaFieldId && /^[a-zA-Z0-9_]+$/.test(cfg.acceptanceCriteriaFieldId)
      ? cfg.acceptanceCriteriaFieldId
      : '';
    const fieldList = ['summary', 'description', 'status', 'assignee', 'comment', ...(acFieldId ? [acFieldId] : [])].join(',');

    try {
      const jql = `project = "${targetKey}" AND issuetype = Story ORDER BY updated DESC`;
      const allIssues = await fetchJiraSearchIssues({
        baseUrl: cfg.baseUrl,
        email: cfg.email,
        apiToken: decryptedToken,
        jql,
        fieldList,
        maxPages: 4,
        pageSize: 50,
      });

      let syncedCount = 0;
      for (const issue of allIssues) {
        upsertJiraIssueIntoDb(db, {
          projectId,
          baseUrl: cfg.baseUrl,
          issue,
          acFieldId,
          epicFallback: targetKey,
        });
        syncedCount++;
      }

      db.jiraConfigs[projectId].lastSyncedAt = nowIso();
      saveDb(db);
      res.json({ ok: true, syncedCount });
    } catch (err) {
      res.status(err.status || 502).json({ error: `Jira sync error: ${err.message}` });
    }
  });

  // Targeted fetch for only specific Jira Story Keys or a custom JQL query
  router.post('/jira-stories/fetch-selected', async (req, res) => {
    const db = loadDb();
    const { projectId, storyKeys = [], jql: customJql = '' } = req.body || {};
    const cfg = projectId ? db.jiraConfigs?.[projectId] : undefined;
    const decryptedToken = decryptSecret(cfg?.apiToken);
    if (!cfg?.baseUrl || !cfg?.email || !decryptedToken) {
      return res.status(400).json({
        error: 'Jira is not configured for this project. Open Integrations & Settings to add its URL, email, and API token.',
      });
    }

    const cleanKeys = (Array.isArray(storyKeys) ? storyKeys : [])
      .map((k) => String(k || '').trim().toUpperCase())
      .filter((k) => /^[A-Z][A-Z0-9_]{0,19}-\d{1,8}$/.test(k))
      .slice(0, 25);

    let jql = '';
    if (cleanKeys.length > 0) {
      jql = `key in (${cleanKeys.map((k) => `"${k}"`).join(',')})`;
    } else if (String(customJql || '').trim()) {
      jql = String(customJql).trim().slice(0, 500);
    } else {
      return res.status(400).json({
        error: 'Provide valid Jira story keys (e.g., ECOM-204, ECOM-208) or a JQL filter.',
      });
    }

    const acFieldId = cfg.acceptanceCriteriaFieldId && /^[a-zA-Z0-9_]+$/.test(cfg.acceptanceCriteriaFieldId)
      ? cfg.acceptanceCriteriaFieldId
      : '';
    const fieldList = ['summary', 'description', 'status', 'assignee', 'comment', ...(acFieldId ? [acFieldId] : [])].join(',');

    try {
      const issues = await fetchJiraSearchIssues({
        baseUrl: cfg.baseUrl,
        email: cfg.email,
        apiToken: decryptedToken,
        jql,
        fieldList,
        maxPages: 1,
        pageSize: 25,
      });

      const stories = issues.map((issue) =>
        upsertJiraIssueIntoDb(db, {
          projectId,
          baseUrl: cfg.baseUrl,
          issue,
          acFieldId,
          epicFallback: cfg.defaultProjectKey || '',
        })
      );

      db.jiraConfigs[projectId].lastSyncedAt = nowIso();
      saveDb(db);
      res.json({ ok: true, fetchedCount: stories.length, stories });
    } catch (err) {
      res.status(err.status || 502).json({ error: `Jira targeted fetch error: ${err.message}` });
    }
  });

  // Export selected test cases (or a suite) to an .xlsx workbook and attach directly to a Jira issue
  router.post('/jira-stories/attach-excel', async (req, res) => {
    try {
      const db = loadDb();
      const { projectId, issueKey = '', testCaseIds, suiteId, addComment = true } = req.body || {};

    const cleanKey = String(issueKey || '').trim().toUpperCase();
    if (!projectId || !/^[A-Z][A-Z0-9_]{0,19}-\d{1,8}$/.test(cleanKey)) {
      return res.status(400).json({
        error: 'A valid projectId and Jira Issue Key (e.g., ECOM-204) are required.',
      });
    }

    const cfg = db.jiraConfigs?.[projectId];
    const decryptedToken = decryptSecret(cfg?.apiToken);
    if (!cfg?.baseUrl || !cfg?.email || !decryptedToken) {
      return res.status(400).json({
        error: 'Jira is not configured for this project. Open Integrations & Settings to configure it.',
      });
    }

    let cases = [];
    if (Array.isArray(testCaseIds) && testCaseIds.length > 0) {
      const idSet = new Set(testCaseIds);
      cases = db.testCases.filter((tc) => tc.projectId === projectId && idSet.has(tc.id));
    } else if (suiteId) {
      cases = db.testCases.filter((tc) => tc.projectId === projectId && tc.suiteId === suiteId);
    }

    if (cases.length === 0) {
      return res.status(400).json({ error: 'No test cases selected to attach.' });
    }

    const sanitizeCell = (v) => {
      const s = String(v ?? '');
      return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    };
    const suiteNameById = new Map(db.suites.map((s) => [s.id, s.name]));

    const rows = cases.map((tc) => ({
      CaseKey: tc.caseKey,
      Suite: sanitizeCell(suiteNameById.get(tc.suiteId) || ''),
      Title: sanitizeCell(tc.title),
      Description: sanitizeCell(tc.description),
      Preconditions: sanitizeCell(tc.preconditions),
      Priority: tc.priority,
      Type: tc.type,
      Status: tc.status,
      Tags: sanitizeCell((tc.tags || []).join(', ')),
      JiraStoryKey: sanitizeCell(tc.jiraStoryKey || cleanKey),
      TestFormat: tc.testFormat === 'gherkin' ? 'gherkin' : 'steps',
      Steps: sanitizeCell(
        tc.testFormat === 'gherkin'
          ? ''
          : (tc.steps || [])
              .map((st, idx) => `${idx + 1}. ${st.action}${st.expected ? ` => ${st.expected}` : ''}`)
              .join('\n')
      ),
      Gherkin: sanitizeCell(tc.testFormat === 'gherkin' ? tc.gherkin || '' : ''),
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 10 },
      { wch: 24 },
      { wch: 36 },
      { wch: 38 },
      { wch: 30 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 20 },
      { wch: 14 },
      { wch: 12 },
      { wch: 55 },
      { wch: 55 },
    ];
      XLSX.utils.book_append_sheet(wb, ws, 'TestCases');
      const arrayBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
      const fileName = `${cleanKey}_TestCases_${new Date().toISOString().slice(0, 10)}.xlsx`;

      const auth = Buffer.from(`${cfg.email}:${decryptedToken}`).toString('base64');
      const form = new FormData();
      form.append(
        'file',
        new Blob([arrayBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        fileName
      );

      let resp = await fetch(`${cfg.baseUrl}/rest/api/3/issue/${encodeURIComponent(cleanKey)}/attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'X-Atlassian-Token': 'no-check',
        },
        body: form,
      });

      if (resp.status === 404) {
        resp = await fetch(`${cfg.baseUrl}/rest/api/2/issue/${encodeURIComponent(cleanKey)}/attachments`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'X-Atlassian-Token': 'no-check',
          },
          body: form,
        });
      }

      if (!resp.ok) {
        const text = await resp.text();
        console.error(`[attach-excel] Jira returned ${resp.status}: ${text.slice(0, 300)}`);
        return res.status(resp.status).json({
          error: `Jira attachment failed (${resp.status}): ${text.slice(0, 220) || resp.statusText}`,
        });
      }

      if (addComment) {
        const commentText = `Attached ${cases.length} test case${cases.length === 1 ? '' : 's'} in ${fileName} from TestCraft Studio.`;
        await fetch(`${cfg.baseUrl}/rest/api/3/issue/${encodeURIComponent(cleanKey)}/comment`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            body: {
              type: 'doc',
              version: 1,
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: commentText }],
                },
              ],
            },
          }),
        }).catch(() => {
          // Non-fatal if comment permission differs from attachment permission
        });
      }

      res.json({
        ok: true,
        issueKey: cleanKey,
        fileName,
        count: cases.length,
        jiraUrl: `${cfg.baseUrl}/browse/${cleanKey}`,
      });
    } catch (err) {
      console.error('[attach-excel] Error:', err);
      res.status(502).json({ error: `Failed to attach Excel to Jira: ${err.message}` });
    }
  });

  return router;
}
