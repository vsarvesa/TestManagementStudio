import type { Priority, TestCase, TestCaseStatus, TestCaseType, TestStep, TestSuite } from '../types';

export interface ParsedExcelTestCase {
  title: string;
  description: string;
  preconditions: string;
  priority: Priority;
  type: TestCaseType;
  status: TestCaseStatus;
  tags: string[];
  jiraStoryKey?: string;
  testFormat?: 'steps' | 'gherkin';
  gherkin?: string;
  steps: TestStep[];
}

const VALID_PRIORITIES: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
const VALID_TYPES: TestCaseType[] = ['Functional', 'Regression', 'Smoke', 'Integration', 'Security', 'UI/UX'];
const VALID_STATUSES: TestCaseStatus[] = ['Ready', 'Draft', 'Deprecated'];

function normalizeEnum<T extends string>(val: unknown, allowed: T[], fallback: T): T {
  const s = String(val || '').trim().toLowerCase();
  const match = allowed.find((a) => a.toLowerCase() === s);
  return match || fallback;
}

function parseStepsCell(raw: unknown): TestStep[] {
  const text = String(raw || '').trim();
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      // Strip optional leading numbering like "1. " or "1) "
      const cleaned = line.replace(/^\d+[.)]\s*/, '');
      const arrowIdx = cleaned.indexOf('=>');
      if (arrowIdx !== -1) {
        return {
          id: `imp-st-${Date.now()}-${idx}`,
          action: cleaned.slice(0, arrowIdx).trim(),
          expected: cleaned.slice(arrowIdx + 2).trim(),
        };
      }
      return {
        id: `imp-st-${Date.now()}-${idx}`,
        action: cleaned,
        expected: '',
      };
    });
}

export async function downloadExcelTemplate() {
  const XLSX = await import('xlsx');
  const sampleRows = [
    {
      Title: 'Verify login with valid email and password',
      Description: 'Ensure an active user can sign in and land on the dashboard.',
      Preconditions: 'User account exists and is verified.',
      Priority: 'High',
      Type: 'Smoke',
      Status: 'Ready',
      Tags: 'auth, login, smoke',
      JiraStoryKey: 'AUTH-101',
      TestFormat: 'steps',
      Steps:
        '1. Navigate to /login => Login form renders\n2. Enter valid credentials and click Sign In => User is redirected to dashboard',
      Gherkin: '',
    },
    {
      Title: 'Verify invalid password shows inline error',
      Description: 'Ensure failed login displays a clear validation message without clearing email.',
      Preconditions: 'User is on /login page.',
      Priority: 'Medium',
      Type: 'Functional',
      Status: 'Ready',
      Tags: 'auth, negative',
      JiraStoryKey: '',
      TestFormat: 'gherkin',
      Steps: '',
      Gherkin:
        'Feature: Login Validation\n  Scenario: Invalid password shows inline error\n    Given the user is on the /login page\n    When the user enters a valid email and an incorrect password\n    Then an error banner "Invalid credentials" should appear',
    },
  ];

  const guideRows = [
    { Column: 'Title', Required: 'Yes', Format: 'Short descriptive test case title' },
    { Column: 'Description', Required: 'No', Format: 'Detailed objective of the test case' },
    { Column: 'Preconditions', Required: 'No', Format: 'Setup, test data, or state required before steps' },
    { Column: 'Priority', Required: 'No', Format: 'Critical | High | Medium | Low (default: Medium)' },
    { Column: 'Type', Required: 'No', Format: 'Functional | Regression | Smoke | Integration | Security | UI/UX' },
    { Column: 'Status', Required: 'No', Format: 'Ready | Draft | Deprecated (default: Ready)' },
    { Column: 'Tags', Required: 'No', Format: 'Comma-separated tags (e.g. smoke, checkout)' },
    { Column: 'JiraStoryKey', Required: 'No', Format: 'Optional Jira key (e.g. ECOM-204)' },
    { Column: 'TestFormat', Required: 'No', Format: 'steps | gherkin (default: steps)' },
    {
      Column: 'Steps',
      Required: 'No',
      Format: 'One step per line formatted as: Action => Expected Result (optional numbering like "1. " is supported)',
    },
    {
      Column: 'Gherkin',
      Required: 'No',
      Format: 'Cucumber BDD Feature / Scenario / Given-When-Then block (used when TestFormat is gherkin)',
    },
  ];

  const wb = XLSX.utils.book_new();
  const wsCases = XLSX.utils.json_to_sheet(sampleRows);
  wsCases['!cols'] = [
    { wch: 36 },
    { wch: 40 },
    { wch: 34 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 22 },
    { wch: 14 },
    { wch: 12 },
    { wch: 60 },
    { wch: 60 },
  ];
  XLSX.utils.book_append_sheet(wb, wsCases, 'TestCases');

  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 16 }, { wch: 10 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'FormatGuide');

  XLSX.writeFile(wb, 'TestCraft_Import_Template.xlsx');
}

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_ROWS = 500;
const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

function sanitizeSpreadsheetCell(value: string): string {
  const s = String(value || '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export async function parseExcelTestCases(file: File): Promise<ParsedExcelTestCase[]> {
  const lowerName = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    throw new Error('Unsupported file type. Only .xlsx, .xls, or .csv files are allowed.');
  }
  if (file.size === 0) {
    throw new Error('The uploaded file is empty.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File is too large. Maximum allowed size is 5 MB.');
  }

  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('The Excel file has no sheets.');
  }
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  if (rows.length > MAX_IMPORT_ROWS) {
    throw new Error(`Too many rows (${rows.length}). Maximum ${MAX_IMPORT_ROWS} test cases per import.`);
  }

  const parsed: ParsedExcelTestCase[] = [];
  for (const row of rows) {
    // Support case-insensitive column lookup
    const get = (key: string) => {
      const foundKey = Object.keys(row).find((k) => k.trim().toLowerCase() === key.toLowerCase());
      return foundKey ? row[foundKey] : '';
    };

    const title = String(get('Title') || '').trim().slice(0, 300);
    if (!title) continue;

    const tagsRaw = String(get('Tags') || '');
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 15);

    const jiraStoryKey = String(get('JiraStoryKey') || '').trim().toUpperCase().slice(0, 32) || undefined;
    const rawFormat = String(get('TestFormat') || '').trim().toLowerCase();
    const gherkinCol = String(get('Gherkin') || '').trim().slice(0, 8000);
    const stepsRaw = String(get('Steps') || '').trim();
    const isGherkin =
      rawFormat === 'gherkin' ||
      (!rawFormat && Boolean(gherkinCol)) ||
      (!rawFormat && /^(Feature:|Scenario:|Scenario Outline:)/i.test(stepsRaw));
    const gherkin = isGherkin ? gherkinCol || stepsRaw.slice(0, 8000) : '';

    parsed.push({
      title,
      description: String(get('Description') || '').trim().slice(0, 2000),
      preconditions: String(get('Preconditions') || '').trim().slice(0, 2000),
      priority: normalizeEnum(get('Priority'), VALID_PRIORITIES, 'Medium'),
      type: normalizeEnum(get('Type'), VALID_TYPES, 'Functional'),
      status: normalizeEnum(get('Status'), VALID_STATUSES, 'Ready'),
      tags,
      jiraStoryKey,
      testFormat: isGherkin ? 'gherkin' : 'steps',
      ...(gherkin ? { gherkin } : {}),
      steps: isGherkin ? [] : parseStepsCell(stepsRaw).slice(0, 50),
    });
  }

  return parsed;
}

export async function exportTestCasesToExcel(
  cases: TestCase[],
  suites: TestSuite[],
  projectKey: string
) {
  const XLSX = await import('xlsx');
  const suiteNameById = new Map(suites.map((s) => [s.id, s.name]));

  const rows = cases.map((tc) => ({
    CaseKey: tc.caseKey,
    Suite: sanitizeSpreadsheetCell(suiteNameById.get(tc.suiteId) || ''),
    Title: sanitizeSpreadsheetCell(tc.title),
    Description: sanitizeSpreadsheetCell(tc.description),
    Preconditions: sanitizeSpreadsheetCell(tc.preconditions),
    Priority: tc.priority,
    Type: tc.type,
    Status: tc.status,
    Tags: sanitizeSpreadsheetCell(tc.tags.join(', ')),
    JiraStoryKey: sanitizeSpreadsheetCell(tc.jiraStoryKey || ''),
    TestFormat: tc.testFormat === 'gherkin' ? 'gherkin' : 'steps',
    Steps: sanitizeSpreadsheetCell(
      tc.testFormat === 'gherkin'
        ? ''
        : tc.steps
            .map((st, idx) => `${idx + 1}. ${st.action}${st.expected ? ` => ${st.expected}` : ''}`)
            .join('\n')
    ),
    Gherkin: sanitizeSpreadsheetCell(tc.testFormat === 'gherkin' ? tc.gherkin || '' : ''),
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
  XLSX.writeFile(wb, `${projectKey}_TestCases_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportTestCasesToPdf(
  cases: TestCase[],
  suites: TestSuite[],
  projectName: string,
  projectKey: string
) {
  const { jsPDF } = await import('jspdf');
  const autoTableModule = await import('jspdf-autotable');
  const autoTable = autoTableModule.default;

  const suiteNameById = new Map(suites.map((s) => [s.id, s.name]));
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(15);
  doc.setTextColor(30, 41, 59);
  doc.text(`${projectName} (${projectKey}) — Exported Test Cases`, 40, 40);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated on ${new Date().toLocaleString()} • ${cases.length} test case${cases.length === 1 ? '' : 's'}`,
    40,
    56
  );

  const body = cases.map((tc) => [
    tc.caseKey,
    suiteNameById.get(tc.suiteId) || '-',
    tc.title,
    tc.priority,
    tc.preconditions || '-',
    tc.testFormat === 'gherkin' && tc.gherkin
      ? tc.gherkin
      : tc.steps.length > 0
        ? tc.steps.map((st, idx) => `${idx + 1}. ${st.action}${st.expected ? `\n   Expected: ${st.expected}` : ''}`).join('\n')
        : '-',
  ]);

  autoTable(doc, {
    startY: 70,
    head: [['Key', 'Suite', 'Title', 'Priority', 'Preconditions', 'Steps & Expected Results']],
    body,
    styles: {
      fontSize: 8,
      cellPadding: 5,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: 'bold' },
      1: { cellWidth: 95 },
      2: { cellWidth: 145 },
      3: { cellWidth: 52 },
      4: { cellWidth: 130 },
      5: { cellWidth: 'auto' },
    },
  });

  doc.save(`${projectKey}_TestCases_${new Date().toISOString().slice(0, 10)}.pdf`);
}
