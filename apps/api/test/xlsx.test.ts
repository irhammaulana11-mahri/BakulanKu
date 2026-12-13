import { describe, expect, it } from 'vitest';
import { buildWorkbook } from '../src/xlsx';
import { unzip } from './unzip';

describe('buildWorkbook', () => {
  it('writes the parts a spreadsheet needs, one sheet part per sheet, and the zip reads back', () => {
    const files = unzip(buildWorkbook([{ name: 'A', rows: [['x', 'y'], ['a', 1]] }, { name: 'B', rows: [['z']] }]));
    expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
    expect(files['xl/workbook.xml']).toContain('<sheet name="A" sheetId="1" r:id="rId1"/>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<c r="B2" s="2"><v>1</v></c>');
  });

  it('keeps text as text: a leading "=" is never a formula, markup is escaped, control characters are dropped', () => {
    const sheet = unzip(buildWorkbook([{ name: 'A', rows: [['h'], ['+1'], ['-1'], ['@SUM(A1)'], ['\t=1'], ['=1+1 <b> & "q"\u0000\u0007']] }]))['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('=1+1 &lt;b&gt; &amp; &quot;q&quot;');
    expect([...sheet].some((char) => char.charCodeAt(0) < 9)).toBe(false);
  });

  it('cleans sheet names, names columns past Z, and skips empty cells', () => {
    const files = unzip(buildWorkbook([{ name: 'a/b?c*[d]:e'.padEnd(40, 'x'), rows: [['h', ...Array.from({ length: 27 }, () => null), 'AC']] }]));
    expect(files['xl/workbook.xml']).toContain(`name="a b c${' '.repeat(2)}d${' '.repeat(2)}e${'x'.repeat(20)}"`);
    expect(files['xl/worksheets/sheet1.xml']).toContain('r="AC1"');
  });

  it('writes a quantity with decimals as a number with its own format, and refuses text that is not a quantity', () => {
    const files = unzip(buildWorkbook([{ name: 'A', rows: [['h'], [{ quantity: '8.5' }, { quantity: '-0.25' }]] }]));
    expect(files['xl/worksheets/sheet1.xml']).toContain('<c r="A2" s="3"><v>8.5</v></c>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<c r="B2" s="3"><v>-0.25</v></c>');
    expect(files['xl/styles.xml']).toContain('formatCode="#,##0.###"');
    for (const bad of ['1,5', '=1', '1.2345', '', '1e3']) expect(() => buildWorkbook([{ name: 'A', rows: [['h'], [{ quantity: bad }]] }])).toThrow();
  });

  it('refuses a number a spreadsheet cannot hold exactly, and a workbook with no sheet', () => {
    expect(() => buildWorkbook([{ name: 'A', rows: [['h'], [2 ** 53]] }])).toThrow();
    expect(() => buildWorkbook([{ name: 'A', rows: [['h'], [1.5]] }])).toThrow();
    expect(() => buildWorkbook([])).toThrow();
  });

  it('gives the same bytes for the same input', () => {
    const rows = [['h'], ['v', 3]] as const;
    expect(buildWorkbook([{ name: 'A', rows: rows.map((r) => [...r]) }]).equals(buildWorkbook([{ name: 'A', rows: rows.map((r) => [...r]) }]))).toBe(true);
  });
});
