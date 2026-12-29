import {
  saveLocalFile,
  type LocalFileReference,
} from '@/features/client-shell/localFileService';
import {
  CloudDownloadOutlined,
  CodeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  Html5Outlined,
  LeftOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  RightOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { Alert, Button, message, Spin, Tooltip } from 'antd';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import styles from './index.less';
import {
  isExpiredLocalFileError,
  localFileReadErrorMessage,
} from './localFileActionMessages';
import { bundledPdfResources } from './pdfCharacterMaps';
import { improvePdfScrolling } from './pdfScrolling';
import { useLocalPreviewSource } from './useLocalPreviewSource';
import { mountXlsxImageOverlay } from './xlsxImageOverlay';
import {
  extractXlsxImages,
  imagesFromPreviewer,
  normalizeXlsxComments,
  normalizeXlsxPackage,
  omitXlsxDrawings,
  previewerHasSheetImages,
  readXlsxPreviewSheets,
  restoreXlsxPreviewFontSize,
  xlsxSheetsHaveCellText,
} from './xlsxSheetImages';

// @ts-ignore
import jsPreviewDocx from '@js-preview/docx';
import '@js-preview/docx/lib/index.css';
// @ts-ignore
import jsPreviewExcel from '@js-preview/excel';
import '@js-preview/excel/lib/index.css';
// @ts-ignore
import jsPreviewPdf from '@js-preview/pdf';
// @ts-ignore
import '@/components/MarkdownRenderer/ds-markdown.css';
import {
  extractTableToMarkdown,
  unwrapLatexInlineCode,
} from '@/components/MarkdownRenderer/utils';
import { SANDBOX } from '@/constants/common.constants';
import { t } from '@/services/i18nRuntime';
import { preparePptxForPreview } from '@/utils/pptxPackage';
import { validateAndOrderPptxSlides } from '@/utils/pptxSlideValidation';
import { CodeBlockActions, CodeBlockWrap, HighlightCode } from 'ds-markdown';
import 'ds-markdown/katex.css';
import { init as pptxInit } from 'pptx-preview';

/** 文件预览 Markdown：GFM + KaTeX（静态全文，不走流式打字机） */
const FILE_PREVIEW_REMARK_PLUGINS = [remarkGfm, remarkMath];
// rehype-raw：渲染 md 内嵌行内 HTML（如 <sub>/<sup>），对齐会话区/静态页行为
// （react-markdown 默认丢弃 raw HTML，文档里的 H<sub>2</sub>O 会原样露出标签）
const FILE_PREVIEW_REHYPE_PLUGINS: Parameters<
  typeof ReactMarkdown
>[0]['rehypePlugins'] = [
  rehypeRaw,
  [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
];

/** PDF 插件会按当前容器计算页宽，隐藏面板的零尺寸不能用于初始化。 */
const waitForPdfLayout = (
  container: HTMLElement,
  signal: AbortSignal,
): Promise<number> =>
  new Promise((resolve, reject) => {
    let observer: ResizeObserver | undefined;
    const cleanup = () => {
      observer?.disconnect();
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      signal.removeEventListener('abort', onAbort);
    };
    function onAbort() {
      cleanup();
      reject(new DOMException('PDF preview was aborted.', 'AbortError'));
    }
    const checkLayout = () => {
      // 插件内部另减去 20px 页边距；宽度必须足够且面板已占据布局。
      if (container.clientWidth <= 20 || container.clientHeight <= 0) return;
      cleanup();
      resolve(container.clientWidth);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }
    observer = new ResizeObserver(checkLayout);
    observer.observe(container);
    checkLayout();
  });

/** 递归提取 ReactMarkdown pre>code 子树里的纯文本（code 的 children 可能是字符串数组） */
const extractMarkdownCodeText = (node: React.ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractMarkdownCodeText).join('');
  if (React.isValidElement(node)) {
    return extractMarkdownCodeText(
      (node.props as { children?: React.ReactNode }).children,
    );
  }
  return '';
};

/**
 * 会话区同款代码块：带语言标注的围栏代码渲染为 md-code-block（语言标签 + 复制/下载 + Prism 高亮），
 * 无语言围栏保持原 GitHub 风格 pre；行内 code 不经过 pre 覆写不受影响
 */
const FilePreviewMarkdownPre: React.FC<{ children?: React.ReactNode }> = ({
  children,
}) => {
  const codeEl = Array.isArray(children)
    ? children.find(React.isValidElement)
    : children;
  const className =
    (React.isValidElement(codeEl) &&
      (codeEl.props as { className?: string }).className) ||
    '';
  const match = /language-(\S+)/.exec(className);
  const codeContent = React.isValidElement(codeEl)
    ? extractMarkdownCodeText(
        (codeEl.props as { children?: React.ReactNode }).children,
      ).replace(/\n$/, '')
    : '';

  if (!match || !codeContent) {
    return <pre>{children}</pre>;
  }

  const language = match[1];
  return (
    <CodeBlockWrap
      title={
        <>
          <div className="md-code-block-language">{language}</div>
          <CodeBlockActions language={language} codeContent={codeContent} />
        </>
      }
    >
      <HighlightCode code={codeContent} language={language} />
    </CodeBlockWrap>
  );
};

/**
 * 会话区同款表格卡：表格外套 md-code-block 外壳，支持一键复制/下载为 Markdown 文本
 * （结构与 genCustomPlugin 的 table 覆写一致，内容经 extractTableToMarkdown 反向提取）
 */
const FilePreviewMarkdownTable: React.FC<{
  children?: React.ReactNode;
}> = ({ children }) => {
  const tableMarkdown = extractTableToMarkdown(children);
  return (
    <div className="md-code-block md-code-block-light">
      <div className="md-code-block-banner-wrap">
        <div className="md-code-block-banner md-code-block-banner-lite">
          <div className="md-code-block-language">
            {t('PC.Components.MarkdownRenderer.tableCodeBlock')}
          </div>
          <CodeBlockActions language="markdown" codeContent={tableMarkdown} />
        </div>
      </div>
      <div className="md-code-block-content md-table-content">
        <table>{children}</table>
      </div>
    </div>
  );
};

/** 模块级常量保持引用稳定，避免 components 内联对象触发 ReactMarkdown 全量重渲染 */
const FILE_PREVIEW_MARKDOWN_COMPONENTS = {
  pre: FilePreviewMarkdownPre,
  table: FilePreviewMarkdownTable,
};

/** HTML 预览 iframe 沙盒：不含 allow-top-navigation，避免锚点误导航到主应用 */
const HTML_PREVIEW_SANDBOX = SANDBOX.replace(
  'allow-top-navigation ',
  '',
).trim();

/** 从 href 解析锚点 id；非本页 hash 链接返回 null */
const resolveHashFromHref = (href: string): string | null => {
  const trimmedHref = href.trim();
  if (trimmedHref.startsWith('#')) {
    return trimmedHref.slice(1);
  }
  try {
    const url = new URL(trimmedHref, window.location.href);
    if (
      url.origin === window.location.origin &&
      url.pathname === window.location.pathname &&
      url.hash.length > 0
    ) {
      return url.hash.slice(1);
    }
  } catch {
    // ignore invalid URL
  }
  return null;
};

/** 在指定容器内滚动到 hash 对应元素 */
const scrollContainerToHash = (
  scrollContainer: HTMLElement,
  scope: ParentNode,
  hash: string,
) => {
  if (!hash) {
    scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  let decodedHash = hash;
  try {
    decodedHash = decodeURIComponent(hash);
  } catch {
    decodedHash = hash;
  }

  const escapedId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(decodedHash)
      : decodedHash.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');

  const targetEl =
    scope.querySelector(`#${escapedId}`) ||
    scope.querySelector(`a[name="${decodedHash.replace(/"/g, '\\"')}"]`);

  targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

/**
 * 在 iframe 内拦截 hash 锚点点击，避免 srcDoc / base 标签导致加载主应用页面
 */
const setupHtmlIframeAnchorHandling = (iframe: HTMLIFrameElement) => {
  const doc = iframe.contentDocument;
  if (!doc) {
    return () => {};
  }

  const handleClick = (event: MouseEvent) => {
    const anchor = (event.target as Element | null)?.closest('a');
    if (!anchor) {
      return;
    }

    const hrefAttr = anchor.getAttribute('href');
    if (!hrefAttr) {
      return;
    }

    const hash = resolveHashFromHref(hrefAttr);
    if (hash === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    scrollContainerToHash(doc.documentElement, doc, hash);

    if (doc.defaultView && hash) {
      doc.defaultView.location.hash = hash;
    }
  };

  doc.addEventListener('click', handleClick, true);
  return () => doc.removeEventListener('click', handleClick, true);
};

/**
 * 拦截 Markdown 预览区 hash 锚点点击，在预览容器内定位，避免改变主应用 URL 或新开页签
 */
const setupMarkdownAnchorHandling = (
  scrollContainer: HTMLElement,
  contentRoot?: HTMLElement | null,
) => {
  const scope = contentRoot ?? scrollContainer;

  const handleAnchorNavigation = (event: MouseEvent) => {
    const anchor = (event.target as Element | null)?.closest('a');
    if (!anchor) {
      return;
    }

    const hrefAttr = anchor.getAttribute('href');
    if (!hrefAttr) {
      return;
    }

    const hash = resolveHashFromHref(hrefAttr);
    if (hash === null) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    scrollContainerToHash(scrollContainer, scope, hash);
  };

  scrollContainer.addEventListener('click', handleAnchorNavigation, true);
  scrollContainer.addEventListener('auxclick', handleAnchorNavigation, true);
  return () => {
    scrollContainer.removeEventListener('click', handleAnchorNavigation, true);
    scrollContainer.removeEventListener(
      'auxclick',
      handleAnchorNavigation,
      true,
    );
  };
};

// File type categories
export type DocumentType = 'docx' | 'xlsx' | 'pptx' | 'pdf';
export type ImageType = 'image';
export type AudioType = 'audio';
export type VideoType = 'video';
export type HtmlType = 'html';
export type MarkdownType = 'markdown';
export type TextType = 'text';
export type UnsupportedType = 'unsupported';

export type FileType =
  | DocumentType
  | ImageType
  | AudioType
  | VideoType
  | HtmlType
  | MarkdownType
  | TextType
  | UnsupportedType;

export interface FilePreviewProps {
  /** 当前本机上下文引用，不持久化临时预览授权地址。 */
  localFile?: LocalFileReference;
  /** 静态资源文件基础路径 */
  staticFileBasePath?: string;
  /** File source: URL string, ArrayBuffer, Blob, or File object */
  src?: string | ArrayBuffer | Blob | File;
  /** File content string (alternative to src) */
  content?: string;
  /** 重新读取正文的信号，不改变预览实例身份。 */
  refreshKey?: number | string;
  /** For multiple images: array of image sources */
  srcList?: Array<string | File>;
  /** File type (auto-detected if not provided) */
  fileType?: FileType;
  /** Show refresh button @default false */
  showRefresh?: boolean;
  /** Container height @default '100%' */
  height?: number | string;
  /** Container width @default '100%' */
  width?: number | string;
  /** Show download button @default false */
  showDownload?: boolean;
  /** Custom download filename */
  downloadFileName?: string;
  /** Callback when preview is rendered */
  onRendered?: () => void;
  /** Callback when error occurs */
  onError?: (error: Error) => void;
  /** Custom class name */
  className?: string;
  /** Custom styles */
  style?: React.CSSProperties;
}

type PreviewStatus = 'idle' | 'loading' | 'success' | 'error' | 'unsupported';

// Extension to file type mapping
const EXTENSION_MAP: Record<string, FileType> = {
  // Documents
  docx: 'docx',
  doc: 'docx',
  xlsx: 'xlsx',
  xls: 'xlsx',
  pptx: 'pptx',
  ppt: 'pptx',
  pdf: 'pdf',
  // Images
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  ico: 'image',
  // Audio
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  aac: 'audio',
  flac: 'audio',
  // Video
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  avi: 'video',
  mkv: 'video',
  // HTML
  html: 'html',
  htm: 'html',
  // Markdown
  md: 'markdown',
  markdown: 'markdown',
  // Text/Code
  txt: 'text',
  json: 'text',
  xml: 'text',
  js: 'text',
  jsx: 'text',
  ts: 'text',
  tsx: 'text',
  mts: 'text',
  cts: 'text',
  uts: 'text',
  css: 'text',
  less: 'text',
  scss: 'text',
  sass: 'text',
  styl: 'text',
  stylus: 'text',
  postcss: 'text',
  pcss: 'text',
  yaml: 'text',
  yml: 'text',
  ini: 'text',
  conf: 'text',
  sh: 'text',
  bash: 'text',
  py: 'text',
  java: 'text',
  c: 'text',
  cpp: 'text',
  h: 'text',
  go: 'text',
  rs: 'text',
  rb: 'text',
  php: 'text',
  sql: 'text',
  log: 'text',
  csv: 'text',
  vue: 'text',
  nvue: 'text',
  uvue: 'text',
  wxml: 'text',
  wxss: 'text',
  wxs: 'text',
  axml: 'text',
  acss: 'text',
  sjs: 'text',
  swan: 'text',
  ttml: 'text',
  ttss: 'text',
};

// Content-Type to FileType mapping
const CONTENT_TYPE_MAP: Record<string, FileType> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'image/svg+xml': 'image',
  'image/bmp': 'image',
  'audio/mpeg': 'audio',
  'audio/wav': 'audio',
  'audio/ogg': 'audio',
  'audio/mp4': 'audio',
  'audio/aac': 'audio',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'text/html': 'html',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'text/plain': 'text',
  'text/markdown': 'markdown',
  'application/json': 'text',
  'application/xml': 'text',
};

const getFileTypeFromName = (name: string): FileType => {
  const cleanName = name.split('?')[0].split('#')[0];
  const ext = cleanName.split('.').pop()?.toLowerCase() || '';
  return EXTENSION_MAP[ext] || 'unsupported';
};

const getExtension = (name: string): string => {
  const cleanName = name.split('?')[0].split('#')[0];
  return cleanName.split('.').pop()?.toLowerCase() || '';
};

const getFileTypeFromContentType = (contentType: string): FileType => {
  const baseType = contentType.split(';')[0].trim().toLowerCase();
  return CONTENT_TYPE_MAP[baseType] || 'unsupported';
};

const getFileIcon = (type: FileType, size = 48) => {
  const iconStyle = { fontSize: size, marginBottom: 16 };
  switch (type) {
    case 'docx':
      return <FileWordOutlined style={{ ...iconStyle, color: '#2b579a' }} />;
    case 'xlsx':
      return <FileExcelOutlined style={{ ...iconStyle, color: '#217346' }} />;
    case 'pptx':
      return <FilePptOutlined style={{ ...iconStyle, color: '#d24726' }} />;
    case 'pdf':
      return <FilePdfOutlined style={{ ...iconStyle, color: '#ff4d4f' }} />;
    case 'image':
      return <FileImageOutlined style={{ ...iconStyle, color: '#1890ff' }} />;
    case 'audio':
      return <SoundOutlined style={{ ...iconStyle, color: '#722ed1' }} />;
    case 'video':
      return <PlayCircleOutlined style={{ ...iconStyle, color: '#eb2f96' }} />;
    case 'html':
      return <Html5Outlined style={{ ...iconStyle, color: '#e34c26' }} />;
    case 'markdown':
      return <FileTextOutlined style={{ ...iconStyle, color: '#083fa1' }} />;
    case 'text':
      return <CodeOutlined style={{ ...iconStyle, color: '#52c41a' }} />;
    default:
      return <FileOutlined style={{ ...iconStyle, color: '#bfbfbf' }} />;
  }
};

const getSourceUrl = (src: string | ArrayBuffer | Blob | File): string => {
  if (typeof src === 'string') return src;
  if (src instanceof File || src instanceof Blob)
    return URL.createObjectURL(src);
  return URL.createObjectURL(new Blob([src]));
};

/**
 * 将技术性错误信息转换为用户友好的中文提示
 * @param error 原始错误信息
 * @param fileType 文件类型
 * @returns 用户友好的中文错误信息
 */
const getLocalizedErrorMessage = (
  error: string | undefined,
  fileType?: string,
): string => {
  const errorStr = error?.toLowerCase() || '';

  // PPTX 相关错误
  if (
    errorStr.includes('central directory') ||
    errorStr.includes('zip file') ||
    errorStr.includes('jszip')
  ) {
    return t('PC.Components.FilePreview.errorInvalid');
  }

  // 网络相关错误
  if (
    errorStr.includes('network') ||
    errorStr.includes('fetch') ||
    errorStr.includes('failed to fetch')
  ) {
    return t('PC.Components.FilePreview.errorNetwork');
  }

  // 文件加载错误
  if (errorStr.includes('load') || errorStr.includes('loading')) {
    return t('PC.Components.FilePreview.errorFileLoad');
  }

  // 解析错误
  if (errorStr.includes('parse') || errorStr.includes('parsing')) {
    return t('PC.Components.FilePreview.errorFileParse');
  }

  // 根据文件类型返回默认错误
  switch (fileType) {
    case 'docx':
      return t('PC.Components.FilePreview.errorDocxPreview');
    case 'xlsx':
      return t('PC.Components.FilePreview.errorXlsxPreview');
    case 'pdf':
      return t('PC.Components.FilePreview.errorPdfPreview');
    case 'pptx':
      return t('PC.Components.FilePreview.errorPptxPreview');
    case 'image':
      return t('PC.Components.FilePreview.errorImageLoad');
    default:
      return t('PC.Components.FilePreview.errorDefaultPreview');
  }
};

function getPptxErrorMessage(error: unknown): string {
  const detail = error as { code?: string; message?: string } | undefined;
  switch (detail?.code) {
    case 'http':
      return t('PC.Components.FilePreview.errorFileLoad');
    case 'invalid':
      return t('PC.Components.FilePreview.errorInvalid');
    case 'legacy':
      return t('PC.Components.FilePreview.errorLegacyPpt');
    case 'tooLarge':
      return t('PC.Components.FilePreview.errorPreviewTooLarge');
    case 'damaged':
      return t('PC.Components.FilePreview.errorPptxDamaged');
    case 'incomplete':
      return t('PC.Components.FilePreview.errorPptxIncomplete');
    default:
      return getLocalizedErrorMessage(detail?.message, 'pptx');
  }
}

/**
 * 从 Markdown 文件地址中取出所在目录。
 * 地址对不上静态根路径，或文件就在工作区根上时返回空，相对图片仍按旧逻辑接到根路径。
 */
function markdownDirectoryFromSource(
  fileSrc: string | ArrayBuffer | Blob | File | undefined,
  staticFileBasePath?: string,
): string {
  if (!staticFileBasePath || typeof fileSrc !== 'string') {
    return '';
  }
  const cleanSrc = fileSrc.split(/[?#]/)[0];
  const normalizedBase = staticFileBasePath.replace(/\/+$/, '');
  const marker = `${normalizedBase}/`;
  const baseIndex = cleanSrc.indexOf(marker);
  if (baseIndex < 0) {
    return '';
  }
  const relativePath = cleanSrc.slice(baseIndex + marker.length);
  const slashIndex = relativePath.lastIndexOf('/');
  if (slashIndex <= 0) {
    return '';
  }
  return relativePath.slice(0, slashIndex);
}

/** 把图片相对路径折算到 Markdown 所在目录，`..` 停在工作区根，查询参数原样保留。 */
function resolvePathAgainstDirectory(
  directory: string,
  relativePath: string,
): string {
  const suffixIndex = relativePath.search(/[?#]/);
  const pathPart =
    suffixIndex >= 0 ? relativePath.slice(0, suffixIndex) : relativePath;
  const suffix = suffixIndex >= 0 ? relativePath.slice(suffixIndex) : '';
  const parts = directory.split('/').filter(Boolean);
  pathPart.split('/').forEach((segment) => {
    if (!segment || segment === '.') {
      return;
    }
    if (segment === '..') {
      parts.pop();
      return;
    }
    parts.push(segment);
  });
  return `${parts.join('/')}${suffix}`;
}

const FilePreviewContent: React.FC<
  FilePreviewProps & {
    localPreview?: boolean;
    onRefreshLocal?: () => void;
  }
> = ({
  src,
  staticFileBasePath,
  srcList,
  fileType,
  height = '100%',
  width = '100%',
  showDownload = false,
  showRefresh = false,
  downloadFileName,
  onRendered,
  onError,
  className,
  style,
  content: propsContent,
  refreshKey,
  localFile,
  localPreview = false,
  onRefreshLocal,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const htmlIframeCleanupRef = useRef<(() => void) | null>(null);
  const markdownScrollRef = useRef<HTMLDivElement>(null);
  const markdownAnchorCleanupRef = useRef<(() => void) | null>(null);
  const previewerRef = useRef<any>(null);
  const textRequestIdRef = useRef(0);
  const textAbortControllerRef = useRef<AbortController | null>(null);
  const loadedTextSourceRef = useRef<{
    src: FilePreviewProps['src'];
    type: FileType;
  } | null>(null);
  const pptxAbortControllerRef = useRef<AbortController | null>(null);
  const xlsxImageOverlayDisposeRef = useRef<(() => void) | null>(null);
  const downloadAbortControllerRef = useRef<AbortController | null>(null);
  const preparedPptxRef = useRef<{
    src: FilePreviewProps['src'];
    result: Awaited<ReturnType<typeof preparePptxForPreview>>;
  } | null>(null);
  const originalPptxRef = useRef<{
    src: FilePreviewProps['src'];
    buffer: ArrayBuffer;
  } | null>(null);
  const [status, setStatus] = useState<PreviewStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [downloading, setDownloading] = useState(false);
  const [detectedType, setDetectedType] = useState<FileType | undefined>();
  const [textContent, setTextContent] = useState<string>('');
  const [htmlUrl, setHtmlUrl] = useState<string | null>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [objectUrls, setObjectUrls] = useState<string[]>([]);
  // 关键修复：延迟渲染 Markdown，避免从 HTML 切换到 MD 时的闪动
  const [shouldRenderMarkdown, setShouldRenderMarkdown] =
    useState<boolean>(false);
  // 控制 Markdown 实际可见性：
  // 不使用 callback ref 返回清理函数（React 会告警），改由 effect 管理显示时机
  const [isMarkdownVisible, setIsMarkdownVisible] = useState<boolean>(false);

  const resolvedType = fileType || detectedType;

  // 性能修复：当从 HTML 切换到 Markdown 时延迟渲染，确保布局稳定
  // 使用 useEffect 延迟渲染，确保 HTML 容器已完全移除且布局稳定
  useEffect(() => {
    if (resolvedType === 'markdown' && textContent) {
      // 增加延迟时间，确保 HTML 容器完全移除且布局稳定
      const timer = setTimeout(() => {
        setShouldRenderMarkdown(true);
      }, 100); // 增加延迟时间，确保 DOM 更新和布局计算完成
      return () => clearTimeout(timer);
    } else if (resolvedType !== 'markdown') {
      // 切换到其他类型时，立即重置
      setShouldRenderMarkdown(false);
      setIsMarkdownVisible(false);
    }
  }, [resolvedType, textContent]);

  useEffect(() => {
    if (!shouldRenderMarkdown || !textContent) {
      setIsMarkdownVisible(false);
      return;
    }
    // 先隐藏，再等待 DsMarkdown 完成首轮渲染后显示，避免初始化期间闪动/抖动
    setIsMarkdownVisible(false);
    const timer = setTimeout(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsMarkdownVisible(true);
        });
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [shouldRenderMarkdown, textContent]);

  const fileName = useMemo(() => {
    if (downloadFileName) return downloadFileName;
    if (localFile) return localFile.path.split(/[\\/]/).pop() || 'download';
    if (typeof src === 'string') {
      const parts = src.split('/');
      return parts[parts.length - 1].split('?')[0] || 'download';
    }
    if (src instanceof File) return src.name;
    return 'download';
  }, [src, downloadFileName, localFile?.path]);

  useEffect(() => {
    return () => {
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [objectUrls]);

  useEffect(() => {
    return () => {
      htmlIframeCleanupRef.current?.();
      htmlIframeCleanupRef.current = null;
      markdownAnchorCleanupRef.current?.();
      markdownAnchorCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isMarkdownVisible || !markdownScrollRef.current) {
      markdownAnchorCleanupRef.current?.();
      markdownAnchorCleanupRef.current = null;
      return;
    }

    const contentRoot =
      (markdownScrollRef.current.querySelector(
        '#file-preview-md',
      ) as HTMLElement | null) ??
      (markdownScrollRef.current.querySelector(
        '.ds-markdown',
      ) as HTMLElement | null);

    markdownAnchorCleanupRef.current = setupMarkdownAnchorHandling(
      markdownScrollRef.current,
      contentRoot,
    );

    return () => {
      markdownAnchorCleanupRef.current?.();
      markdownAnchorCleanupRef.current = null;
    };
  }, [isMarkdownVisible, textContent]);

  const imageSources = useMemo(() => {
    if (srcList && srcList.length > 0) {
      return srcList.map((item) => {
        if (typeof item === 'string') return item;
        const url = URL.createObjectURL(item);
        setObjectUrls((prev) => [...prev, url]);
        return url;
      });
    }
    if (src && resolvedType === 'image') return [getSourceUrl(src)];
    return [];
  }, [srcList, src, resolvedType]);

  const handleDownload = useCallback(async () => {
    if (!src) return;
    if (localFile) {
      setDownloading(true);
      try {
        await saveLocalFile(localFile, fileName);
      } catch (error) {
        if (!isExpiredLocalFileError(error)) {
          message.error(error instanceof Error ? error.message : String(error));
        }
        setErrorMessage(
          isExpiredLocalFileError(error)
            ? localFileReadErrorMessage(error, t)
            : getLocalizedErrorMessage(String(error), resolvedType),
        );
        onError?.(error instanceof Error ? error : new Error(String(error)));
      } finally {
        setDownloading(false);
      }
      return;
    }
    // 兼容处理只供预览，下载保持用户原件；已授权加载的 URL 也可直接下载原始 bytes。
    let downloadSource =
      resolvedType === 'pptx' && originalPptxRef.current?.src === src
        ? originalPptxRef.current.buffer
        : src;
    if (resolvedType === 'pptx' && typeof downloadSource === 'string') {
      downloadAbortControllerRef.current?.abort();
      const controller = new AbortController();
      downloadAbortControllerRef.current = controller;
      setDownloading(true);
      try {
        const { loadFilePreviewBuffer } = await import(
          '@/services/filePreview'
        );
        // 受保护 URL 仍经过业务鉴权。
        downloadSource = await loadFilePreviewBuffer(downloadSource, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        originalPptxRef.current = { src, buffer: downloadSource };
      } catch (error: any) {
        if (!controller.signal.aborted) {
          setErrorMessage(getPptxErrorMessage(error));
          onError?.(error);
        }
        return;
      } finally {
        if (downloadAbortControllerRef.current === controller) {
          downloadAbortControllerRef.current = null;
          setDownloading(false);
        }
      }
    }
    const url = getSourceUrl(downloadSource);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (typeof downloadSource !== 'string') URL.revokeObjectURL(url);
  }, [src, fileName, resolvedType, onError, localFile]);

  const initPreview = async (
    options: {
      reusePptx?: boolean;
      refreshPptx?: boolean;
      resizePdf?: boolean;
    } = {},
  ) => {
    const pdfScroll =
      options.resizePdf && previewerRef.current?.pageHeight
        ? {
            top: previewerRef.current.wrapper.scrollTop,
            pageHeight: previewerRef.current.pageHeight,
          }
        : undefined;
    const pptxScroll = options.reusePptx
      ? {
          outer: containerRef.current?.scrollTop ?? 0,
          inner: previewerRef.current?.wrapper?.scrollTop ?? 0,
        }
      : null;
    const requestId = ++textRequestIdRef.current;
    textAbortControllerRef.current?.abort();
    textAbortControllerRef.current = null;
    pptxAbortControllerRef.current?.abort();
    pptxAbortControllerRef.current = null;
    if (!options.reusePptx) {
      downloadAbortControllerRef.current?.abort();
      downloadAbortControllerRef.current = null;
      setDownloading(false);
      preparedPptxRef.current = null;
      originalPptxRef.current = null;
    }
    const isCurrentRequest = () => requestId === textRequestIdRef.current;
    if (
      !containerRef.current ||
      (!src && !srcList?.length && propsContent === undefined)
    )
      return;

    // Handle srcList for image gallery
    if (srcList && srcList.length > 0) {
      setDetectedType('image');
      setStatus('success');
      onRendered?.();
      return;
    }

    if (!src && propsContent === undefined) return;

    // Detect file type
    let type: FileType = fileType || 'unsupported';
    if (!fileType) {
      if (typeof src === 'string') {
        type = getFileTypeFromName(src);
        // Try Content-Type for URLs without extension
        if (type === 'unsupported') {
          try {
            const response = await fetch(src, {
              method: 'HEAD',
              ...(localPreview ? { credentials: 'omit' as const } : {}),
            });
            const contentType = response.headers.get('Content-Type');
            if (contentType) type = getFileTypeFromContentType(contentType);
          } catch (e) {
            console.warn('Failed to detect Content-Type:', e);
          }
        }
      } else if (src instanceof File) {
        type = getFileTypeFromName(src.name);
        if (type === 'unsupported' && src.type)
          type = getFileTypeFromContentType(src.type);
      } else if (src instanceof Blob && src.type) {
        type = getFileTypeFromContentType(src.type);
      }
    }

    if (!isCurrentRequest()) return;
    setDetectedType(type);

    if (type === 'unsupported') {
      setStatus('unsupported');
      return;
    }

    // Native browser types
    if (['image', 'audio', 'video'].includes(type)) {
      setStatus('success');
      onRendered?.();
      return;
    }

    // Text-based types
    if (['markdown', 'text'].includes(type)) {
      if (propsContent !== undefined) {
        loadedTextSourceRef.current = { src, type };
        setTextContent(propsContent);
        setStatus('success');
        onRendered?.();
        return;
      }
      // 同一 Markdown 后台刷新时保留已展示的 DOM，正文相同则不会重新解析。
      const preserveMarkdown =
        type === 'markdown' &&
        status === 'success' &&
        loadedTextSourceRef.current?.src === src &&
        loadedTextSourceRef.current?.type === type;
      if (!preserveMarkdown) setStatus('loading');
      const controller = new AbortController();
      textAbortControllerRef.current = controller;
      try {
        let content: string;
        if (typeof src === 'string') {
          const response = await fetch(src, {
            signal: controller.signal,
            ...(localPreview ? { credentials: 'omit' as const } : {}),
            ...(refreshKey !== undefined ? { cache: 'no-cache' as const } : {}),
          });
          // 非 2xx（文件不存在/网关拒绝）时响应体是错误报文，走失败态而非当文档渲染
          if (!response.ok) {
            throw new Error(`Load file failed: ${response.status}`);
          }
          const fileSize = localPreview
            ? Number(response.headers.get('Content-Length'))
            : 0;
          if (
            localPreview &&
            Number.isFinite(fileSize) &&
            fileSize > 50 * 1024 * 1024
          ) {
            void response.body?.cancel().catch(() => undefined);
            throw new Error('Preview file exceeds 50MB');
          }
          content = await response.text();
        } else if (src instanceof File || src instanceof Blob) {
          content = await src.text();
        } else {
          content = new TextDecoder().decode(src);
        }
        if (!isCurrentRequest()) return;
        loadedTextSourceRef.current = { src, type };
        setTextContent(content);
        setStatus('success');
        onRendered?.();
      } catch (error: any) {
        if (!isCurrentRequest() || controller.signal.aborted) return;
        setStatus('error');
        setErrorMessage(t('PC.Components.FilePreview.errorLoadFileContent'));
        onError?.(error);
      }
      return;
    }

    // HTML handling：优先使用 src URL，避免 srcDoc 下 hash 锚点解析到主应用路由
    if (type === 'html') {
      if (typeof src === 'string') {
        setHtmlUrl(src);
        setTextContent(propsContent || '');
        setStatus('success');
        onRendered?.();
        return;
      }
      if (propsContent) {
        setHtmlUrl(null);
        setTextContent(propsContent);
        setStatus('success');
        onRendered?.();
        return;
      }
      setStatus('loading');
      setHtmlUrl(null);
      try {
        let content: string;
        if (src instanceof File || src instanceof Blob) {
          content = await src.text();
        } else {
          content = new TextDecoder().decode(src as ArrayBuffer);
        }
        setTextContent(content);
        setStatus('success');
        onRendered?.();
      } catch (error: any) {
        setStatus('error');
        setErrorMessage(t('PC.Components.FilePreview.errorLoadHtmlContent'));
        onError?.(error);
      }
      return;
    }

    // Document types with library preview
    setStatus('loading');
    setErrorMessage('');

    xlsxImageOverlayDisposeRef.current?.();
    xlsxImageOverlayDisposeRef.current = null;
    if (previewerRef.current) {
      try {
        previewerRef.current.destroy?.();
      } catch (e) {
        /* ignore */
      }
      previewerRef.current = null;
    }

    containerRef.current.innerHTML = '';

    let previewer: any;
    let pptxHost: HTMLDivElement | undefined;
    try {
      let previewSrc: any = src;

      // 表格和文档插件会自己用 XHR 打开字符串地址，不带页面的登录头。
      // 远程静态地址会被重定向到登录页，浏览器以跨域拦截。先按业务鉴权读成内容再交给插件。
      if (typeof src === 'string' && ['docx', 'xlsx'].includes(type)) {
        const controller = new AbortController();
        pptxAbortControllerRef.current = controller;
        const { loadFilePreviewBuffer } = await import(
          '@/services/filePreview'
        );
        previewSrc = await loadFilePreviewBuffer(src, {
          signal: controller.signal,
          refresh: options.refreshPptx || refreshKey !== undefined,
        });
        if (!isCurrentRequest() || controller.signal.aborted) return;
      }

      if (src instanceof File && !['pptx', 'pdf'].includes(type)) {
        previewSrc = await src.arrayBuffer();
      }

      switch (type) {
        case 'docx':
          previewer = jsPreviewDocx.init(containerRef.current);
          await previewer.preview(previewSrc);
          break;
        case 'xlsx': {
          // 插件不改原文件。先整理命名空间前缀和绝对关系路径，再处理 openpyxl 批注；仍失败再去掉绘图重试。
          previewer = jsPreviewExcel.init(containerRef.current, {
            transformData: restoreXlsxPreviewFontSize,
          });
          let overlayImages: Awaited<ReturnType<typeof extractXlsxImages>> = [];
          const normalizedPackage = await normalizeXlsxPackage(previewSrc);
          const packageInput = normalizedPackage ?? previewSrc;
          const normalizedComments = await normalizeXlsxComments(packageInput);
          let previewInput = normalizedComments ?? packageInput;
          let previewError: unknown = null;
          try {
            await previewer.preview(previewInput);
          } catch (error) {
            previewError = error;
          }
          if (
            previewError &&
            !normalizedComments &&
            isCurrentRequest() &&
            containerRef.current
          ) {
            const fixed = await normalizeXlsxComments(
              previewer?.fileData ?? packageInput,
            );
            if (fixed) {
              previewInput = fixed;
              try {
                previewer.destroy?.();
              } catch (e) {
                /* ignore */
              }
              containerRef.current.innerHTML = '';
              previewer = jsPreviewExcel.init(containerRef.current, {
                transformData: restoreXlsxPreviewFontSize,
              });
              try {
                await previewer.preview(previewInput);
                previewError = null;
              } catch (error) {
                previewError = error;
              }
            }
          }
          if (previewError) {
            const error = previewError;
            const fallback = await omitXlsxDrawings(
              previewer?.fileData ?? previewInput,
            );
            if (fallback && isCurrentRequest() && containerRef.current) {
              overlayImages = await extractXlsxImages(
                previewer?.fileData ?? previewSrc,
              );
              try {
                previewer.destroy?.();
              } catch (e) {
                /* ignore */
              }
              if (isCurrentRequest() && containerRef.current) {
                containerRef.current.innerHTML = '';
                previewer = jsPreviewExcel.init(containerRef.current, {
                  transformData: restoreXlsxPreviewFontSize,
                });
                try {
                  await previewer.preview(fallback);
                  previewError = null;
                } catch (retryError) {
                  previewError = error;
                }
              }
            }
          }
          // 插件失败时会留下空的 sheet3，正文仍在工作表里，这里直接铺回去。
          if (
            !xlsxSheetsHaveCellText(previewer?.xs?.getData?.()) &&
            isCurrentRequest() &&
            containerRef.current
          ) {
            const sheets = await readXlsxPreviewSheets(
              previewer?.fileData ?? previewInput ?? previewSrc,
            );
            if (sheets && isCurrentRequest() && containerRef.current) {
              try {
                previewer?.destroy?.();
              } catch (e) {
                /* ignore */
              }
              containerRef.current.innerHTML = '';
              previewer = jsPreviewExcel.init(containerRef.current);
              previewer.xs.loadData(sheets);
              previewError = null;
            }
          }
          if (!isCurrentRequest() || !containerRef.current) break;
          if (previewError) throw previewError;
          const modelImages = overlayImages.length
            ? overlayImages
            : imagesFromPreviewer(previewer);
          const showImages = (images: typeof modelImages) => {
            if (
              !isCurrentRequest() ||
              !containerRef.current ||
              !images.length
            ) {
              return;
            }
            xlsxImageOverlayDisposeRef.current?.();
            xlsxImageOverlayDisposeRef.current = mountXlsxImageOverlay(
              containerRef.current,
              previewer,
              images,
            );
          };
          showImages(modelImages);
          if (!overlayImages.length) {
            const imageSource = previewer?.fileData ?? previewSrc;
            void extractXlsxImages(imageSource, {
              includeDrawings: !previewerHasSheetImages(previewer),
            })
              .then((extra) => {
                if (!extra.length) return;
                showImages([...modelImages, ...extra]);
              })
              .catch((overlayError) => {
                console.warn('[FilePreview] xlsx 图片叠层失败', overlayError);
              });
          }
          break;
        }
        case 'pdf': {
          if (!src) return;
          const controller = new AbortController();
          pptxAbortControllerRef.current = controller;
          const { loadFilePreviewBuffer } = await import(
            '@/services/filePreview'
          );
          // URL 读取与其他文档共用鉴权、取消和手动刷新逻辑，插件只负责渲染。
          previewSrc = await loadFilePreviewBuffer(src, {
            signal: controller.signal,
            refresh: options.refreshPptx || refreshKey !== undefined,
          });
          if (!isCurrentRequest() || controller.signal.aborted) return;
          const container = containerRef.current;
          const pdfWidth = await waitForPdfLayout(container, controller.signal);
          if (!isCurrentRequest() || controller.signal.aborted) return;
          previewer = jsPreviewPdf.init(containerRef.current, {
            ...bundledPdfResources,
            width: pdfWidth,
            onError: (e: any) => {
              if (!isCurrentRequest()) return;
              setStatus('error');
              setErrorMessage(getLocalizedErrorMessage(e?.message, 'pdf'));
              onError?.(e);
            },
            onRendered: () => {
              if (!isCurrentRequest()) return;
              setStatus('success');
              onRendered?.();
            },
          });
          improvePdfScrolling(previewer, pdfScroll);
          previewerRef.current = previewer;
          await previewer.preview(previewSrc);
          break;
        }
        case 'pptx': {
          if (!src) return;
          const controller = new AbortController();
          pptxAbortControllerRef.current = controller;
          let prepared =
            options.reusePptx && preparedPptxRef.current?.src === src
              ? preparedPptxRef.current.result
              : null;
          if (!prepared) {
            const { loadFilePreviewBuffer } = await import(
              '@/services/filePreview'
            );
            if (!isCurrentRequest() || controller.signal.aborted) return;
            const buffer = await loadFilePreviewBuffer(src, {
              signal: controller.signal,
              refresh: options.refreshPptx || refreshKey !== undefined,
            });
            if (!isCurrentRequest() || controller.signal.aborted) return;
            originalPptxRef.current = { src, buffer };
            prepared = await preparePptxForPreview(buffer, {
              signal: controller.signal,
            });
            if (!isCurrentRequest() || controller.signal.aborted) return;
            preparedPptxRef.current = { src, result: prepared };
          }
          // 由于初始化时容器 display: none，clientHeight 可能为 0
          // 尝试从父容器获取尺寸，或使用传入的 height/width 属性
          const parentEl = containerRef.current.parentElement;
          const containerWidth =
            containerRef.current.clientWidth ||
            parentEl?.clientWidth ||
            (typeof width === 'number' ? width : 800);
          const containerHeight =
            containerRef.current.clientHeight ||
            parentEl?.clientHeight ||
            (typeof height === 'number' ? height : 600);

          // 旧库不支持中止解析。每次使用独立 host，过期任务只能写自己的离屏 DOM。
          pptxHost = document.createElement('div');
          previewer = pptxInit(pptxHost, {
            width: containerWidth,
            height: containerHeight,
          });
          previewerRef.current = previewer;
          // load 只解析；确认请求仍有效后才创建页面和图表等渲染资源。
          await previewer.load(prepared.buffer);
          if (!isCurrentRequest() || controller.signal.aborted) {
            pptxHost.replaceChildren();
            return;
          }
          for (
            let index = 0;
            index < previewer.pptx.slides.length;
            index += 1
          ) {
            previewer.htmlRender.renderSlide(index);
          }
          validateAndOrderPptxSlides(previewer, pptxHost, prepared.slidePaths);
          containerRef.current.replaceChildren(pptxHost);
          if (pptxScroll) {
            containerRef.current.scrollTop = pptxScroll.outer;
            if (previewer.wrapper) {
              previewer.wrapper.scrollTop = pptxScroll.inner;
            }
          }
          break;
        }
      }

      if (!isCurrentRequest()) return;
      previewerRef.current = previewer;
      if (type !== 'pdf') {
        setStatus('success');
        onRendered?.();
      }
    } catch (error: any) {
      if (!isCurrentRequest() || error?.name === 'AbortError') return;
      if (type === 'pptx') {
        previewer?.destroy?.();
        if (previewerRef.current === previewer) previewerRef.current = null;
        pptxHost?.replaceChildren();
      }
      console.error('File preview error:', error);
      setStatus('error');
      // 使用用户友好的中文错误信息
      const friendlyMessage =
        type === 'pptx'
          ? getPptxErrorMessage(error)
          : getLocalizedErrorMessage(error?.message, type);
      setErrorMessage(friendlyMessage);
      onError?.(error);
    }
  };

  useEffect(() => {
    if (src || srcList?.length || propsContent !== undefined) {
      initPreview();
    } else {
      setStatus('idle');
    }
    return () => {
      textRequestIdRef.current += 1;
      textAbortControllerRef.current?.abort();
      pptxAbortControllerRef.current?.abort();
      xlsxImageOverlayDisposeRef.current?.();
      xlsxImageOverlayDisposeRef.current = null;
      downloadAbortControllerRef.current?.abort();
      downloadAbortControllerRef.current = null;
      preparedPptxRef.current = null;
      originalPptxRef.current = null;
      if (previewerRef.current) {
        try {
          previewerRef.current.destroy?.();
        } catch (e) {
          /* ignore */
        }
        previewerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, srcList, fileType, propsContent, refreshKey]);

  // ResizeObserver 监听容器尺寸变化
  const lastSizeRef = useRef<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    let resizeTimeout: ReturnType<typeof setTimeout> | null = null;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;

      const { width, height } = entry.contentRect;
      // KeepAlive / 收起面板可能报告零尺寸，不触发隐藏文稿的重渲染。
      if (width <= 0 || height <= 0) return;

      // 检查尺寸是否有显著变化（阈值 10px），避免重复初始化
      const lastSize = lastSizeRef.current;
      if (
        lastSize &&
        Math.abs(lastSize.width - width) < 10 &&
        Math.abs(lastSize.height - height) < 10
      ) {
        return;
      }

      // 使用 debounce 避免频繁触发
      if (resizeTimeout) clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        // 只有在已成功渲染且是需要尺寸的类型时才重新初始化
        if (
          status === 'success' &&
          resolvedType &&
          ['pptx', 'xlsx', 'pdf', 'docx'].includes(resolvedType)
        ) {
          lastSizeRef.current = { width, height };
          initPreview({
            reusePptx: resolvedType === 'pptx',
            resizePdf: resolvedType === 'pdf',
          });
        }
      }, 500);
    });

    // 监听父容器而非自身（因为自身可能 display: none）
    const parentEl = containerRef.current.parentElement;
    if (parentEl) {
      // 初始化时记录尺寸
      lastSizeRef.current = {
        width: parentEl.clientWidth,
        height: parentEl.clientHeight,
      };
      resizeObserver.observe(parentEl);
    }

    return () => {
      if (resizeTimeout) clearTimeout(resizeTimeout);
      resizeObserver.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, resolvedType]);

  const handleRetry = () => {
    if (onRefreshLocal) {
      onRefreshLocal();
      return;
    }
    initPreview({ refreshPptx: true });
  };

  const handlePrevImage = () => {
    setCurrentImageIndex((prev) =>
      prev > 0 ? prev - 1 : imageSources.length - 1,
    );
  };

  const handleNextImage = () => {
    setCurrentImageIndex((prev) =>
      prev < imageSources.length - 1 ? prev + 1 : 0,
    );
  };

  /** HTML iframe 加载完成后绑定锚点点击处理 */
  const handleHtmlIframeLoad = useCallback(
    (event: React.SyntheticEvent<HTMLIFrameElement>) => {
      htmlIframeCleanupRef.current?.();
      htmlIframeCleanupRef.current = setupHtmlIframeAnchorHandling(
        event.currentTarget,
      );
    },
    [],
  );

  // 统一的图片路径处理函数
  const normalizeImageSrc = useCallback(
    (imageSrc: string) => {
      if (!imageSrc || !staticFileBasePath) return imageSrc;
      if (localPreview && typeof src === 'string') {
        // 协议 handler 校验资源根和符号链接边界；畸形 URL 保留原有错误处理。
        try {
          // 旧文档内的同会话静态图片仍属于本机来源，不能重新请求云端代理。
          const resource = new URL(imageSrc, 'https://file.invalid');
          const legacy = /^\/api\/computer\/static\/(\d+)\/(.+)$/.exec(
            resource.pathname,
          );
          if (legacy) {
            if (legacy[1] !== String(localFile?.cId)) return '';
            if (resource.searchParams.get('customTargetDir')) {
              // 自定义根由原生协议与授权根核对，页面不能自行扩大资源授权。
              return new URL(
                `${resource.pathname}${resource.search}${resource.hash}`,
                staticFileBasePath,
              ).href;
            }
            return new URL(
              `${legacy[2]}${resource.search}${resource.hash}`,
              staticFileBasePath,
            ).href;
          }
          return new URL(imageSrc, src).href;
        } catch {
          return imageSrc;
        }
      }

      // 外部链接直接返回
      if (imageSrc.startsWith('http') || imageSrc.startsWith('data:')) {
        return imageSrc;
      }

      // 以 / 开头的绝对路径
      if (imageSrc.startsWith('/')) {
        // 已经是完整的静态资源路径，直接返回
        if (imageSrc.startsWith('/api/computer/static/')) {
          return imageSrc;
        }

        // 其他绝对路径，如果有 staticFileBasePath，则在前面拼上
        return `${staticFileBasePath}${imageSrc}`;
      }

      const markdownDirectory = markdownDirectoryFromSource(
        src,
        staticFileBasePath,
      );
      // 文件在工作区根上，或地址里看不出目录时，保持原来接到根路径的写法
      if (!markdownDirectory) {
        const normalized = imageSrc
          .replace(/^\.\//, '') // ./ -> 空
          .replace(/^\.\.\//, '') // ../ -> 空
          .replace(/\/\.\//g, '/'); // /a/./b -> /a/b

        return `${staticFileBasePath}/${normalized}`;
      }

      // 子目录里的 Markdown：images/a.png、./a.png、../a.png 相对当前文件所在目录
      return `${staticFileBasePath}/${resolvePathAgainstDirectory(
        markdownDirectory,
        imageSrc,
      )}`;
    },
    [src, staticFileBasePath, localPreview, localFile?.cId],
  );

  // 对 Markdown 文本中的图片链接进行统一路径处理，并拆开反引号包裹的 $...$ / LaTeX
  const processedMarkdown = useMemo(() => {
    if (!textContent) return textContent;

    // 仅处理标准图片语法 ![alt](url)
    const withImages = textContent.replace(
      /(!\[[^\]]*\]\()([^)\s]+)(\))/g,
      (match, prefix, url, suffix) => {
        const normalizedUrl = normalizeImageSrc(url);
        return `${prefix}${normalizedUrl}${suffix}`;
      },
    );
    return unwrapLatexInlineCode(withImages);
  }, [textContent, normalizeImageSrc]);

  const markdownTableLabel = t('PC.Components.MarkdownRenderer.tableCodeBlock');
  // 缓存元素而非 render 函数，避免父级/可见性更新重新解析整篇文档。
  // 表格组件读取运行时词典，译文变化也必须使缓存失效。
  const markdownContent = useMemo(
    () => (
      <ReactMarkdown
        remarkPlugins={FILE_PREVIEW_REMARK_PLUGINS}
        rehypePlugins={FILE_PREVIEW_REHYPE_PLUGINS}
        components={FILE_PREVIEW_MARKDOWN_COMPONENTS}
        urlTransform={(url, key) => {
          const normalized =
            localPreview && key === 'src' ? normalizeImageSrc(url) : url;
          return normalized.startsWith('nuwax-local://')
            ? normalized
            : defaultUrlTransform(normalized);
        }}
      >
        {processedMarkdown}
      </ReactMarkdown>
    ),
    [processedMarkdown, markdownTableLabel, localPreview, normalizeImageSrc],
  );

  const renderPreviewContent = () => {
    if (!resolvedType) return null;

    switch (resolvedType) {
      case 'image':
        return (
          <div className={styles.imagePreview}>
            {imageSources.length > 1 && (
              <Button
                className={styles.imageNavBtn}
                icon={<LeftOutlined />}
                onClick={handlePrevImage}
              />
            )}
            <img
              src={imageSources[currentImageIndex]}
              alt="preview"
              className={styles.previewImage}
              onError={() => {
                setStatus('error');
                setErrorMessage(
                  t('PC.Components.FilePreview.errorImageLoadCheckFile'),
                );
              }}
            />
            {imageSources.length > 1 && (
              <>
                <Button
                  className={`${styles.imageNavBtn} ${styles.imageNavRight}`}
                  icon={<RightOutlined />}
                  onClick={handleNextImage}
                />
                <div className={styles.imageCounter}>
                  {currentImageIndex + 1} / {imageSources.length}
                </div>
              </>
            )}
          </div>
        );
      case 'audio':
        return (
          <div className={styles.audioPreview}>
            {getFileIcon('audio', 64)}
            <audio controls className={styles.audioPlayer}>
              <source src={getSourceUrl(src!)} />
            </audio>
          </div>
        );
      case 'video':
        return (
          <div className={styles.videoPreview}>
            <video controls className={styles.videoPlayer}>
              <source src={getSourceUrl(src!)} />
            </video>
          </div>
        );
      case 'html':
        return (
          <div className={styles.htmlPreview}>
            <iframe
              src={htmlUrl || undefined}
              srcDoc={htmlUrl ? undefined : textContent}
              sandbox={
                localPreview
                  ? 'allow-scripts allow-same-origin'
                  : HTML_PREVIEW_SANDBOX
              }
              referrerPolicy={localPreview ? 'no-referrer' : undefined}
              className={styles.htmlFrame}
              title="HTML Preview"
              onLoad={handleHtmlIframeLoad}
            />
          </div>
        );
      case 'markdown':
        return (
          <div
            className={`${styles.markdownPreview} ${styles['p-16']}`}
            style={{
              width: '100%',
              height: '100%',
              minHeight: 0,
              maxHeight: '100%',
              contain: 'layout style paint',
              boxSizing: 'border-box',
              position: 'relative',
            }}
          >
            {shouldRenderMarkdown && textContent && (
              <div
                ref={markdownScrollRef}
                className="ds-markdown"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  padding: '24px',
                  overflow: 'auto',
                  opacity: isMarkdownVisible ? 1 : 0,
                  visibility: isMarkdownVisible ? 'visible' : 'hidden',
                  pointerEvents: isMarkdownVisible ? 'auto' : 'none',
                  transition: 'opacity 0.3s ease-in-out',
                }}
              >
                {markdownContent}
              </div>
            )}
          </div>
        );
      case 'text':
        return (
          <div className={styles.textPreview}>
            <pre className={styles.codeBlock}>
              <code>{textContent}</code>
            </pre>
          </div>
        );
      default:
        return null;
    }
  };

  // 判断是否需要滚动支持（文档类型需要滚动，Excel 除外，它有自己的滚动条）
  const needsScroll = ['docx', 'pdf', 'pptx'].includes(resolvedType || '');

  // 是否应该显示内容（占据布局空间）
  const shouldShowContent = ['docx', 'xlsx', 'pdf', 'pptx'].includes(
    resolvedType || '',
  );

  return (
    <div
      className={`${styles.filePreviewContainer} ${
        needsScroll ? styles.scrollable : ''
      } ${className || ''}`}
      style={{ width, height, ...style }}
    >
      {/* 工具栏 */}
      {(showRefresh || showDownload) && src && status === 'success' && (
        <div className={styles.toolbar}>
          {showRefresh && (
            <Tooltip title={t('PC.Components.FilePreview.tooltipRefresh')}>
              <Button
                className={styles.toolbarBtn}
                icon={<ReloadOutlined />}
                onClick={handleRetry}
                type="text"
              />
            </Tooltip>
          )}
          {showDownload && (
            <Tooltip title={t('PC.Components.FilePreview.tooltipDownload')}>
              <Button
                className={styles.toolbarBtn}
                icon={<CloudDownloadOutlined />}
                loading={downloading}
                onClick={handleDownload}
                type="text"
              />
            </Tooltip>
          )}
        </div>
      )}

      {status === 'idle' && !src && !srcList?.length && (
        <div className={styles.placeholder}>
          <FileOutlined
            style={{ fontSize: 48, color: '#bfbfbf', marginBottom: 16 }}
          />
          <p>{t('PC.Components.FilePreview.emptyNoFile')}</p>
        </div>
      )}

      {status === 'loading' && (
        <div className={styles.loadingOverlay}>
          {resolvedType && getFileIcon(resolvedType)}
          <Spin size="large" />
          <span className={styles.loadingText}>
            {t('PC.Components.FilePreview.loadingPreview')}
          </span>
        </div>
      )}

      {status === 'error' && (
        <div className={styles.errorOverlay}>
          <Alert
            message={t('PC.Components.FilePreview.alertPreviewFailed')}
            description={
              errorMessage || t('PC.Components.FilePreview.alertCannotPreview')
            }
            type="error"
            showIcon
            action={
              <div>
                <Button
                  size="small"
                  type="primary"
                  icon={<ReloadOutlined />}
                  onClick={handleRetry}
                >
                  {t('PC.Components.FilePreview.retry')}
                </Button>
                {src && (showDownload || resolvedType === 'pptx') && (
                  <Button
                    size="small"
                    icon={<CloudDownloadOutlined />}
                    loading={downloading}
                    onClick={handleDownload}
                  >
                    {t('PC.Components.FilePreview.downloadFile')}
                  </Button>
                )}
              </div>
            }
          />
        </div>
      )}

      {status === 'unsupported' && (
        <div className={styles.unsupportedOverlay}>
          {getFileIcon('unsupported', 64)}
          <p className={styles.unsupportedText}>
            {t('PC.Components.FilePreview.unsupportedType')}
          </p>
          <p className={styles.unsupportedHint}>
            {t(
              'PC.Components.FilePreview.fileTypeLabel',
              getExtension(fileName),
            )}
          </p>
          {showDownload && (
            <Button
              type="primary"
              icon={<CloudDownloadOutlined />}
              onClick={handleDownload}
            >
              {t('PC.Components.FilePreview.downloadFile')}
            </Button>
          )}
        </div>
      )}

      {status === 'success' &&
        ['image', 'audio', 'video', 'html', 'markdown', 'text'].includes(
          resolvedType || '',
        ) &&
        renderPreviewContent()}

      <div
        ref={containerRef}
        className={styles.previewContent}
        style={{
          height,
          width,
          // 使用 visibility 控制显示，确保初始化时容器有尺寸
          visibility: status === 'success' ? 'visible' : 'hidden',
          // 只有在是文档类型时才占据空间（display block），否则隐藏不占据空间
          display: shouldShowContent ? 'block' : 'none',
          // Excel 不需要 overflow，因为它自己处理
          overflow: resolvedType === 'xlsx' ? 'hidden' : 'auto',
        }}
      />
    </div>
  );
};

const FilePreview: React.FC<FilePreviewProps> = (props) => {
  const preview = useLocalPreviewSource(
    props.src,
    props.localFile,
    props.refreshKey,
  );
  if (preview.loading)
    return (
      <Spin
        style={{ width: props.width ?? '100%', height: props.height ?? '100%' }}
      />
    );
  if (preview.error) {
    return (
      <Alert
        type="error"
        showIcon
        message={localFileReadErrorMessage(preview.error, t)}
        action={
          <Button onClick={preview.refresh}>
            {t('PC.Components.FilePreview.retry')}
          </Button>
        }
      />
    );
  }
  return (
    <FilePreviewContent
      {...props}
      src={preview.source}
      localFile={preview.localFile}
      localPreview={preview.isLocal}
      content={preview.isLocal ? undefined : props.content}
      staticFileBasePath={preview.baseUrl ?? props.staticFileBasePath}
      onRefreshLocal={preview.isLocal ? preview.refresh : undefined}
    />
  );
};

export default FilePreview;
