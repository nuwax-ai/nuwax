import JSZip from 'jszip';

/** 12700 EMU = 1 磅。表格组件把磅值直接当成 CSS 像素。 */
const EMU_PER_POINT = 12700;
/** exceljs 把锚点宽高换成 96dpi 像素，表格内部再用 96/72 折回磅。 */
const PIXELS_PER_POINT = 96 / 72;

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

/** 插件画布能直接解码、且字节没有被截断时，不再叠第二份。 */
const CANVAS_EXTENSIONS = new Set(['png', 'jpeg', 'gif', 'webp', 'bmp']);

export interface XlsxImageAnchor {
  fromCol: number;
  fromColOff: number;
  fromRow: number;
  fromRowOff: number;
  toCol?: number;
  toColOff?: number;
  toRow?: number;
  toRowOff?: number;
  extCx?: number;
  extCy?: number;
  extWidthPx?: number;
  extHeightPx?: number;
}

export interface XlsxOverlayImage {
  sheetIndex: number;
  anchor: XlsxImageAnchor;
  mime: string;
  bytes: Uint8Array;
}

export interface XlsxGridMetrics {
  getColWidth: (index: number) => number;
  getRowHeight: (index: number) => number;
}

interface PreviewMedia {
  buffer?: unknown;
  extension?: string;
}

interface PreviewSheetImage {
  type?: string;
  imageId?: number;
  range?: {
    tl?: AnchorPoint;
    br?: AnchorPoint;
    ext?: { width?: number; height?: number };
  };
}

interface AnchorPoint {
  nativeCol?: number;
  nativeColOff?: number;
  nativeRow?: number;
  nativeRowOff?: number;
  model?: AnchorPoint;
}

interface XlsxPreviewerData {
  mediasSource?: PreviewMedia[];
  workbookDataSource?: Array<{
    _media?: PreviewSheetImage[];
  }>;
}

function normalizeExtension(extension: string | undefined): string {
  return extension?.toLowerCase().replace(/^\./, '') || '';
}
function copyArrayBuffer(source: unknown): ArrayBuffer | null {
  if (source instanceof ArrayBuffer) return source.slice(0);
  if (ArrayBuffer.isView(source)) {
    return source.buffer.slice(
      source.byteOffset,
      source.byteOffset + source.byteLength,
    );
  }
  return null;
}
function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'text/xml');
}
function directChild(parent: Element, name: string): Element | null {
  return (
    Array.from(parent.children).find((element) => element.localName === name) ??
    null
  );
}
function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) return null;
  let col = 0;
  for (const char of match[1]) col = col * 26 + (char.charCodeAt(0) - 64);
  const row = Number(match[2]);
  if (!(col > 0) || !(row > 0)) return null;
  return { col: col - 1, row: row - 1 };
}
function relsPathFor(partPath: string): string {
  const segments = partPath.split('/');
  const fileName = segments.pop() || '';
  return [...segments, '_rels', `${fileName}.rels`].join('/');
}
function resolveZipPath(baseFile: string, target: string): string {
  let normalized = target.replace(/\\/g, '/');
  try {
    normalized = decodeURIComponent(normalized);
  } catch (error) {
    /* 非法转义保持原样 */
  }
  if (/^[a-z]+:/i.test(normalized)) return normalized;
  if (normalized.startsWith('/')) return normalized.slice(1);
  const segments = baseFile.split('/').slice(0, -1);
  normalized.split('/').forEach((segment) => {
    if (segment === '..') segments.pop();
    else if (segment && segment !== '.') segments.push(segment);
  });
  return segments.join('/');
}
function findZipPath(zip: JSZip, pattern: RegExp): string | null {
  return Object.keys(zip.files).find((name) => pattern.test(name)) ?? null;
}
async function readText(zip: JSZip, path: string): Promise<string | null> {
  const file = zip.file(path);
  return file ? file.async('string') : null;
}
function mediaView(buffer: unknown): Uint8Array | null {
  if (buffer instanceof Uint8Array) return buffer;
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
  if (
    buffer &&
    typeof buffer === 'object' &&
    'buffer' in buffer &&
    (buffer as ArrayBufferView).buffer instanceof ArrayBuffer &&
    typeof (buffer as ArrayBufferView).byteLength === 'number'
  ) {
    const view = buffer as ArrayBufferView;
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
  return null;
}
function anchorOrigin(
  col: number,
  colOff: number,
  row: number,
  rowOff: number,
  metrics: XlsxGridMetrics,
): { x: number; y: number } {
  let x = 0;
  for (let index = 0; index < col; index += 1) x += metrics.getColWidth(index);
  let y = 0;
  for (let index = 0; index < row; index += 1) {
    y += metrics.getRowHeight(index);
  }
  return { x: x + colOff / EMU_PER_POINT, y: y + rowOff / EMU_PER_POINT };
}
function readRelationships(
  xml: string,
): Array<{ id: string; type: string; target: string }> {
  return Array.from(parseXml(xml).getElementsByTagName('*'))
    .filter((element) => element.localName === 'Relationship')
    .map((element) => ({
      id: element.getAttribute('Id') || '',
      type: element.getAttribute('Type') || '',
      target: element.getAttribute('Target') || '',
    }))
    .filter((item) => item.id && item.target);
}
function readEmbedId(anchorElement: Element): string | null {
  const blip = Array.from(anchorElement.getElementsByTagName('*')).find(
    (element) => element.localName === 'blip',
  );
  return (
    Array.from(blip?.attributes ?? []).find(
      (attribute) => attribute.localName === 'embed',
    )?.value ?? null
  );
}
function readAnchorPoint(node: Element | null): {
  col: number;
  colOff: number;
  row: number;
  rowOff: number;
} | null {
  if (!node) return null;
  const value = (name: string) =>
    Number(directChild(node, name)?.textContent || 0) || 0;
  return {
    col: value('col'),
    colOff: value('colOff'),
    row: value('row'),
    rowOff: value('rowOff'),
  };
}
function readEmuExtension(
  anchorElement: Element,
): { extCx: number; extCy: number } | null {
  const extension = directChild(anchorElement, 'ext');
  const extCx = Number(extension?.getAttribute('cx') || 0) || 0;
  const extCy = Number(extension?.getAttribute('cy') || 0) || 0;
  if (!(extCx > 0) || !(extCy > 0)) return null;
  return { extCx, extCy };
}
function readDrawingAnchor(anchorElement: Element): XlsxImageAnchor | null {
  if (anchorElement.localName === 'absoluteAnchor') {
    const position = directChild(anchorElement, 'pos');
    const extension = readEmuExtension(anchorElement);
    if (!extension) return null;
    return {
      fromCol: 0,
      fromColOff: Number(position?.getAttribute('x') || 0) || 0,
      fromRow: 0,
      fromRowOff: Number(position?.getAttribute('y') || 0) || 0,
      ...extension,
    };
  }
  const from = readAnchorPoint(directChild(anchorElement, 'from'));
  if (!from) return null;
  const anchor: XlsxImageAnchor = {
    fromCol: from.col,
    fromColOff: from.colOff,
    fromRow: from.row,
    fromRowOff: from.rowOff,
  };
  const to = readAnchorPoint(directChild(anchorElement, 'to'));
  if (to) {
    return {
      ...anchor,
      toCol: to.col,
      toColOff: to.colOff,
      toRow: to.row,
      toRowOff: to.rowOff,
    };
  }
  return { ...anchor, ...readEmuExtension(anchorElement) };
}
function anchorNumbers(
  point: AnchorPoint | undefined,
): { col: number; colOff: number; row: number; rowOff: number } | null {
  if (!point) return null;
  const model = point.model || point;
  return {
    col: Number(model.nativeCol) || 0,
    colOff: Number(model.nativeColOff) || 0,
    row: Number(model.nativeRow) || 0,
    rowOff: Number(model.nativeRowOff) || 0,
  };
}
function anchorFromRange(
  range: NonNullable<PreviewSheetImage['range']>,
): XlsxImageAnchor | null {
  const from = anchorNumbers(range.tl);
  if (!from) return null;
  const anchor: XlsxImageAnchor = {
    fromCol: from.col,
    fromColOff: from.colOff,
    fromRow: from.row,
    fromRowOff: from.rowOff,
  };
  const to = anchorNumbers(range.br);
  if (to) {
    anchor.toCol = to.col;
    anchor.toColOff = to.colOff;
    anchor.toRow = to.row;
    anchor.toRowOff = to.rowOff;
    return anchor;
  }
  const width = Number(range.ext?.width) || 0;
  const height = Number(range.ext?.height) || 0;
  if (width > 0 && height > 0) {
    anchor.extWidthPx = width;
    anchor.extHeightPx = height;
  }
  return anchor;
}
function canvasCanDraw(media: PreviewMedia | undefined): boolean {
  const extension = normalizeExtension(media?.extension);
  const raw = media?.buffer;
  if (
    !extension ||
    !CANVAS_EXTENSIONS.has(extension) ||
    !ArrayBuffer.isView(raw)
  ) {
    return false;
  }
  // 插件用 buffer.buffer 做 Blob。只有视图刚好占满自己的 ArrayBuffer 时才能画出图。
  return raw.byteOffset === 0 && raw.buffer.byteLength === raw.byteLength;
}
function mediaBytes(
  media: PreviewMedia | undefined,
): { mime: string; bytes: Uint8Array } | null {
  const mime = IMAGE_MIME[normalizeExtension(media?.extension)];
  const view = mediaView(media?.buffer);
  if (!mime || !view?.byteLength) return null;
  return { mime, bytes: new Uint8Array(view) };
}
async function readImageFile(
  zip: JSZip,
  path: string,
): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const mime = IMAGE_MIME[normalizeExtension(path.split('.').pop())];
  const file = zip.file(path);
  if (!mime || !file) return null;
  const bytes = (await file.async('uint8array')).slice();
  return bytes.byteLength ? { mime, bytes } : null;
}
function readCellImageNames(xml: string): Map<string, string> {
  const names = new Map<string, string>();
  Array.from(parseXml(xml).getElementsByTagName('*'))
    .filter((element) => element.localName === 'pic')
    .forEach((pic) => {
      const name = Array.from(pic.getElementsByTagName('*'))
        .find((element) => element.localName === 'cNvPr')
        ?.getAttribute('name');
      const embedId = readEmbedId(pic);
      if (name && embedId) names.set(name, embedId);
    });
  return names;
}
function readMergeRanges(sheetXml: string): Array<{
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
}> {
  return Array.from(sheetXml.matchAll(/\bref="([A-Z]+\d+):([A-Z]+\d+)"/g))
    .map((match) => {
      const from = parseCellRef(match[1]);
      const to = parseCellRef(match[2]);
      if (!from || !to) return null;
      return {
        fromCol: from.col,
        fromRow: from.row,
        toCol: to.col + 1,
        toRow: to.row + 1,
      };
    })
    .filter((merge): merge is NonNullable<typeof merge> => Boolean(merge));
}
function readSheetTargets(workbookXml: string, relsXml: string): string[] {
  const rels = new Map(
    readRelationships(relsXml).map((item) => [item.id, item.target]),
  );
  return Array.from(parseXml(workbookXml).getElementsByTagName('*'))
    .filter((element) => element.localName === 'sheet')
    .map((sheet) => {
      const id = Array.from(sheet.attributes).find(
        (attribute) => attribute.localName === 'id',
      )?.value;
      return id ? rels.get(id) : undefined;
    })
    .filter(
      (target): target is string =>
        Boolean(target) && /worksheets\//i.test(target),
    );
}
async function removeDrawingParts(zip: JSZip): Promise<boolean> {
  const names = Object.keys(zip.files);
  let changed = false;
  await Promise.all(
    names.map(async (name) => {
      const lower = name.toLowerCase();
      const file = zip.file(name);
      const readsWorksheet = /^xl\/worksheets\/[^/]+\.xml$/i.test(lower);
      const readsSheetRels = /^xl\/worksheets\/_rels\/.+\.rels$/i.test(lower);
      const readsContentTypes = lower.endsWith('[content_types].xml');
      if (
        !file ||
        file.dir ||
        (!readsWorksheet && !readsSheetRels && !readsContentTypes)
      ) {
        return;
      }
      const xml = await file.async('string');
      let next = xml;
      if (lower.endsWith('[content_types].xml')) {
        next = xml.replace(/<Override\b[^>]*\/>/g, (tag) =>
          /PartName="\/xl\/drawings\//i.test(tag) ? '' : tag,
        );
      } else if (/^xl\/worksheets\/_rels\/.+\.rels$/i.test(lower)) {
        next = xml.replace(/<Relationship\b[^>]*\/>/g, (tag) =>
          /\/(?:drawing|vmlDrawing)"/.test(tag) ? '' : tag,
        );
      } else if (/^xl\/worksheets\/[^/]+\.xml$/i.test(lower)) {
        next = xml
          .replace(/<[\w:-]*drawing\b[^>]*\/>/gi, '')
          .replace(/<[\w:-]*drawing\b[^>]*>[\s\S]*?<\/[\w:-]*drawing>/gi, '');
      }
      if (next !== xml) {
        zip.file(name, next);
        changed = true;
      }
    }),
  );
  names.forEach((name) => {
    if (/^xl\/drawings\//i.test(name) && zip.file(name)) {
      zip.remove(name);
      changed = true;
    }
  });
  return changed;
}
async function readDrawingImages(
  zip: JSZip,
  sheetPath: string,
  sheetRels: string,
  sheetIndex: number,
): Promise<XlsxOverlayImage[]> {
  const images: XlsxOverlayImage[] = [];
  for (const relation of readRelationships(sheetRels)) {
    if (!relation.type.endsWith('/drawing')) continue;
    const drawingPath = resolveZipPath(sheetPath, relation.target);
    const drawingXml = await readText(zip, drawingPath);
    const drawingRels = await readText(zip, relsPathFor(drawingPath));
    if (!drawingXml || !drawingRels) continue;
    const mediaById = new Map(
      readRelationships(drawingRels).map((item) => [item.id, item.target]),
    );
    const anchors = Array.from(
      parseXml(drawingXml).getElementsByTagName('*'),
    ).filter((element) =>
      ['twoCellAnchor', 'oneCellAnchor', 'absoluteAnchor'].includes(
        element.localName,
      ),
    );
    for (const anchorElement of anchors) {
      const embedId = readEmbedId(anchorElement);
      const target = embedId ? mediaById.get(embedId) : undefined;
      if (!target) continue;
      const loaded = await readImageFile(
        zip,
        resolveZipPath(drawingPath, target),
      );
      const anchor = readDrawingAnchor(anchorElement);
      if (!loaded || !anchor) continue;
      images.push({ sheetIndex, anchor, ...loaded });
    }
  }
  return images;
}
async function readCellImages(
  zip: JSZip,
  sheetXml: string,
  sheetIndex: number,
): Promise<XlsxOverlayImage[]> {
  if (!sheetXml.includes('DISPIMG')) return [];
  const cellImagePath = findZipPath(zip, /^xl\/cellimages\.xml$/i);
  if (!cellImagePath) return [];
  const cellImageXml = await readText(zip, cellImagePath);
  const cellImageRels = await readText(zip, relsPathFor(cellImagePath));
  if (!cellImageXml || !cellImageRels) return [];
  const mediaById = new Map(
    readRelationships(cellImageRels).map((item) => [item.id, item.target]),
  );
  const imageIdByName = readCellImageNames(cellImageXml);
  const merges = readMergeRanges(sheetXml);
  const images: XlsxOverlayImage[] = [];
  for (const match of sheetXml.matchAll(
    /<c\b[^>]*\br="([A-Z]+\d+)"[^>]*>([\s\S]*?)<\/c>/g,
  )) {
    const formula = match[2].match(/DISPIMG\(\s*["']([^"']+)["']/);
    const embedId = formula ? imageIdByName.get(formula[1]) : undefined;
    const target = embedId ? mediaById.get(embedId) : undefined;
    const origin = parseCellRef(match[1]);
    if (!formula || !target || !origin) continue;
    const loaded = await readImageFile(
      zip,
      resolveZipPath(cellImagePath, target),
    );
    if (!loaded) continue;
    const span = merges.find(
      (merge) => merge.fromCol === origin.col && merge.fromRow === origin.row,
    ) ?? { toCol: origin.col + 1, toRow: origin.row + 1 };
    images.push({
      sheetIndex,
      ...loaded,
      anchor: {
        fromCol: origin.col,
        fromColOff: 0,
        fromRow: origin.row,
        fromRowOff: 0,
        toCol: span.toCol,
        toColOff: 0,
        toRow: span.toRow,
        toRowOff: 0,
      },
    });
  }
  return images;
}
async function readImages(
  zip: JSZip,
  options: { includeDrawings: boolean; includeCellImages: boolean },
): Promise<XlsxOverlayImage[]> {
  const workbookPath = findZipPath(zip, /^xl\/workbook\.xml$/i);
  if (!workbookPath) return [];
  const workbookXml = await readText(zip, workbookPath);
  const workbookRels = await readText(zip, relsPathFor(workbookPath));
  if (!workbookXml || !workbookRels) return [];
  const images: XlsxOverlayImage[] = [];
  const sheetTargets = readSheetTargets(workbookXml, workbookRels);
  for (let sheetIndex = 0; sheetIndex < sheetTargets.length; sheetIndex += 1) {
    const sheetPath = resolveZipPath(workbookPath, sheetTargets[sheetIndex]);
    if (options.includeDrawings) {
      const sheetRels = await readText(zip, relsPathFor(sheetPath));
      if (sheetRels) {
        images.push(
          ...(await readDrawingImages(zip, sheetPath, sheetRels, sheetIndex)),
        );
      }
    }
    if (options.includeCellImages) {
      const sheetXml = await readText(zip, sheetPath);
      if (sheetXml) {
        images.push(...(await readCellImages(zip, sheetXml, sheetIndex)));
      }
    }
  }
  return images;
}

/**
 * 插件已经登记过的图片不再从压缩包重读，避免和画布上的图叠两份。
 */
export function previewerHasSheetImages(
  previewer: XlsxPreviewerData | null | undefined,
): boolean {
  try {
    return (previewer?.workbookDataSource || []).some((sheet) =>
      (sheet?._media || []).some(
        (item) => item?.type === 'image' && item.range,
      ),
    );
  } catch (error) {
    return false;
  }
}
export function imagesFromPreviewer(
  previewer: XlsxPreviewerData | null | undefined,
): XlsxOverlayImage[] {
  try {
    const sheets = previewer?.workbookDataSource;
    const medias = previewer?.mediasSource;
    if (!Array.isArray(sheets) || !Array.isArray(medias)) return [];
    const images: XlsxOverlayImage[] = [];
    sheets.forEach((sheet, sheetIndex) => {
      (sheet?._media || []).forEach((item) => {
        if (item?.type !== 'image' || !item.range) return;
        const media = medias[item.imageId ?? -1];
        if (canvasCanDraw(media)) return;
        const loaded = mediaBytes(media);
        const anchor = anchorFromRange(item.range);
        if (!loaded || !anchor) return;
        images.push({ sheetIndex, anchor, ...loaded });
      });
    });
    return images;
  } catch (error) {
    console.warn('[FilePreview] 读取表格图片失败', error);
    return [];
  }
}

/**
 * 只读解析浮动图片和 WPS 单元格图片。解析失败时返回空数组。
 * includeDrawings 为 false 时只补单元格图片，避免和插件结果重复。
 */
export async function extractXlsxImages(
  source: unknown,
  options: { includeDrawings?: boolean } = {},
): Promise<XlsxOverlayImage[]> {
  const buffer = copyArrayBuffer(source);
  if (!buffer) return [];
  try {
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files);
    const hasDrawings = names.some((name) => /^xl\/drawings\//i.test(name));
    const hasCellImages = names.some((name) =>
      /^xl\/cellimages\.xml$/i.test(name),
    );
    if (!hasCellImages && !(options.includeDrawings !== false && hasDrawings)) {
      return [];
    }
    return await readImages(zip, {
      includeDrawings: options.includeDrawings !== false && hasDrawings,
      includeCellImages: hasCellImages,
    });
  } catch (error) {
    console.warn('[FilePreview] 解析 xlsx 图片失败', error);
    return [];
  }
}

/** openpyxl 的批注正文是 text/t，预览库只收集 text/r/t。 */
function commentXmlForPreview(data: Uint8Array): Uint8Array | string {
  const xml = new TextDecoder().decode(data);
  const next = xml.replace(
    /<text\b([^>]*)>([\s\S]*?)<\/text>/g,
    (all, attrs: string, inner: string) => {
      if (/<r[\s>]/.test(inner) || !/<t[\s>]/.test(inner)) return all;
      const wrapped = inner.replace(
        /<t\b([^>]*)>([\s\S]*?)<\/t>/g,
        '<r><t$1>$2</t></r>',
      );
      return `<text${attrs}>${wrapped}</text>`;
    },
  );
  return next === xml ? data : next;
}
function looksLikeZip(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

const SPREADSHEETML_NS =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

/**
 * 部分导出器把 SpreadsheetML 写成 `<x:workbook>`。预览库按完整标签名匹配，
 * 只认不带前缀的 workbook/sheet/row，解析结果会变成空。
 */
function stripSpreadsheetPrefix(xml: string): string {
  if (!xml.includes('xmlns:')) return xml;
  const nsEsc = SPREADSHEETML_NS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const decl = new RegExp(`xmlns:([A-Za-z_][\\w.-]*)=["']${nsEsc}["']`, 'g');
  const prefixes = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = decl.exec(xml)) !== null) prefixes.add(match[1]);
  if (prefixes.size === 0) return xml;
  let out = xml;
  prefixes.forEach((prefix) => {
    const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out
      .replace(new RegExp(`<${esc}:`, 'g'), '<')
      .replace(new RegExp(`</${esc}:`, 'g'), '</')
      .replace(new RegExp(`\\sxmlns:${esc}=["']${nsEsc}["']`, 'g'), '');
  });
  return out;
}

/**
 * `.rels` 里 Target 写成 `/xl/worksheets/sheet1.xml` 时，预览库按相对路径拼接，
 * 工作表关系会对不上。改成相对当前 rels 所属目录的路径。
 */
function normalizeRelTargets(xml: string, relsPath: string): string {
  const ownerDir = relsPath.replace(/(^|\/)_rels\/[^/]+$/, '$1');
  const from = ownerDir.split('/').filter(Boolean);
  return xml.replace(
    /(\bTarget=)(["'])\/([^"']*)\2/g,
    (_all, key: string, quote: string, target: string) => {
      const to = target.split('/').filter(Boolean);
      let index = 0;
      while (
        index < from.length &&
        index < to.length &&
        from[index] === to[index]
      ) {
        index += 1;
      }
      const rel = [
        ...from.slice(index).map(() => '..'),
        ...to.slice(index),
      ].join('/');
      return `${key}${quote}${rel}${quote}`;
    },
  );
}

/**
 * 预览前整理不规范 xlsx 副本：去掉 SpreadsheetML 前缀，并把绝对关系路径改成相对路径。
 * 不需要改时返回 null，调用方继续用原文件。
 */
export async function normalizeXlsxPackage(
  source: unknown,
): Promise<ArrayBuffer | null> {
  const buffer = copyArrayBuffer(source);
  if (!buffer || !looksLikeZip(buffer)) return null;
  try {
    const zip = await JSZip.loadAsync(buffer);
    let changed = false;
    for (const name of Object.keys(zip.files)) {
      const entry = zip.files[name];
      if (!entry || entry.dir) continue;
      const lower = name.toLowerCase();
      if (!lower.endsWith('.xml') && !lower.endsWith('.rels')) continue;
      const xml = await entry.async('string');
      const next = lower.endsWith('.rels')
        ? normalizeRelTargets(xml, name)
        : lower.startsWith('xl/')
        ? stripSpreadsheetPrefix(xml)
        : xml;
      if (next !== xml) {
        zip.file(name, next);
        changed = true;
      }
    }
    if (!changed) return null;
    return zip.generateAsync({ type: 'arraybuffer' });
  } catch (error) {
    console.warn('[FilePreview] 整理 xlsx 包结构失败', error);
    return null;
  }
}
function zipPath(zip: JSZip, name: string): string | null {
  return (
    Object.keys(zip.files).find(
      (entry) => entry.toLowerCase() === name.toLowerCase(),
    ) ?? null
  );
}
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function canonicalCommentPart(
  kind: 'comments' | 'vml',
  actual: string,
  occupied: Set<string>,
): { path: string; target: string } {
  const fileName = actual.split('/').pop() || '';
  if (kind === 'comments' && /^xl\/comments\d+\.xml$/i.test(actual)) {
    return { path: `xl/${fileName}`, target: `../${fileName}` };
  }
  if (kind === 'vml' && /^xl\/drawings\/vmlDrawing\d+\.vml$/i.test(actual)) {
    return {
      path: `xl/drawings/${fileName}`,
      target: `../drawings/${fileName}`,
    };
  }
  const preferred = /(\d+)\.[^.]+$/i.exec(fileName)?.[1];
  const make = (index: string) =>
    kind === 'comments'
      ? `xl/comments${index}.xml`
      : `xl/drawings/vmlDrawing${index}.vml`;
  let path = preferred ? make(preferred) : '';
  if (
    !path ||
    (occupied.has(path.toLowerCase()) &&
      path.toLowerCase() !== actual.toLowerCase())
  ) {
    let index = 1;
    while (occupied.has(make(String(index)).toLowerCase())) index += 1;
    path = make(String(index));
  }
  const name = path.split('/').pop() || '';
  return kind === 'comments'
    ? { path, target: `../${name}` }
    : { path, target: `../drawings/${name}` };
}
function setRelationshipTarget(
  xml: string,
  id: string,
  target: string,
): string {
  return xml.replace(/<Relationship\b[^>]*\/>/g, (tag) => {
    const idMatch = tag.match(/\bId="([^"]*)"/);
    if (!idMatch || idMatch[1] !== id || tag.includes(`Target="${target}"`)) {
      return tag;
    }
    if (/\bTarget="/.test(tag)) {
      return tag.replace(/\bTarget="[^"]*"/, `Target="${target}"`);
    }
    return tag.replace('<Relationship', `<Relationship Target="${target}"`);
  });
}

/**
 * 预览库只索引 xl/comments1.xml 和 xl/drawings/vmlDrawing1.vml。
 * openpyxl 把批注放在 xl/comments/comment1.xml，关系里仍指向它，库会在读取时崩掉。
 * 这里只改副本里的路径和关系，批注 XML 原样保留。不需要改时返回 null。
 */
export async function normalizeXlsxComments(
  source: unknown,
): Promise<ArrayBuffer | null> {
  const buffer = copyArrayBuffer(source);
  if (!buffer || !looksLikeZip(buffer)) return null;
  try {
    const zip = await JSZip.loadAsync(buffer);
    const relPaths = Object.keys(zip.files).filter((name) =>
      /^xl\/worksheets\/_rels\/.+\.rels$/i.test(name),
    );
    const jobs: Array<{
      relPath: string;
      id: string;
      kind: 'comments' | 'vml';
      resolved: string;
    }> = [];
    for (const relPath of relPaths) {
      const xml = await readText(zip, relPath);
      if (!xml) continue;
      const sheetPath = relPath.replace(/\/_rels\/([^/]+)\.rels$/i, '/$1');
      readRelationships(xml).forEach((rel) => {
        const kind = rel.type.endsWith('/comments')
          ? 'comments'
          : rel.type.endsWith('/vmlDrawing')
          ? 'vml'
          : null;
        if (!kind) return;
        jobs.push({
          relPath,
          id: rel.id,
          kind,
          resolved: resolveZipPath(sheetPath, rel.target),
        });
      });
    }
    if (!jobs.length) return null;

    const occupied = new Set(
      Object.keys(zip.files).map((name) => name.toLowerCase()),
    );
    const canonicalBySource = new Map<
      string,
      { path: string; target: string; kind: 'comments' | 'vml' }
    >();
    jobs.forEach((job) => {
      const key = job.resolved.toLowerCase();
      if (canonicalBySource.has(key)) return;
      const actual = zipPath(zip, key);
      if (!actual || zip.files[actual]?.dir) return;
      const canonical = canonicalCommentPart(job.kind, actual, occupied);
      canonicalBySource.set(key, { ...canonical, kind: job.kind });
      if (canonical.path.toLowerCase() !== actual.toLowerCase()) {
        occupied.add(canonical.path.toLowerCase());
      }
    });

    let changed = false;
    for (const [sourceKey, canonical] of canonicalBySource) {
      const actual = zipPath(zip, sourceKey);
      if (!actual) continue;
      const data = await zip.file(actual)?.async('uint8array');
      if (!data) continue;
      const payload =
        canonical.kind === 'comments' ? commentXmlForPreview(data) : data;
      const moved = actual.toLowerCase() !== canonical.path.toLowerCase();
      const rewritten = typeof payload === 'string';
      if (!moved && !rewritten) continue;
      zip.file(canonical.path, payload);
      changed = true;
      if (!moved) continue;
      zip.remove(actual);
      const typesName = zipPath(zip, '[content_types].xml');
      const types = typesName ? await readText(zip, typesName) : null;
      if (typesName && types) {
        const next = types.replace(
          new RegExp(`PartName="/${escapeRegExp(actual)}"`, 'i'),
          `PartName="/${canonical.path}"`,
        );
        if (next !== types) zip.file(typesName, next);
      }
    }

    const xmlByRel = new Map<string, string>();
    for (const job of jobs) {
      const canonical = canonicalBySource.get(job.resolved.toLowerCase());
      if (!canonical) continue;
      const current =
        xmlByRel.get(job.relPath) ?? (await readText(zip, job.relPath)) ?? '';
      const next = setRelationshipTarget(current, job.id, canonical.target);
      if (next !== current) {
        xmlByRel.set(job.relPath, next);
        changed = true;
      }
    }
    xmlByRel.forEach((xml, path) => zip.file(path, xml));
    if (!changed) return null;
    return zip.generateAsync({ type: 'arraybuffer' });
  } catch (error) {
    console.warn('[FilePreview] 整理 xlsx 批注失败', error);
    return null;
  }
}

export interface XlsxPreviewSheet {
  name: string;
  freeze?: string;
  rows: Record<string, unknown>;
  cols: Record<string, unknown>;
}

function collectText(element: Element): string {
  return Array.from(element.getElementsByTagName('*'))
    .filter(
      (node) =>
        node.localName === 't' &&
        node.parentElement?.localName !== 'rPh' &&
        node.parentElement?.localName !== 'phoneticPr',
    )
    .map((node) => node.textContent ?? '')
    .join('');
}

function columnLetters(index: number): string {
  let current = index + 1;
  let letters = '';
  while (current > 0) {
    const remainder = (current - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    current = Math.floor((current - 1) / 26);
  }
  return letters;
}

function worksheetCellText(cell: Element, shared: string[]): string {
  const type = cell.getAttribute('t') || '';
  if (type === 'inlineStr') {
    const inline = Array.from(cell.children).find(
      (element) => element.localName === 'is',
    );
    return inline ? collectText(inline) : '';
  }
  const raw =
    Array.from(cell.children).find((element) => element.localName === 'v')
      ?.textContent ?? '';
  if (type === 's') {
    const index = Number(raw);
    return Number.isInteger(index) ? shared[index] || '' : '';
  }
  if (type === 'b') {
    if (raw === '1') return 'TRUE';
    if (raw === '0') return 'FALSE';
  }
  return raw;
}

/** 表格数据里是否已经有可见正文。空的失败占位表会返回 false。 */
export function xlsxSheetsHaveCellText(sheets: unknown): boolean {
  if (!Array.isArray(sheets)) return false;
  return sheets.some((sheet) => {
    const rows =
      sheet && typeof sheet === 'object'
        ? (sheet as { rows?: unknown }).rows
        : null;
    if (!rows || typeof rows !== 'object') return false;
    return Object.values(rows as Record<string, unknown>).some((row) => {
      if (!row || typeof row !== 'object') return false;
      const cells = (row as { cells?: unknown }).cells;
      if (!cells || typeof cells !== 'object') return false;
      return Object.values(cells as Record<string, { text?: unknown }>).some(
        (cell) => cell?.text !== undefined && String(cell.text) !== '',
      );
    });
  });
}

async function readSharedStrings(zip: JSZip): Promise<string[]> {
  const xml = await readText(zip, 'xl/sharedStrings.xml');
  if (!xml) return [];
  return Array.from(parseXml(xml).getElementsByTagName('*'))
    .filter((element) => element.localName === 'si')
    .map((item) => collectText(item));
}

async function worksheetEntries(
  zip: JSZip,
): Promise<Array<{ name: string; path: string }>> {
  const workbook = await readText(zip, 'xl/workbook.xml');
  const rels = await readText(zip, 'xl/_rels/workbook.xml.rels');
  if (workbook && rels) {
    const targets = new Map(
      readRelationships(rels).map((item) => [item.id, item.target]),
    );
    const sheets = Array.from(parseXml(workbook).getElementsByTagName('*'))
      .filter((element) => element.localName === 'sheet')
      .filter((element) => {
        const state = element.getAttribute('state');
        return state !== 'hidden' && state !== 'veryHidden';
      })
      .map((element) => {
        const id = Array.from(element.attributes).find(
          (attribute) => attribute.localName === 'id',
        )?.value;
        const target = id ? targets.get(id) : undefined;
        return {
          name: element.getAttribute('name') || '',
          path: target ? resolveZipPath('xl/workbook.xml', target) : '',
        };
      })
      .filter((sheet) => sheet.path);
    if (sheets.length) return sheets;
  }
  return Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort()
    .map((path, index) => ({ name: `Sheet${index + 1}`, path }));
}

async function readPreviewSheet(
  zip: JSZip,
  entry: { name: string; path: string },
  shared: string[],
): Promise<XlsxPreviewSheet | null> {
  const xml = await readText(zip, entry.path);
  if (!xml) return null;
  const document = parseXml(xml);
  const rows: Record<string, unknown> = {};
  const cols: Record<string, unknown> = {};
  let lastRow = 0;
  let lastCol = 0;
  Array.from(document.getElementsByTagName('*'))
    .filter((element) => element.localName === 'col')
    .forEach((col) => {
      const width = Number(col.getAttribute('width'));
      const min = Number(col.getAttribute('min'));
      const max = Number(col.getAttribute('max') || col.getAttribute('min'));
      if (!(width > 0) || !(min > 0) || !(max >= min)) return;
      for (let index = min - 1; index <= max - 1 && index < 256; index += 1) {
        cols[index] = { width: Math.round(width * 8 + 4) };
        lastCol = Math.max(lastCol, index);
      }
    });
  Array.from(document.getElementsByTagName('*'))
    .filter((element) => element.localName === 'row')
    .forEach((row) => {
      const cells: Record<number, { text: string }> = {};
      const declaredRow = Number(row.getAttribute('r'));
      let rowIndex =
        Number.isFinite(declaredRow) && declaredRow > 0 ? declaredRow - 1 : 0;
      Array.from(row.children)
        .filter((element) => element.localName === 'c')
        .forEach((cell, position) => {
          const ref = parseCellRef(cell.getAttribute('r') || '');
          const colIndex = ref ? ref.col : position;
          if (ref) rowIndex = ref.row;
          const text = worksheetCellText(cell, shared);
          if (!text) return;
          cells[colIndex] = { text };
          lastCol = Math.max(lastCol, colIndex);
          lastRow = Math.max(lastRow, rowIndex);
        });
      if (!Object.keys(cells).length) return;
      const height = Number(row.getAttribute('ht'));
      rows[rowIndex] = {
        cells,
        ...(height > 0 ? { height: Math.round((height * 4) / 3) } : {}),
      };
    });
  if (!xlsxSheetsHaveCellText([{ rows }])) return null;
  const dimension = Array.from(document.getElementsByTagName('*')).find(
    (element) => element.localName === 'dimension',
  );
  const dimensionRef = dimension?.getAttribute('ref') || '';
  const end = parseCellRef(dimensionRef.split(':').pop() || '');
  rows.len = Math.max(lastRow, end?.row ?? 0) + 1;
  cols.len = Math.max(lastCol, end?.col ?? 0, 0) + 1;
  const pane = Array.from(document.getElementsByTagName('*')).find(
    (element) => element.localName === 'pane',
  );
  const ySplit = Number(pane?.getAttribute('ySplit') || 0);
  const xSplit = Number(pane?.getAttribute('xSplit') || 0);
  const freeze =
    ySplit > 0 || xSplit > 0
      ? columnLetters(xSplit) + String(ySplit + 1)
      : undefined;
  return {
    name: entry.name || 'Sheet1',
    rows,
    cols,
    ...(freeze ? { freeze } : {}),
  };
}

/**
 * 预览库读不到 openpyxl 批注时会改画一张空的 sheet3，单元格其实还在工作表 XML 里。
 * 这里把正文取出来，给表格组件直接铺上。没有单元格时返回 null。
 */
export async function readXlsxPreviewSheets(
  source: unknown,
): Promise<XlsxPreviewSheet[] | null> {
  const buffer = copyArrayBuffer(source);
  if (!buffer || !looksLikeZip(buffer)) return null;
  try {
    const zip = await JSZip.loadAsync(buffer);
    const shared = await readSharedStrings(zip);
    const sheets = await worksheetEntries(zip);
    if (!sheets.length) return null;
    const models = (
      await Promise.all(
        sheets.map((sheet) => readPreviewSheet(zip, sheet, shared)),
      )
    ).filter((sheet): sheet is XlsxPreviewSheet => Boolean(sheet));
    return xlsxSheetsHaveCellText(models) ? models : null;
  } catch (error) {
    console.warn('[FilePreview] 读取 xlsx 单元格失败', error);
    return null;
  }
}

/**
 * 预览库把 Excel 的磅值除以 4/3 再当像素画，9 磅会变成大约 7 像素。
 * 这里乘 14/9 放大，7 像素会回到 11。
 */
export function restoreXlsxPreviewFontSize<T>(sheets: T): T {
  if (!Array.isArray(sheets)) return sheets;
  sheets.forEach((sheet) => {
    const styles =
      sheet && typeof sheet === 'object'
        ? (sheet as { styles?: unknown }).styles
        : null;
    if (!Array.isArray(styles)) return;
    styles.forEach((style) => {
      const font =
        style && typeof style === 'object'
          ? (style as { font?: { size?: unknown } }).font
          : null;
      if (!font || typeof font.size !== 'number' || !(font.size > 0)) return;
      font.size = Math.round((font.size * 14) / 9);
    });
  });
  return sheets;
}

/**
 * 原文件预览失败时，去掉绘图部件再交给插件。
 * 没有绘图时返回 null，调用方必须继续使用原文件。
 */
export async function omitXlsxDrawings(
  source: unknown,
): Promise<ArrayBuffer | null> {
  const buffer = copyArrayBuffer(source);
  if (!buffer) return null;
  try {
    const zip = await JSZip.loadAsync(buffer);
    const removed = await removeDrawingParts(zip);
    if (!removed) return null;
    return zip.generateAsync({ type: 'arraybuffer' });
  } catch (error) {
    console.warn('[FilePreview] 去除 xlsx 绘图失败', error);
    return null;
  }
}

/** 把锚点换成当前表格列宽、行高下的像素框。 */
export function placeXlsxImage(
  anchor: XlsxImageAnchor,
  metrics: XlsxGridMetrics,
): { left: number; top: number; width: number; height: number } | null {
  const origin = anchorOrigin(
    anchor.fromCol,
    anchor.fromColOff,
    anchor.fromRow,
    anchor.fromRowOff,
    metrics,
  );
  let width = 0;
  let height = 0;
  if (anchor.toCol !== undefined && anchor.toRow !== undefined) {
    const end = anchorOrigin(
      anchor.toCol,
      anchor.toColOff ?? 0,
      anchor.toRow,
      anchor.toRowOff ?? 0,
      metrics,
    );
    width = end.x - origin.x;
    height = end.y - origin.y;
  } else if (anchor.extCx && anchor.extCy) {
    width = anchor.extCx / EMU_PER_POINT;
    height = anchor.extCy / EMU_PER_POINT;
  } else if (anchor.extWidthPx && anchor.extHeightPx) {
    width = anchor.extWidthPx / PIXELS_PER_POINT;
    height = anchor.extHeightPx / PIXELS_PER_POINT;
  }
  if (!(width > 0) || !(height > 0)) return null;
  return { left: origin.x, top: origin.y, width, height };
}
