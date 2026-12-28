import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  resolve(process.cwd(), 'public/static/file-preview/file-preview-xlsx.js'),
  'utf8',
);

type XlsxWindow = Window & {
  JSZip: typeof JSZip;
  normalizeXlsxComments?: (buffer: ArrayBuffer) => Promise<ArrayBuffer | null>;
  eval(script: string): unknown;
};

function loadHelper(): XlsxWindow {
  const win = window as unknown as XlsxWindow;
  win.JSZip = JSZip;
  win.eval(source);
  return win;
}

describe('静态预览 xlsx 批注兼容', () => {
  it('把 openpyxl 批注改成预览库能索引的路径', async () => {
    const win = loadHelper();
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      '<Types><Override PartName="/xl/comments/comment1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/></Types>',
    );
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="/xl/comments/comment1.xml" Id="comments"/><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="/xl/drawings/commentsDrawing1.vml" Id="anysvml"/></Relationships>',
    );
    zip.file(
      'xl/comments/comment1.xml',
      '<comments><commentList><comment ref="A1"><text><t>用来分组展示</t></text></comment></commentList></comments>',
    );
    zip.file('xl/drawings/commentsDrawing1.vml', '<xml>vml</xml>');
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });

    const normalized = await win.normalizeXlsxComments?.(buffer);
    expect(normalized).toBeTruthy();
    const next = await JSZip.loadAsync(normalized as ArrayBuffer);
    expect(next.file('xl/comments/comment1.xml')).toBeNull();
    expect(await next.file('xl/comments1.xml')?.async('string')).toContain(
      '<r><t>用来分组展示</t></r>',
    );
    expect(next.file('xl/drawings/vmlDrawing1.vml')).toBeTruthy();
    const rels = await next
      .file('xl/worksheets/_rels/sheet1.xml.rels')
      ?.async('string');
    expect(rels).toContain('Target="../comments1.xml"');
    expect(rels).toContain('Target="../drawings/vmlDrawing1.vml"');
  });

  it('已经是预览库路径时不改原文件', async () => {
    const win = loadHelper();
    const zip = new JSZip();
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/></Relationships>',
    );
    zip.file('xl/comments1.xml', '<comments></comments>');
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    expect(await win.normalizeXlsxComments?.(buffer)).toBeNull();
  });
});
