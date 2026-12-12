// Parse a test artifact as data. Only bounded totals can enter a result.
// Suite names, command lines, output, paths and failure text are discarded.
export const xmlLimit = 2 * 1024 * 1024;
const limit = 100000;

export function validatedCounts(input) {
  const { passed, failed, skipped } = input || {};
  const total = passed + failed + skipped;
  if (![passed, failed, skipped].every((n) => Number.isSafeInteger(n) && n >= 0) || !total || total > limit) {
    throw new Error('Invalid test counts');
  }
  return { passed, failed, skipped };
}

function verifyNumber(node, key, observed) {
  if (!node.hasAttribute(key)) return;
  const value = node.getAttribute(key);
  if (!/^\d+$/.test(value) || Number(value) !== observed) throw new Error('Inconsistent test counts');
}

export function junitCounts(xml, expectedNames) {
  if (typeof xml !== 'string' || xml.length > xmlLimit || /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))
    throw new Error('Invalid test report');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (
    !['testsuites', 'testsuite'].includes(root?.localName) ||
    doc.getElementsByTagNameNS('*', 'parsererror').length
  )
    throw new Error('Invalid JUnit document');
  // Evaluate nested suites once. Checking declared counts catches incomplete
  // artifacts, including a run aborted before all test cases were written.
  function readSuite(node, depth) {
    if (depth > 32) throw new Error('Too many nested suites');
    const counts = { tests: 0, failures: 0, errors: 0, skipped: 0 };
    for (const item of node.children) {
      if (item.localName === 'testsuite') {
        const child = readSuite(item, depth + 1);
        for (const name of Object.keys(counts)) counts[name] += child[name];
      } else if (item.localName === 'testcase') {
        counts.tests++;
        const children = Array.from(item.children, (el) => el.localName);
        const state = (item.getAttribute('status') || '').toLowerCase();
        if (children.includes('error') || state === 'error') counts.errors++;
        else if (children.includes('failure') || ['failure', 'fail', 'failed'].includes(state))
          counts.failures++;
        else if (children.includes('skipped') || ['notrun', 'skipped', 'disabled', 'ignored'].includes(state))
          counts.skipped++;
        else if (!['', 'success', 'pass', 'passed', 'run', 'completed'].includes(state))
          throw new Error('Unknown test state');
      }
    }
    for (const [key, num] of Object.entries(counts)) verifyNumber(node, key, num);
    return counts;
  }
  const { tests, failures, errors, skipped } = readSuite(root, 0);
  const cases = doc.getElementsByTagNameNS('*', 'testcase');
  if (cases.length !== tests) throw new Error('Uncounted test cases');
  if (expectedNames) {
    // A green XML file from an unrelated project cannot attest to the starter.
    // Names are used only during validation, never copied into a result.
    const seen = new Set(Array.from(cases, (node) => node.getAttribute('name')));
    if (expectedNames.length !== tests || !expectedNames.every((name) => seen.has(name)))
      throw new Error('Unexpected checks for the starter');
  }
  return validatedCounts({ passed: tests - failures - errors - skipped, failed: failures + errors, skipped });
}
