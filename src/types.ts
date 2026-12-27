export type Priority = 'Critical' | 'High' | 'Medium' | 'Low';
export type TestCaseType = 'Functional' | 'Regression' | 'Smoke' | 'Integration' | 'Security' | 'UI/UX';
export type TestCaseStatus = 'Draft' | 'Ready' | 'Deprecated';
export type MilestoneStatus = 'Upcoming' | 'Active' | 'Completed';
export type ExecutionStatus = 'Untested' | 'Passed' | 'Failed' | 'Blocked' | 'Skipped';
export type RecordedExecutionStatus = 'Passed' | 'Failed' | 'Blocked' | 'Skipped';
export type JiraStatus = 'To Do' | 'In Progress' | 'In Review' | 'Done';

export interface Project {
  id: string;
  name: string;
  key: string;
  description: string;
  color: string;
  createdAt: string;
}

export interface TestSuite {
  id: string;
  projectId: string;
  parentSuiteId?: string;
  name: string;
  description: string;
  jiraStoryId?: string;
  createdAt: string;
}

export interface TestStep {
  id: string;
  action: string;
  expected: string;
}

export interface TestCase {
  id: string;
  caseKey: string;
  projectId: string;
  suiteId: string;
  title: string;
  description: string;
  preconditions: string;
  priority: Priority;
  type: TestCaseType;
  status: TestCaseStatus;
  tags: string[];
  testFormat?: 'steps' | 'gherkin';
  gherkin?: string;
  steps: TestStep[];
  jiraStoryKey?: string;
  reviewComment?: string;
  needsExtension?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  description: string;
  targetDate: string;
  status: MilestoneStatus;
  createdAt: string;
}

export interface RegressionSuite {
  id: string;
  projectId: string;
  milestoneId: string;
  name: string;
  description: string;
  environment: string;
  createdAt: string;
}

export interface RegressionItem {
  id: string;
  regressionSuiteId: string;
  testCaseId: string;
  status: ExecutionStatus;
  lastExecutedAt?: string;
  executedBy?: string;
  notes?: string;
}

export interface ExecutionHistory {
  id: string;
  projectId: string;
  testCaseId: string;
  regressionSuiteId: string;
  regressionSuiteName: string;
  milestoneId: string;
  milestoneName: string;
  status: RecordedExecutionStatus;
  executedBy: string;
  executedAt: string;
  durationSec?: number;
  notes: string;
}

export interface JiraComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface JiraStory {
  id: string;
  projectId: string;
  storyKey: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  comments?: JiraComment[];
  epic: string;
  sprint: string;
  assignee: string;
  jiraStatus: JiraStatus;
  jiraUrl?: string;
  source?: 'jira' | 'manual';
  linkedSuiteId?: string;
  createdAt: string;
}

export interface JiraConfig {
  projectId?: string;
  baseUrl: string;
  email: string;
  apiTokenMasked?: string;
  hasToken?: boolean;
  defaultProjectKey?: string;
  acceptanceCriteriaFieldId?: string;
  lastSyncedAt?: string;
}

export type AiProviderId =
  | 'gemini'
  | 'claude'
  | 'openai'
  | 'copilot'
  | 'mscopilot'
  | 'amazonq'
  | 'local'
  | 'builtin';

export interface AiProviderSetting {
  model: string;
  baseUrl?: string;
  region?: string;
  hasKey?: boolean;
  apiKeyMasked?: string;
}

export interface AiIntegrationsConfig {
  defaultProvider: AiProviderId;
  gemini: AiProviderSetting;
  claude: AiProviderSetting;
  openai: AiProviderSetting;
  copilot: AiProviderSetting;
  mscopilot?: AiProviderSetting;
  amazonq?: AiProviderSetting;
  local?: AiProviderSetting;
}

export type KnowledgeCategory =
  | 'Feature Spec'
  | 'Architecture'
  | 'Business Rules'
  | 'API / Integration'
  | 'Known Constraints';

export interface KnowledgeDoc {
  id: string;
  projectId: string;
  folder?: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  updatedAt: string;
}

export interface StudioDatabase {
  projects: Project[];
  suites: TestSuite[];
  testCases: TestCase[];
  milestones: Milestone[];
  regressionSuites: RegressionSuite[];
  regressionItems: RegressionItem[];
  executionHistory: ExecutionHistory[];
  jiraStories: JiraStory[];
  jiraConfigs?: Record<string, JiraConfig>;
  aiConfig?: AiIntegrationsConfig;
  knowledgeDocs?: KnowledgeDoc[];
  nextCaseNumber: number;
}
