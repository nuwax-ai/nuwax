import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  extractXlsxImages,
  imagesFromPreviewer,
  normalizeXlsxComments,
  normalizeXlsxPackage,
  omitXlsxDrawings,
  placeXlsxImage,
  readXlsxPreviewSheets,
  restoreXlsxPreviewFontSize,
} from './xlsxSheetImages';

const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

function relationships(
  rows: Array<{ id: string; kind: string; target: string }>,
): string {
  return `<Relationships xmlns="${RELS_NS}">${rows
    .map(
      (row) =>
        `<Relationship Id="${row.id}" Type="${OFFICE_NS}/${row.kind}" Target="${row.target}"/>`,
    )
    .join('')}</Relationships>`;
}

async function workbookWithImage(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<Types><Override PartName="/xl/drawings/drawing1.xml" ContentType="drawing"/></Types>',
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="第一页" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    relationships([
      { id: 'rId1', kind: 'worksheet', target: 'worksheets/sheet1.xml' },
    ]),
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet><sheetData><c r="A1"><v>1</v></c></sheetData><drawing r:id="rId1"/></worksheet>',
  );
  zip.file(
    'xl/worksheets/_rels/sheet1.xml.rels',
    relationships([
      { id: 'rId1', kind: 'drawing', target: '../drawings/drawing1.xml' },
    ]),
  );
  zip.file(
    'xl/drawings/drawing1.xml',
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <xdr:twoCellAnchor>
        <xdr:from><xdr:col>1</xdr:col><xdr:colOff>12700</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
        <xdr:to><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>4</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
        <xdr:pic><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic>
      </xdr:twoCellAnchor>
    </xdr:wsDr>`,
  );
  zip.file(
    'xl/drawings/_rels/drawing1.xml.rels',
    relationships([
      { id: 'rId1', kind: 'image', target: '../media/image1.png' },
    ]),
  );
  zip.file('xl/media/image1.png', PNG);
  return zip.generateAsync({ type: 'arraybuffer' });
}

describe('xlsx 图片解析', () => {
  it('没有绘图时不改原文件', async () => {
    const zip = new JSZip();
    zip.file('xl/workbook.xml', '<workbook></workbook>');
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><c r="A1"><v>1</v></c></sheetData></worksheet>',
    );
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    expect(await omitXlsxDrawings(buffer)).toBeNull();
    expect(await extractXlsxImages(buffer)).toEqual([]);
  });

  it('抽出浮动图片，并只在副本里去掉绘图', async () => {
    const buffer = await workbookWithImage();
    const images = await extractXlsxImages(buffer);
    expect(images).toHaveLength(1);
    expect(images[0].anchor).toMatchObject({
      fromCol: 1,
      fromColOff: 12700,
      fromRow: 2,
      toCol: 3,
      toRow: 4,
    });
    expect(Array.from(images[0].bytes)).toEqual(Array.from(PNG));

    const stripped = await omitXlsxDrawings(buffer);
    expect(stripped).toBeTruthy();
    expect(stripped).not.toBe(buffer);
    const zip = await JSZip.loadAsync(stripped as ArrayBuffer);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
    expect(sheet).toContain('<v>1</v>');
    expect(sheet).not.toContain('<drawing');
    expect(zip.file('xl/drawings/drawing1.xml')).toBeNull();
  });

  it('插件字节完整时不重复叠图，ArrayBuffer 图片仍取出', () => {
    const exact = new Uint8Array(PNG);
    expect(
      imagesFromPreviewer({
        mediasSource: [{ extension: 'png', buffer: exact }],
        workbookDataSource: [
          {
            _media: [
              {
                type: 'image',
                imageId: 0,
                range: {
                  tl: { nativeCol: 0, nativeRow: 0 },
                  ext: { width: 40, height: 20 },
                },
              },
            ],
          },
        ],
      }),
    ).toEqual([]);

    const detached = PNG.buffer.slice(0);
    const images = imagesFromPreviewer({
      mediasSource: [{ extension: 'png', buffer: detached }],
      workbookDataSource: [
        {
          _media: [
            {
              type: 'image',
              imageId: 0,
              range: {
                tl: { nativeCol: 1, nativeColOff: 12700, nativeRow: 2 },
                br: { nativeCol: 3, nativeRow: 4 },
              },
            },
          ],
        },
      ],
    });
    expect(images).toHaveLength(1);
    expect(images[0].anchor).toMatchObject({ fromCol: 1, toCol: 3, toRow: 4 });
  });

  it('按已渲染的列宽和行高换算图片位置', () => {
    const metrics = {
      getColWidth: () => 100,
      getRowHeight: () => 20,
    };
    expect(
      placeXlsxImage(
        {
          fromCol: 1,
          fromColOff: 12700,
          fromRow: 2,
          fromRowOff: 0,
          toCol: 3,
          toColOff: 0,
          toRow: 4,
          toRowOff: 0,
        },
        metrics,
      ),
    ).toEqual({ left: 101, top: 40, width: 199, height: 40 });
  });
});

describe('xlsx 批注路径', () => {
  it('把 openpyxl 批注改成预览库能索引的路径，并保留批注正文', async () => {
    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      '<Types><Override PartName="/xl/comments/comment1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/></Types>',
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><c r="A1" t="inlineStr"><is><t>一级类目</t></is></c></sheetData><legacyDrawing r:id="anysvml"/></worksheet>',
    );
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      relationships([
        {
          id: 'comments',
          kind: 'comments',
          target: '/xl/comments/comment1.xml',
        },
        {
          id: 'anysvml',
          kind: 'vmlDrawing',
          target: '/xl/drawings/commentsDrawing1.vml',
        },
      ]),
    );
    zip.file(
      'xl/comments/comment1.xml',
      '<comments><commentList><comment ref="A1"><text><t>用来分组展示</t></text></comment></commentList></comments>',
    );
    zip.file('xl/drawings/commentsDrawing1.vml', '<xml>vml</xml>');
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });

    const normalized = await normalizeXlsxComments(buffer);
    expect(normalized).toBeTruthy();
    const next = await JSZip.loadAsync(normalized as ArrayBuffer);
    expect(next.file('xl/comments/comment1.xml')).toBeNull();
    expect(await next.file('xl/comments1.xml')?.async('string')).toContain(
      '<r><t>用来分组展示</t></r>',
    );
    expect(next.file('xl/drawings/commentsDrawing1.vml')).toBeNull();
    expect(next.file('xl/drawings/vmlDrawing1.vml')).toBeTruthy();
    const rels = await next
      .file('xl/worksheets/_rels/sheet1.xml.rels')
      ?.async('string');
    expect(rels).toContain('Target="../comments1.xml"');
    expect(rels).toContain('Target="../drawings/vmlDrawing1.vml"');
    const types = await next.file('[Content_Types].xml')?.async('string');
    expect(types).toContain('PartName="/xl/comments1.xml"');
    expect(types).not.toContain('PartName="/xl/comments/comment1.xml"');
    const sheet = await next.file('xl/worksheets/sheet1.xml')?.async('string');
    expect(sheet).toContain('一级类目');
  });

  it('已经是预览库路径时不改原文件', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      relationships([
        { id: 'rId2', kind: 'comments', target: '../comments1.xml' },
        {
          id: 'rId3',
          kind: 'vmlDrawing',
          target: '../drawings/vmlDrawing1.vml',
        },
      ]),
    );
    zip.file('xl/comments1.xml', '<comments></comments>');
    zip.file('xl/drawings/vmlDrawing1.vml', '<xml></xml>');
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    expect(await normalizeXlsxComments(buffer)).toBeNull();
  });

  it('补上预览库才能读到的批注富文本', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      relationships([
        { id: 'rId2', kind: 'comments', target: '../comments1.xml' },
      ]),
    );
    zip.file(
      'xl/comments1.xml',
      '<comments><comment ref="A1"><text><t>用来分组展示</t></text></comment></comments>',
    );
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const normalized = await normalizeXlsxComments(buffer);
    expect(normalized).toBeTruthy();
    const next = await JSZip.loadAsync(normalized as ArrayBuffer);
    expect(await next.file('xl/comments1.xml')?.async('string')).toContain(
      '<r><t>用来分组展示</t></r>',
    );
  });
});

describe('xlsx 包结构兼容', () => {
  const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

  async function prefixedWorkbook(): Promise<ArrayBuffer> {
    const zip = new JSZip();
    zip.file(
      '_rels/.rels',
      `<Relationships xmlns="${RELS_NS}"><Relationship Type="${OFFICE_NS}/officeDocument" Target="/xl/workbook.xml" Id="rId1"/></Relationships>`,
    );
    zip.file(
      'xl/workbook.xml',
      `<x:workbook xmlns:x="${MAIN_NS}"><x:sheets><x:sheet name="规则表" sheetId="1" r:id="rId1" xmlns:r="${OFFICE_NS}"/></x:sheets></x:workbook>`,
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      relationships([
        { id: 'rId1', kind: 'worksheet', target: '/xl/worksheets/sheet1.xml' },
      ]),
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      `<x:worksheet xmlns:x="${MAIN_NS}"><x:sheetData><x:row r="1"><x:c r="A1"><x:v>1</x:v></x:c></x:row></x:sheetData></x:worksheet>`,
    );
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      relationships([
        { id: 'rId2', kind: 'table', target: '/xl/tables/table1.xml' },
      ]),
    );
    zip.file(
      'xl/tables/table1.xml',
      `<x:table xmlns:x="${MAIN_NS}" id="1" name="T" displayName="T" ref="A1:A1"/>`,
    );
    return zip.generateAsync({ type: 'arraybuffer' });
  }

  it('去掉 SpreadsheetML 前缀，并把绝对关系路径改成相对路径', async () => {
    const normalized = await normalizeXlsxPackage(await prefixedWorkbook());
    expect(normalized).toBeTruthy();
    const zip = await JSZip.loadAsync(normalized as ArrayBuffer);
    expect(await zip.file('xl/workbook.xml')?.async('string')).toContain(
      '<workbook>',
    );
    expect(await zip.file('xl/workbook.xml')?.async('string')).toContain(
      'r:id="rId1"',
    );
    expect(await zip.file('xl/workbook.xml')?.async('string')).not.toContain(
      '<x:workbook',
    );
    expect(
      await zip.file('xl/_rels/workbook.xml.rels')?.async('string'),
    ).toContain('Target="worksheets/sheet1.xml"');
    expect(
      await zip.file('xl/worksheets/_rels/sheet1.xml.rels')?.async('string'),
    ).toContain('Target="../tables/table1.xml"');
    expect(await zip.file('_rels/.rels')?.async('string')).toContain(
      'Target="xl/workbook.xml"',
    );
  });

  it('规范 xlsx 不改原文件', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/workbook.xml',
      `<workbook xmlns="${MAIN_NS}" xmlns:r="${OFFICE_NS}"><sheets><sheet name="规则表" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      relationships([
        { id: 'rId1', kind: 'worksheet', target: 'worksheets/sheet1.xml' },
      ]),
    );
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    expect(await normalizeXlsxPackage(buffer)).toBeNull();
  });
});

describe('xlsx 单元格正文', () => {
  it('预览库失败时仍能从工作表读出 inlineStr 和共享字符串', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/workbook.xml',
      '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="规则表" sheetId="1" r:id="rId1"/></sheets></workbook>',
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      relationships([
        { id: 'rId1', kind: 'worksheet', target: 'worksheets/sheet1.xml' },
      ]),
    );
    zip.file('xl/sharedStrings.xml', '<sst><si><t>招标人</t></si></sst>');
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><dimension ref="A1:B2"/><sheetViews><sheetView><pane ySplit="1" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/></cols><sheetData><row r="1" ht="30" customHeight="1"><c r="A1" t="inlineStr"><is><t>一级类目</t></is></c></row><row r="2"><c r="B2" t="s"><v>0</v></c></row></sheetData></worksheet>',
    );
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const sheets = await readXlsxPreviewSheets(buffer);
    expect(sheets).toHaveLength(1);
    expect(sheets?.[0].name).toBe('规则表');
    expect(sheets?.[0].freeze).toBe('A2');
    expect(sheets?.[0].rows.len).toBe(2);
    expect(
      (sheets?.[0].rows[0] as { cells: Record<number, { text: string }> })
        .cells[0].text,
    ).toBe('一级类目');
    expect(
      (sheets?.[0].rows[1] as { cells: Record<number, { text: string }> })
        .cells[1].text,
    ).toBe('招标人');
    expect(sheets?.[0].cols[0]).toEqual({ width: 100 });
  });

  it('把预览库缩小后的字号还原成像素', () => {
    const sheets = [
      {
        styles: [
          { font: { size: 7, name: '微软雅黑' } },
          { font: { name: 'Arial' } },
        ],
      },
    ];
    restoreXlsxPreviewFontSize(sheets);
    expect(sheets[0].styles[0].font.size).toBe(11);
    expect(sheets[0].styles[1].font).toEqual({ name: 'Arial' });
  });
});
