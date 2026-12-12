import { describe, it, expect } from 'vitest';
import { junitCounts, validatedCounts, xmlLimit } from './junit';

describe('Local test reports', () => {
  it('reads nested suites with different status styles and discards all log and path data', () => {
    const xml = `<?xml version="1.0"?>
    <testsuites tests="5" failures="1" errors="1" skipped="1">
      <testsuite tests="3">
        <testcase name="private-user" file="c:/example"><system-out>private</system-out></testcase>
        <testcase name="private-err"><error>Private details</error></testcase>
        <testcase name="private-skip"><skipped /></testcase>
      </testsuite>
      <testsuite tests="2">
        <testcase status="run"><failure>private file</failure></testcase>
        <testcase status="passed"/>
      </testsuite>
    </testsuites>`;
    expect(junitCounts(xml)).toEqual({ passed: 2, failed: 2, skipped: 1 });
  });
  it('checks the expected example names even when the total and number of passes match', () => {
    const source = '<testsuite><testcase name="a"/><testcase name="b"/></testsuite>';
    expect(junitCounts(source, ['b', 'a'])).toEqual({ passed: 2, failed: 0, skipped: 0 });
    for (const names of [['a'], ['a', 'c'], ['a', 'b', 'c']])
      expect(() => junitCounts(source, names)).toThrow();
    expect(() => junitCounts(source.replace('"b"', '"a"'), ['a', 'b'])).toThrow();
  });
  it('accepts the self-contained checkout checker and namespaced test cases', () => {
    expect(
      junitCounts(
        '<testsuite name="checkout" tests="2" failures="1"><testcase name="one"/><testcase name="two"><failure message="Unexpected outcome"/></testcase></testsuite>',
      ),
    ).toEqual({ passed: 1, failed: 1, skipped: 0 });
    expect(junitCounts('<s:testsuite xmlns:s="urn:example"><s:testcase/></s:testsuite>')).toEqual({
      passed: 1,
      failed: 0,
      skipped: 0,
    });
  });
  it.each([
    'not xml',
    '<testsuites/>',
    '<testsuite tests="0"/>',
    '<root><testcase/></root>',
    '<testsuite tests="2"><testcase/></testsuite>',
    '<testsuite failures="0"><testcase><failure/></testcase></testsuite>',
    '<testsuite><testcase status="pending"/></testsuite>',
    '<testsuite><log><testcase/></log></testsuite>',
    '<!DOCTYPE testsuite><testsuite><testcase/></testsuite>',
    '<?xml-stylesheet href="invalid"?><testsuite><testcase/></testsuite>',
  ])('rejects invalid, ambiguous or incomplete input %s', (xml) => expect(() => junitCounts(xml)).toThrow());
  it('limits file size, nesting and numeric counts', () => {
    expect(() => junitCounts(' '.repeat(xmlLimit + 1))).toThrow();
    expect(() => junitCounts('<testsuite>'.repeat(40) + '<testcase/>' + '</testsuite>'.repeat(40))).toThrow();
    for (const passed of ['0', null, -1, 1.2, 100001, 0]) {
      expect(() => validatedCounts({ passed, skipped: 0, failed: 0 })).toThrow();
    }
  });
});
