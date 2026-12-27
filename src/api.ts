import type {
  StudioDatabase,
  Project,
  TestSuite,
  TestCase,
  Milestone,
  RegressionSuite,
  JiraStory,
  JiraConfig,
  AiIntegrationsConfig,
  AiProviderId,
  KnowledgeDoc,
  KnowledgeCategory,
  RecordedExecutionStatus,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

export const api = {
  getStudio: () => request<StudioDatabase>('/api/studio'),
  resetDemo: () => request<StudioDatabase>('/api/reset-demo', { method: 'POST' }),

  // Projects
  createProject: (data: { name: string; key: string; description: string; color: string }) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(data) }),
  deleteProject: (id: string) => request<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  // Suites
  createSuite: (data: {
    projectId: string;
    parentSuiteId?: string;
    name: string;
    description: string;
    jiraStoryId?: string;
  }) => request<TestSuite>('/api/suites', { method: 'POST', body: JSON.stringify(data) }),
  deleteSuite: (id: string) => request<{ ok: boolean }>(`/api/suites/${id}`, { method: 'DELETE' }),

  // Test Cases
  createTestCase: (data: Partial<TestCase> & { projectId: string; suiteId: string; title: string }) =>
    request<TestCase>('/api/testcases', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreateTestCases: (data: {
    projectId: string;
    suiteId: string;
    items: Array<Partial<TestCase> & { title: string }>;
  }) =>
    request<{ count: number; created: TestCase[] }>('/api/testcases/bulk', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateTestCase: (id: string, data: Partial<TestCase>) =>
    request<TestCase>(`/api/testcases/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteTestCase: (id: string) => request<{ ok: boolean }>(`/api/testcases/${id}`, { method: 'DELETE' }),
  moveTestCases: (testCaseIds: string[], targetSuiteId: string) =>
    request<{ ok: boolean; movedCount: number }>('/api/testcases/move', {
      method: 'POST',
      body: JSON.stringify({ testCaseIds, targetSuiteId }),
    }),

  // Milestones
  createMilestone: (data: {
    projectId: string;
    name: string;
    description: string;
    targetDate: string;
    status: string;
  }) => request<Milestone>('/api/milestones', { method: 'POST', body: JSON.stringify(data) }),
  updateMilestone: (id: string, data: Partial<Milestone>) =>
    request<Milestone>(`/api/milestones/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteMilestone: (id: string) => request<{ ok: boolean }>(`/api/milestones/${id}`, { method: 'DELETE' }),

  // Regression Suites
  createRegressionSuite: (data: {
    projectId: string;
    milestoneId: string;
    name: string;
    description: string;
    environment: string;
  }) => request<RegressionSuite>('/api/regression-suites', { method: 'POST', body: JSON.stringify(data) }),
  deleteRegressionSuite: (id: string) =>
    request<{ ok: boolean }>(`/api/regression-suites/${id}`, { method: 'DELETE' }),
  addCasesToRegression: (regressionSuiteId: string, testCaseIds: string[]) =>
    request<{ count: number }>(`/api/regression-suites/${regressionSuiteId}/items`, {
      method: 'POST',
      body: JSON.stringify({ testCaseIds }),
    }),
  removeRegressionItem: (itemId: string) =>
    request<{ ok: boolean }>(`/api/regression-items/${itemId}`, { method: 'DELETE' }),
  executeRegressionItem: (
    itemId: string,
    data: { status: RecordedExecutionStatus; executedBy: string; notes: string; durationSec?: number }
  ) =>
    request(`/api/regression-items/${itemId}/execute`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Jira User Stories
  createJiraStory: (data: {
    projectId: string;
    storyKey: string;
    title: string;
    description: string;
    acceptanceCriteria: string[];
    epic: string;
    sprint: string;
    assignee: string;
    jiraStatus: string;
    jiraUrl?: string;
  }) => request<JiraStory>('/api/jira-stories', { method: 'POST', body: JSON.stringify(data) }),
  createSuiteFromJiraStory: (storyId: string, data?: { suiteName?: string; generateFromAC?: boolean }) =>
    request<{ suite: TestSuite; createdCases: TestCase[] }>(`/api/jira-stories/${storyId}/create-suite`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  saveJiraConfig: (data: {
    projectId: string;
    baseUrl: string;
    email: string;
    apiToken?: string;
    defaultProjectKey?: string;
    acceptanceCriteriaFieldId?: string;
  }) => request<JiraConfig>('/api/jira-config', { method: 'POST', body: JSON.stringify(data) }),
  testJiraConfig: (data: { projectId: string; baseUrl: string; email: string; apiToken?: string }) =>
    request<{ ok: boolean; displayName: string; emailAddress: string }>('/api/jira-config/test', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  fetchJiraFields: (data: { projectId: string; baseUrl?: string; email?: string; apiToken?: string }) =>
    request<{ fields: Array<{ id: string; name: string; custom?: boolean }> }>('/api/jira-fields', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  syncJiraStories: (data: { projectId: string; jiraProjectKey?: string }) =>
    request<{ ok: boolean; syncedCount: number }>('/api/jira-stories/sync', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  fetchSelectedJiraStories: (data: { projectId: string; storyKeys?: string[]; jql?: string }) =>
    request<{ ok: boolean; fetchedCount: number; stories: JiraStory[] }>('/api/jira-stories/fetch-selected', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  pushTestCasesToJiraExcel: (data: {
    projectId: string;
    issueKey: string;
    testCaseIds?: string[];
    suiteId?: string;
    addComment?: boolean;
  }) =>
    request<{ ok: boolean; issueKey: string; fileName: string; count: number; jiraUrl: string }>(
      '/api/jira-stories/attach-excel',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  saveAiConfig: (data: {
    defaultProvider: AiProviderId;
    gemini: { model: string; apiKey?: string };
    claude: { model: string; apiKey?: string };
    openai: { model: string; apiKey?: string };
    copilot: { model: string; apiKey?: string };
    mscopilot?: { model: string; baseUrl?: string; apiKey?: string };
    amazonq?: { model: string; region?: string; baseUrl?: string; apiKey?: string };
    local?: { baseUrl: string; model: string };
  }) => request<AiIntegrationsConfig>('/api/ai-config', { method: 'POST', body: JSON.stringify(data) }),
  fetchAiModels: (data: {
    provider: 'gemini' | 'claude' | 'openai' | 'copilot' | 'mscopilot' | 'amazonq' | 'local';
    apiKey?: string;
    baseUrl?: string;
    region?: string;
  }) =>
    request<{ models: Array<{ id: string; name: string }> }>('/api/ai-models', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  generateCasesFromJiraStory: (
    storyId: string,
    data: {
      provider: AiProviderId;
      format?: 'steps' | 'gherkin';
      depthPreset?: 'smoke' | 'standard' | 'deep' | 'security';
      includeTestData?: boolean;
      contextSuiteIds: string[];
      contextTestCaseIds?: string[];
      knowledgeDocIds?: string[];
      extraInstructions?: string;
    },
    signal?: AbortSignal
  ) =>
    request<{
      provider: string;
      model: string;
      generatedCases: Array<Partial<TestCase> & { title: string }>;
    }>(`/api/jira-stories/${storyId}/generate-cases`, {
      method: 'POST',
      body: JSON.stringify(data),
      signal,
    }),
  generateCasesFromRequirement: (
    data: {
      requirementTitle: string;
      requirementText: string;
      provider: AiProviderId;
      format?: 'steps' | 'gherkin';
      depthPreset?: 'smoke' | 'standard' | 'deep' | 'security';
      includeTestData?: boolean;
      contextSuiteIds: string[];
      contextTestCaseIds?: string[];
      knowledgeDocIds?: string[];
      extraInstructions?: string;
    },
    signal?: AbortSignal
  ) =>
    request<{
      provider: string;
      model: string;
      generatedCases: Array<Partial<TestCase> & { title: string }>;
    }>('/api/ai/generate-cases', {
      method: 'POST',
      body: JSON.stringify(data),
      signal,
    }),
  refineGeneratedCase: (data: {
    provider: AiProviderId;
    format?: 'steps' | 'gherkin';
    testCase: Partial<TestCase> & { title: string };
    instruction: string;
  }) =>
    request<{
      provider: string;
      model: string;
      refinedCase: Partial<TestCase> & { title: string };
    }>('/api/ai/refine-case', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  generateKnowledgeFromStory: (
    storyId: string,
    data: { provider: AiProviderId; mode: 'new' | 'extend'; targetDocId?: string }
  ) =>
    request<{ provider: string; model: string; content: string }>(
      `/api/jira-stories/${storyId}/generate-knowledge`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  // Project Knowledge Base
  createKnowledgeDoc: (data: {
    projectId: string;
    folder?: string;
    title: string;
    category: KnowledgeCategory;
    content: string;
  }) => request<KnowledgeDoc>('/api/knowledge', { method: 'POST', body: JSON.stringify(data) }),
  updateKnowledgeDoc: (id: string, data: Partial<KnowledgeDoc>) =>
    request<KnowledgeDoc>(`/api/knowledge/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteKnowledgeDoc: (id: string) => request<{ ok: boolean }>(`/api/knowledge/${id}`, { method: 'DELETE' }),
};
