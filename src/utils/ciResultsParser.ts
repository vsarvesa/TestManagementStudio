import type { RecordedExecutionStatus } from '../types';

export interface ParsedCiTestResult {
  name: string;
  status: RecordedExecutionStatus;
  durationSec?: number;
  notes?: string;
}

const MAX_CI_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Parses JUnit XML, TestNG XML (`testng-results.xml`), or Cucumber JSON report files
 * into normalized test execution results.
 */
export async function parseCiReportFile(file: File): Promise<{
  format: 'JUnit XML' | 'TestNG XML' | 'Cucumber JSON';
  results: ParsedCiTestResult[];
}> {
  if (file.size > MAX_CI_FILE_BYTES) {
    throw new Error('CI report file exceeds the 5 MB size limit.');
  }
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xml') && !lowerName.endsWith('.json')) {
    throw new Error('Unsupported file format. Upload a .xml (JUnit / TestNG) or .json (Cucumber) report.');
  }

  const text = await file.text();
  if (lowerName.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
    return { format: 'Cucumber JSON', results: parseCucumberJson(text) };
  }

  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Invalid XML file. Could not parse CI report.');
  }

  // TestNG XML uses <testng-results> and <test-method>
  if (doc.querySelector('testng-results') || doc.querySelectorAll('test-method').length > 0) {
    return { format: 'TestNG XML', results: parseTestNgXml(doc) };
  }

  // JUnit XML uses <testsuite> / <testcase>
  if (doc.querySelectorAll('testcase').length > 0) {
    return { format: 'JUnit XML', results: parseJUnitXml(doc) };
  }

  throw new Error('No <testcase> (JUnit), <test-method> (TestNG), or Cucumber scenarios found in report.');
}

function parseJUnitXml(doc: Document): ParsedCiTestResult[] {
  const nodes = Array.from(doc.querySelectorAll('testcase'));
  return nodes.map((node) => {
    const name = node.getAttribute('name') || 'Unnamed Test';
    const timeAttr = node.getAttribute('time');
    const durationSec = timeAttr ? Math.max(0, Math.round(Number(timeAttr))) : undefined;
    const failure = node.querySelector('failure');
    const error = node.querySelector('error');
    const skipped = node.querySelector('skipped');

    let status: RecordedExecutionStatus = 'Passed';
    let notes = '';
    if (failure || error) {
      status = 'Failed';
      const errNode = failure || error;
      notes = errNode?.getAttribute('message') || errNode?.textContent?.trim().slice(0, 400) || 'Assertion failed';
    } else if (skipped) {
      status = 'Skipped';
      notes = skipped.getAttribute('message') || 'Skipped in CI run';
    }

    return { name, status, durationSec, notes };
  });
}

function parseTestNgXml(doc: Document): ParsedCiTestResult[] {
  const nodes = Array.from(doc.querySelectorAll('test-method')).filter(
    (n) => n.getAttribute('is-config') !== 'true'
  );
  return nodes.map((node) => {
    const name = node.getAttribute('name') || 'Unnamed TestNG Method';
    const rawStatus = (node.getAttribute('status') || '').toUpperCase();
    const durationMs = Number(node.getAttribute('duration-ms') || 0);
    const durationSec = durationMs > 0 ? Math.max(1, Math.round(durationMs / 1000)) : undefined;
    const msgNode = node.querySelector('exception > message');

    let status: RecordedExecutionStatus = 'Passed';
    if (rawStatus === 'FAIL') status = 'Failed';
    else if (rawStatus === 'SKIP') status = 'Skipped';

    return {
      name,
      status,
      durationSec,
      notes: msgNode?.textContent?.trim().slice(0, 400) || '',
    };
  });
}

function parseCucumberJson(text: string): ParsedCiTestResult[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON file. Could not parse Cucumber report.');
  }
  if (!Array.isArray(data)) {
    throw new Error('Cucumber JSON report must be an array of features.');
  }

  const results: ParsedCiTestResult[] = [];
  for (const feature of data) {
    const elements = Array.isArray((feature as { elements?: unknown[] })?.elements)
      ? ((feature as { elements: Array<{ name?: string; type?: string; steps?: Array<{ result?: { status?: string; duration?: number; error_message?: string } }> }> }).elements)
      : [];
    for (const el of elements) {
      if (el.type === 'background') continue;
      const steps = Array.isArray(el.steps) ? el.steps : [];
      let status: RecordedExecutionStatus = 'Passed';
      let totalNs = 0;
      let errMsg = '';

      for (const st of steps) {
        const stStatus = (st.result?.status || '').toLowerCase();
        if (st.result?.duration) totalNs += Number(st.result.duration) || 0;
        if (stStatus === 'failed') {
          status = 'Failed';
          errMsg = st.result?.error_message?.slice(0, 400) || 'Cucumber step failed';
          break;
        }
        if (stStatus === 'skipped' || stStatus === 'pending' || stStatus === 'undefined') {
          if (status === 'Passed') status = 'Skipped';
        }
      }

      results.push({
        name: el.name || 'Unnamed Scenario',
        status,
        durationSec: totalNs > 0 ? Math.max(1, Math.round(totalNs / 1e9)) : undefined,
        notes: errMsg,
      });
    }
  }

  if (results.length === 0) {
    throw new Error('No Cucumber scenarios found in JSON report.');
  }
  return results;
}
