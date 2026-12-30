import SvgIcon from '@/components/base/SvgIcon';
import type { FileType } from '@/components/business-component/FilePreview';
import FilePreview from '@/components/business-component/FilePreview';
import { EllipsisTooltip } from '@/components/custom/EllipsisTooltip';
import Loading from '@/components/custom/Loading';
import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { useVirtualRows } from '@/hooks/useVirtualRows';
import { dict } from '@/services/i18nRuntime';
import type {
  SandboxFileBatchRes,
  SandboxFileConfigRes,
  SandboxFileEntryRes,
  SandboxFileListRes,
  SandboxFileSearchType,
  SandboxPodResourcesRes,
  UserComputerDto,
} from '@/services/sandboxResources';
import {
  copySandboxFiles,
  createSandboxDirectory,
  deleteSandboxFiles,
  getMyComputers,
  getSandboxFileConfig,
  getSandboxFileDownloadUrl,
  getSandboxFileStaticUrl,
  getSandboxResources,
  listSandboxFiles,
  moveSandboxFiles,
  renameSandboxFile,
  uploadSandboxFiles,
} from '@/services/sandboxResources';
import type { RequestResponse } from '@/types/interfaces/request';
import { getBusinessFileRequestAuth } from '@/utils/businessAuth';
import { openBusinessRouteWindow } from '@/utils/hostBridge/openBusinessRouteWindow';
import {
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  FileImageOutlined,
  FileOutlined,
  FileTextOutlined,
  FileZipOutlined,
  FolderAddOutlined,
  FolderOutlined,
  LoadingOutlined,
  PlaySquareOutlined,
  SnippetsOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { InputRef } from 'antd';
import {
  Button,
  Checkbox,
  Empty,
  Input,
  Modal,
  Progress,
  Segmented,
  Space,
  Spin,
  Tooltip,
  message,
} from 'antd';
import classNames from 'classnames';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { isOnlineGlobalComputer } from '../../useCloudComputers';
import styles from './index.less';

const { confirm } = Modal;
const cx = classNames.bind(styles);

interface CloudComputerManageProps {
  onBack: () => void;
  /** 我的电脑页是否已经查过云电脑列表 */
  cacheReady?: boolean;
  /** 已缓存的云电脑列表，有数据时进入本页不再重复请求 */
  cachedComputers?: UserComputerDto[];
  /** 已缓存的资源，按 sandboxId 存放 */
  cachedResources?: Record<number, SandboxPodResourcesRes>;
  /** 第一台云电脑的资源是否仍在查询 */
  cachedResourcesLoading?: boolean;
  /** 本页新查到的资源写回我的电脑页缓存 */
  onResourcesLoaded?: (
    sandboxId: number,
    resources: SandboxPodResourcesRes,
  ) => void;
}

interface CloudComputerClipboardItem {
  sandboxId: number;
  items: Array<{ path: string; name: string }>;
}

// 保持在页面级模块中：切换云电脑 / 离开再返回云电脑管理后，复制内容仍可粘贴
let computerClipboard: CloudComputerClipboardItem | null = null;

/** 文件列表单行固定高度，需与样式 .file-row height 保持一致 */
const FILE_ROW_HEIGHT = 52;
/** 超过该条数后启用虚拟滚动 */
const FILE_LIST_VIRTUALIZE_THRESHOLD = 80;

type FileKind = 'video' | 'image' | 'audio' | 'archive' | 'doc' | 'other';

/** 多选拖拽时生成堆叠名称的拖拽预览图 */
const createMultiDragGhost = (names: string[]): HTMLElement => {
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'position:fixed;left:-9999px;top:-9999px;z-index:2147483647;pointer-events:none;' +
    'display:flex;flex-direction:column;gap:2px;padding:4px 30px 4px 4px;width:max-content;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
  names.slice(0, 4).forEach((name, index) => {
    const pill = document.createElement('div');
    pill.textContent = name;
    pill.style.cssText =
      'display:block;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' +
      'background:#5b7cfa;color:#fff;font-size:13px;line-height:20px;' +
      `padding:2px 12px;border-radius:12px;margin-left:${index * 8}px;` +
      'box-shadow:0 2px 6px rgba(59,130,246,0.25);';
    wrapper.appendChild(pill);
  });
  if (names.length > 1) {
    const badge = document.createElement('div');
    badge.textContent = String(names.length);
    badge.style.cssText =
      'position:absolute;right:0;top:50%;transform:translateY(-50%);' +
      'min-width:22px;height:22px;padding:0 4px;border-radius:11px;background:#ff4d4f;' +
      'color:#fff;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;';
    wrapper.appendChild(badge);
  }
  return wrapper;
};

// 类型集合与文件树预览（FILE_CONSTANTS / FilePreview）保持一致
const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'mov',
  'avi',
  'mkv',
  'webm',
  'flv',
  'm4v',
  'wmv',
]);
const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'ico',
  'tiff',
  'tif',
  'heic',
  'heif',
  'avif',
]);
// 仅浏览器 / FilePreview 能直接渲染的图片；heic、tiff 等先不拉文件，直接提示不支持预览
const PREVIEW_IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'ico',
]);
const PREVIEW_VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv']);
const PREVIEW_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'ogg',
  'm4a',
  'aac',
  'flac',
]);
const PREVIEW_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/bmp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);
const PREVIEW_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
]);
const PREVIEW_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
  'audio/x-wav',
  'audio/x-m4a',
]);
const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'flac',
  'aac',
  'ogg',
  'm4a',
  'm4b',
  'm4p',
  'm4r',
]);
const ARCHIVE_EXTENSIONS = new Set([
  'zip',
  'skill',
  'rar',
  '7z',
  'tar',
  'tgz',
  'gz',
  'bz2',
  'xz',
]);

const TEXT_PREVIEW_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'jsonc',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'mts',
  'cts',
  'uts',
  'css',
  'less',
  'scss',
  'sass',
  'styl',
  'stylus',
  'postcss',
  'pcss',
  'html',
  'htm',
  'vue',
  'nvue',
  'uvue',
  'wxml',
  'wxss',
  'wxs',
  'axml',
  'acss',
  'sjs',
  'swan',
  'ttml',
  'ttss',
  'xml',
  'yaml',
  'yml',
  'log',
  'csv',
  'tsv',
  'rtf',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'bat',
  'py',
  'java',
  'go',
  'rs',
  'c',
  'cpp',
  'h',
  'cs',
  'php',
  'rb',
  'swift',
  'kt',
  'scala',
  'sql',
  'ini',
  'conf',
  'toml',
  'dockerfile',
  'makefile',
]);

const EXTENSIONLESS_TEXT_FILES = new Set(['dockerfile', 'makefile']);

const getExtension = (entry: SandboxFileEntryRes): string => {
  const fromApi = (entry.extension || '').replace(/^\./, '').toLowerCase();
  if (fromApi) return fromApi.split('.').pop() || fromApi;
  const name = entry.name || '';
  const index = name.lastIndexOf('.');
  if (index > 0) return name.slice(index + 1).toLowerCase();
  const baseName = name.toLowerCase();
  return EXTENSIONLESS_TEXT_FILES.has(baseName) ? baseName : '';
};

const getFileKind = (entry: SandboxFileEntryRes, ext: string): FileKind => {
  const mime = (entry.mimeType || '').toLowerCase();
  // 扩展名已知时优先按扩展名归类（与文件树一致），避免 .ts 等与视频容器
  // （如 MPEG-TS 的 video/mp2t）同名的扩展名被 MIME 误判
  if (TEXT_PREVIEW_EXTENSIONS.has(ext)) return 'doc';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'archive';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (!ext) return 'other';
  return 'doc';
};

const KIND_LABEL_KEYS: Record<FileKind, string> = {
  video: 'PC.Pages.CloudComputerManage.kindVideo',
  image: 'PC.Pages.CloudComputerManage.kindImage',
  audio: 'PC.Pages.CloudComputerManage.kindAudio',
  archive: 'PC.Pages.CloudComputerManage.kindArchive',
  doc: 'PC.Pages.CloudComputerManage.kindDoc',
  other: 'PC.Pages.CloudComputerManage.kindOther',
};

const PREVIEW_TYPE_BY_EXTENSION: Record<string, FileType> = {
  // 仅新版 Office 格式支持在线预览；.doc/.xls/.ppt 旧二进制格式直接提示不支持
  docx: 'docx',
  xlsx: 'xlsx',
  pptx: 'pptx',
  pdf: 'pdf',
  html: 'html',
  htm: 'html',
  md: 'markdown',
  markdown: 'markdown',
};

const TEXTUAL_PREVIEW_TYPES: FileType[] = ['text', 'markdown', 'html'];
// 图片 / 音视频由浏览器直接请求 src，带不上本地开发的 Authorization，需先鉴权拉取再预览
const NATIVE_MEDIA_PREVIEW_TYPES: FileType[] = ['image', 'video', 'audio'];

/** 未登录时静态接口可能仍返回 200 + JSON 信封；真正的 .json 文件不能按 Content-Type 误判。 */
const isPreviewAuthErrorText = (text: string): boolean => {
  try {
    const data = JSON.parse(text) as { code?: string | number };
    return String(data?.code) === '4010';
  } catch {
    return false;
  }
};

const getPreviewFileType = (entry: SandboxFileEntryRes): FileType | null => {
  const ext = getExtension(entry);
  const mime = (entry.mimeType || '').toLowerCase();
  if (PREVIEW_TYPE_BY_EXTENSION[ext]) return PREVIEW_TYPE_BY_EXTENSION[ext];
  // 扩展名优先于 MIME：避免 .ts 被 video/mp2t 误判为视频
  if (TEXT_PREVIEW_EXTENSIONS.has(ext)) return 'text';
  if (PREVIEW_IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (PREVIEW_VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (PREVIEW_AUDIO_EXTENSIONS.has(ext)) return 'audio';
  // 已知扩展名但不在预览白名单里（heic / tiff / flv 等）直接视为不支持，不再按 MIME 回落去加载
  if (ext) return null;
  if (mime === 'application/pdf') return 'pdf';
  if (PREVIEW_IMAGE_MIMES.has(mime)) return 'image';
  if (PREVIEW_VIDEO_MIMES.has(mime)) return 'video';
  if (PREVIEW_AUDIO_MIMES.has(mime)) return 'audio';
  if (mime === 'text/html') return 'html';
  if (mime === 'text/markdown') return 'markdown';
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('xml')
  ) {
    return 'text';
  }
  return null;
};

const trimNumber = (value: number, digits = 1): string => {
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
};

const formatBytes = (bytes?: number | null): string => {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = value >= 100 ? 0 : 1;
  return `${trimNumber(value, digits)} ${units[unitIndex]}`;
};

// 已使用空间自带单位，最小单位 MB；总容量仍以 GB 展示
const formatUsedStorage = (bytes: number): string => {
  const mb = bytes / 1024 ** 2;
  if (mb < 1024) return `${trimNumber(mb, mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  if (gb < 1024) return `${trimNumber(gb, gb >= 100 ? 0 : 1)} GB`;
  const tb = gb / 1024;
  return `${trimNumber(tb, tb >= 100 ? 0 : 1)} TB`;
};

const formatGb = (bytes: number): string => {
  const gb = bytes / 1024 ** 3;
  return trimNumber(gb, gb >= 100 ? 0 : 1);
};

const pad2 = (value: number): string => String(value).padStart(2, '0');

const formatModified = (mtimeMs?: number | null): string => {
  if (mtimeMs === null || mtimeMs === undefined) return '-';
  const date = new Date(mtimeMs);
  if (Number.isNaN(date.getTime())) return '-';
  const monthDay = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const hourMinute = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const now = new Date();
  if (date.getFullYear() === now.getFullYear()) {
    return `${monthDay} ${hourMinute}`;
  }
  return `${date.getFullYear()}-${monthDay} ${hourMinute}`;
};

const getKindIcon = (kind: FileKind): React.ReactNode => {
  switch (kind) {
    case 'video':
      return <PlaySquareOutlined />;
    case 'image':
      return <FileImageOutlined />;
    case 'archive':
      return <FileZipOutlined />;
    case 'doc':
      return <FileTextOutlined />;
    default:
      return <FileOutlined />;
  }
};

interface EntryNameProps {
  name: string;
  isProtected?: boolean;
  suffix?: React.ReactNode;
}

/**
 * 文件 / 文件夹名称：复用 EllipsisTooltip，仅在溢出时显示完整名称提示。
 */
const EntryName: React.FC<EntryNameProps> = ({ name, isProtected, suffix }) => (
  <span className={styles['entry-name']}>
    <EllipsisTooltip
      className={styles['entry-name-text']}
      text={name}
      placement="top"
    />
    {suffix}
    {isProtected && (
      <span className={styles['protected-tag']}>
        {dict('PC.Pages.CloudComputerManage.protectedTag')}
      </span>
    )}
  </span>
);

/**
 * 云电脑管理：左侧云电脑列表，右侧云电脑文件管理。
 */
const CloudComputerManage: React.FC<CloudComputerManageProps> = ({
  onBack,
  cacheReady,
  cachedComputers,
  cachedResources,
  cachedResourcesLoading,
  onResourcesLoaded,
}) => {
  const usingCache = cacheReady !== undefined;
  const onResourcesLoadedRef = useRef(onResourcesLoaded);
  onResourcesLoadedRef.current = onResourcesLoaded;
  const [computers, setComputers] = useState<UserComputerDto[]>(
    cacheReady ? cachedComputers || [] : [],
  );
  // 进入页面即请求云电脑列表，首屏先进入 loading，避免闪出空态
  const [computersLoading, setComputersLoading] = useState(
    cacheReady === undefined ? true : !cacheReady,
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [currentPath, setCurrentPath] = useState('');
  const [filter, setFilter] = useState<SandboxFileSearchType>('all');
  const [entries, setEntries] = useState<SandboxFileEntryRes[]>([]);
  const [listMeta, setListMeta] = useState<SandboxFileListRes | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const [fileConfig, setFileConfig] = useState<SandboxFileConfigRes | null>(
    null,
  );
  const [resources, setResources] = useState<SandboxPodResourcesRes | null>(
    null,
  );
  const [uploading, setUploading] = useState(false);
  const [pastingPath, setPastingPath] = useState<string | null>(null);
  const [draggingPaths, setDraggingPaths] = useState<string[]>([]);
  const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(
    () => new Set(),
  );
  const [marquee, setMarquee] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [previewEntry, setPreviewEntry] = useState<SandboxFileEntryRes | null>(
    null,
  );
  const [previewText, setPreviewText] = useState('');
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const previewObjectUrlRef = useRef<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetPathRef = useRef('');
  const listRequestSeq = useRef(0);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const tableCardRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const virtualListRef = useRef<HTMLDivElement>(null);
  const marqueeStartRef = useRef<{
    x: number;
    y: number;
    base: Set<string>;
  } | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: SandboxFileEntryRes | null;
    multi: boolean;
  } | null>(null);
  const [clipboard, setClipboardState] =
    useState<CloudComputerClipboardItem | null>(() => computerClipboard);
  const setClipboard = (value: CloudComputerClipboardItem | null) => {
    computerClipboard = value;
    setClipboardState(value);
  };
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameSubmittingRef = useRef(false);
  const [mkdirDialog, setMkdirDialog] = useState<{
    parentPath: string;
  } | null>(null);
  const [mkdirValue, setMkdirValue] = useState('');
  const [mkdirSubmitting, setMkdirSubmitting] = useState(false);
  const mkdirInputRef = useRef<InputRef>(null);

  const virtualRows = useVirtualRows({
    itemCount: entries.length,
    rowHeight: FILE_ROW_HEIGHT,
    scrollContainerRef: tableScrollRef,
    listContainerRef: virtualListRef,
    threshold: FILE_LIST_VIRTUALIZE_THRESHOLD,
    active: !listLoading && entries.length > 0,
  });

  // 新建文件夹弹窗打开时默认聚焦输入框
  useEffect(() => {
    if (!mkdirDialog) return;
    const timer = window.setTimeout(() => mkdirInputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [mkdirDialog]);

  // 切换目录 / 筛选条件时清空多选并回到顶部
  useEffect(() => {
    setSelectedPaths(new Set());
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
    }
  }, [selectedId, currentPath, filter]);

  /** 当前列表里可勾选的条目；受保护项不能选 */
  const selectablePaths = useMemo(
    () =>
      entries.filter((entry) => !entry.isProtected).map((entry) => entry.path),
    [entries],
  );
  const selectedSelectableCount = selectablePaths.filter((path) =>
    selectedPaths.has(path),
  ).length;
  const allSelectableSelected =
    selectablePaths.length > 0 &&
    selectedSelectableCount === selectablePaths.length;
  const someSelectableSelected =
    selectedSelectableCount > 0 && !allSelectableSelected;

  /** 表头勾选：已全选则清空，否则选中当前列表全部可选项 */
  const handleToggleSelectAll = useCallback(() => {
    setSelectedPaths(() => {
      if (allSelectableSelected) return new Set();
      return new Set(selectablePaths);
    });
  }, [allSelectableSelected, selectablePaths]);

  /** 行首勾选：只切换当前条目，不影响其它已选项 */
  const handleToggleEntrySelect = useCallback(
    (entry: SandboxFileEntryRes, checked: boolean) => {
      if (entry.isProtected) return;
      setSelectedPaths((prev) => {
        const next = new Set(prev);
        if (checked) next.add(entry.path);
        else next.delete(entry.path);
        return next;
      });
    },
    [],
  );

  const isMarqueeActive = marquee !== null;

  // 鼠标左键拖拽框选文件 / 文件夹
  useEffect(() => {
    if (!isMarqueeActive) return;
    const handleMouseMove = (event: MouseEvent) => {
      const start = marqueeStartRef.current;
      if (!start) return;
      const left = Math.min(start.x, event.clientX);
      const top = Math.min(start.y, event.clientY);
      const width = Math.abs(event.clientX - start.x);
      const height = Math.abs(event.clientY - start.y);
      setMarquee({ left, top, width, height });
      const next = new Set(start.base);
      const rows =
        tableCardRef.current?.querySelectorAll<HTMLElement>(
          '[data-entry-path]',
        );
      rows?.forEach((row) => {
        if (row.getAttribute('data-entry-protected') === 'true') return;
        const rect = row.getBoundingClientRect();
        const intersects =
          rect.left < left + width &&
          rect.right > left &&
          rect.top < top + height &&
          rect.bottom > top;
        const path = row.getAttribute('data-entry-path');
        if (intersects && path) next.add(path);
      });
      setSelectedPaths(next);
    };
    const handleMouseUp = () => {
      marqueeStartRef.current = null;
      setMarquee(null);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isMarqueeActive]);

  const selectedComputer = useMemo(
    () => computers.find((item) => item.sandboxId === selectedId) || null,
    [computers, selectedId],
  );

  const counts = listMeta?.counts || { total: 0, dirs: 0, files: 0 };

  // 加载云电脑列表（仅展示在线的云沙箱 scope=GLOBAL）
  useEffect(() => {
    const applyComputers = (cloudComputers: UserComputerDto[]) => {
      setComputers(cloudComputers);
      setSelectedId((prev) => {
        if (
          prev !== null &&
          cloudComputers.some((item) => item.sandboxId === prev)
        ) {
          return prev;
        }
        return cloudComputers[0]?.sandboxId ?? null;
      });
    };

    // 我的电脑页已经查过列表时直接复用，没有数据才重新请求
    if (usingCache) {
      if (!cacheReady) {
        setComputersLoading(true);
        return;
      }
      applyComputers(cachedComputers || []);
      setComputersLoading(false);
      return;
    }

    let active = true;
    const loadComputers = async () => {
      setComputersLoading(true);
      try {
        const res = await getMyComputers();
        if (!active) return;
        if (res.code === SUCCESS_CODE) {
          applyComputers((res.data || []).filter(isOnlineGlobalComputer));
        }
      } catch (error) {
        if (active) {
          console.error('[cloudComputer] load computers failed', error);
          message.error(dict('PC.Pages.CloudComputerManage.loadFailed'));
        }
      } finally {
        if (active) setComputersLoading(false);
      }
    };
    void loadComputers();
    return () => {
      active = false;
    };
  }, [usingCache, cacheReady, cachedComputers]);

  // 切换云电脑时加载上传配置
  useEffect(() => {
    if (selectedId === null) {
      setFileConfig(null);
      return;
    }
    let active = true;
    setFileConfig(null);
    getSandboxFileConfig({ sandboxId: selectedId })
      .then((res) => {
        if (active && res.code === SUCCESS_CODE) {
          setFileConfig(res.data);
        }
      })
      .catch((error) => {
        console.error('[cloudComputer] load file config failed', error);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  // 资源有缓存则复用，没有才请求
  useEffect(() => {
    if (selectedId === null) {
      setResources(null);
      return;
    }
    const cached = cachedResources?.[selectedId];
    if (cached) {
      setResources(cached);
      return;
    }

    let active = true;
    setResources(null);
    // 第一台云电脑的资源还在路上时先等缓存，避免重复请求
    if (
      usingCache &&
      cachedResourcesLoading &&
      selectedId === cachedComputers?.[0]?.sandboxId
    ) {
      return () => {
        active = false;
      };
    }

    getSandboxResources({ sandboxId: selectedId, includeProcesses: false })
      .then((res) => {
        if (active && res.code === SUCCESS_CODE && res.data) {
          setResources(res.data);
          onResourcesLoadedRef.current?.(selectedId, res.data);
        }
      })
      .catch((error) => {
        console.error('[cloudComputer] load resources failed', error);
      });
    return () => {
      active = false;
    };
  }, [
    selectedId,
    cachedComputers,
    cachedResources,
    cachedResourcesLoading,
    usingCache,
  ]);

  // 加载当前目录一层子项
  useEffect(() => {
    if (selectedId === null) {
      listRequestSeq.current += 1;
      setEntries([]);
      setListMeta(null);
      setListLoading(false);
      return;
    }
    const seq = ++listRequestSeq.current;
    setListLoading(true);
    const loadList = async () => {
      try {
        const res = await listSandboxFiles({
          sandboxId: selectedId,
          path: currentPath || undefined,
          type: filter === 'all' ? undefined : filter,
        });
        if (seq !== listRequestSeq.current) return;
        if (res.code === SUCCESS_CODE && res.data) {
          setEntries(res.data.entries || []);
          setListMeta(res.data);
        } else {
          setEntries([]);
          setListMeta(null);
        }
      } catch (error) {
        if (seq === listRequestSeq.current) {
          console.error('[cloudComputer] load files failed', error);
          setEntries([]);
          setListMeta(null);
        }
      } finally {
        if (seq === listRequestSeq.current) setListLoading(false);
      }
    };
    void loadList();
    return () => {
      listRequestSeq.current += 1;
    };
  }, [selectedId, currentPath, filter, refreshTick]);

  const pathSegments = useMemo(
    () =>
      currentPath
        .split('/')
        .filter(Boolean)
        .map((name, index, list) => ({
          name,
          path: list.slice(0, index + 1).join('/'),
        })),
    [currentPath],
  );

  const handleSelectComputer = (sandboxId: number) => {
    setEditingPath(null);
    setRenameValue('');
    if (sandboxId === selectedId) {
      // 再次点击当前云电脑：回到根目录并刷新；路径/筛选无变化时主动刷新避免清空后不重新加载
      if (currentPath !== '' || filter !== 'all') {
        setCurrentPath('');
        setFilter('all');
      } else {
        setRefreshTick((tick) => tick + 1);
      }
      return;
    }
    setSelectedId(sandboxId);
    setCurrentPath('');
    setFilter('all');
    setEntries([]);
    // 保留上次 counts，避免顶部 tab 数字先变成 0 再回填造成左右闪动
  };

  /** 重命名聚焦时：文件夹全选，文件只选中扩展名前的主体部分 */
  const selectRenameContent = (input: HTMLInputElement, isDir: boolean) => {
    const value = input.value;
    const dotIndex = value.lastIndexOf('.');
    if (!isDir && dotIndex > 0) {
      input.setSelectionRange(0, dotIndex);
      return;
    }
    input.select();
  };

  const handleEnterFolder = (entry: SandboxFileEntryRes) => {
    if (!entry.isDir || entry.isProtected) return;
    setEditingPath(null);
    setRenameValue('');
    setCurrentPath(entry.path);
  };

  const replacePreviewObjectUrl = (next: string | null) => {
    const prev = previewObjectUrlRef.current;
    if (prev && prev !== next) URL.revokeObjectURL(prev);
    previewObjectUrlRef.current = next;
    setPreviewObjectUrl(next);
  };

  const handlePreview = (entry: SandboxFileEntryRes) => {
    if (entry.isProtected || entry.isDir) return;
    setPreviewEntry(entry);
    setPreviewText('');
    replacePreviewObjectUrl(null);
    setPreviewError(false);
    setPreviewLoading(true);
  };

  const handleEntryOpen = (entry: SandboxFileEntryRes) => {
    if (entry.isDir) {
      handleEnterFolder(entry);
      return;
    }
    handlePreview(entry);
  };

  const handleRowClick = (
    event: React.MouseEvent,
    entry: SandboxFileEntryRes,
  ) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      setSelectedPaths((prev) => {
        const next = new Set(prev);
        if (next.has(entry.path)) next.delete(entry.path);
        else next.add(entry.path);
        return next;
      });
      return;
    }
    handleEntryOpen(entry);
  };

  // 文本与图片 / 音视频预览：静态地址需带登录态拉取。img/video 直接请求带不上 Authorization
  useEffect(() => {
    if (!previewEntry || selectedId === null) {
      replacePreviewObjectUrl(null);
      return;
    }
    const fileType = getPreviewFileType(previewEntry);
    const isTextPreview =
      !!fileType && TEXTUAL_PREVIEW_TYPES.includes(fileType);
    const isNativeMediaPreview =
      !!fileType && NATIVE_MEDIA_PREVIEW_TYPES.includes(fileType);
    if (!isTextPreview && !isNativeMediaPreview) return;
    let active = true;
    const url = getSandboxFileStaticUrl(selectedId, previewEntry.path);
    const auth = getBusinessFileRequestAuth(url);
    setPreviewLoading(true);
    setPreviewText('');
    setPreviewError(false);
    replacePreviewObjectUrl(null);
    fetch(url, {
      credentials: auth.credentials,
      headers: auth.headers,
    })
      .then(async (res): Promise<{ text: string } | { objectUrl: string }> => {
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok) {
          throw new Error(`preview failed: ${res.status}`);
        }
        if (isTextPreview) {
          const text = await res.text();
          // .json 本身就是 application/json，只有未登录信封才算失败
          if (
            contentType.includes('application/json') &&
            isPreviewAuthErrorText(text)
          ) {
            throw new Error(`preview failed: ${res.status}`);
          }
          return { text } as const;
        }
        // 音视频 / 图片若拿到 JSON，说明静态地址没有返回文件内容
        if (contentType.includes('application/json')) {
          throw new Error(`preview failed: ${res.status}`);
        }
        const blob = await res.blob();
        return { objectUrl: URL.createObjectURL(blob) } as const;
      })
      .then((result) => {
        if (!active) {
          if ('objectUrl' in result) URL.revokeObjectURL(result.objectUrl);
          return;
        }
        if ('text' in result) setPreviewText(result.text);
        if ('objectUrl' in result) replacePreviewObjectUrl(result.objectUrl);
      })
      .catch((error) => {
        if (active) {
          console.error('[cloudComputer] preview failed', error);
          setPreviewError(true);
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [previewEntry, selectedId]);

  const handleDownload = (entry: SandboxFileEntryRes) => {
    if (selectedId === null || entry.isProtected) return;
    const url = getSandboxFileDownloadUrl(selectedId, entry.path);
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleDelete = (entry: SandboxFileEntryRes) => {
    if (selectedId === null || entry.isProtected) return;
    const sandboxId = selectedId;
    confirm({
      title: dict('PC.Pages.CloudComputerManage.deleteTitle'),
      icon: <ExclamationCircleOutlined />,
      content: dict('PC.Pages.CloudComputerManage.deleteContent', entry.name),
      okText: dict('PC.Common.Global.confirm'),
      okType: 'danger',
      cancelText: dict('PC.Common.Global.cancel'),
      onOk: async () => {
        try {
          const res = await deleteSandboxFiles({
            sandboxId,
            paths: [entry.path],
          });
          const result =
            res.data?.results?.find((item) => item.path === entry.path) ||
            res.data?.results?.[0];
          if (
            res.code === SUCCESS_CODE &&
            res.data &&
            res.data.failed === 0 &&
            result?.success !== false
          ) {
            message.success(dict('PC.Pages.CloudComputerManage.deleteSuccess'));
            // 行内/右键删除成功后，把已删路径从多选里拿掉，底部数量才会跟着变
            setSelectedPaths((prev) => {
              if (!prev.has(entry.path)) return prev;
              const next = new Set(prev);
              next.delete(entry.path);
              return next;
            });
            setRefreshTick((tick) => tick + 1);
          } else {
            message.error(
              result?.error ||
                result?.code ||
                res.message ||
                dict('PC.Pages.CloudComputerManage.deleteFailed'),
            );
          }
        } catch (error) {
          console.error('[cloudComputer] delete failed', error);
          message.error(dict('PC.Pages.CloudComputerManage.deleteFailed'));
        }
      },
    });
  };

  const handleBatchDelete = (paths: string[]) => {
    if (selectedId === null || paths.length === 0) return;
    const sandboxId = selectedId;
    confirm({
      title: dict('PC.Pages.CloudComputerManage.deleteTitle'),
      icon: <ExclamationCircleOutlined />,
      content: dict(
        'PC.Pages.CloudComputerManage.deleteSelectedContent',
        paths.length,
      ),
      okText: dict('PC.Common.Global.confirm'),
      okType: 'danger',
      cancelText: dict('PC.Common.Global.cancel'),
      onOk: async () => {
        try {
          const res = await deleteSandboxFiles({ sandboxId, paths });
          const results = res.data?.results || [];
          if (
            res.code === SUCCESS_CODE &&
            res.data &&
            res.data.failed === 0 &&
            results.every((item) => item.success !== false)
          ) {
            message.success(dict('PC.Pages.CloudComputerManage.deleteSuccess'));
            setSelectedPaths(new Set());
            setRefreshTick((tick) => tick + 1);
          } else {
            const failed = results.find(
              (item) => item.success === false || item.error || item.code,
            );
            message.error(
              failed?.error ||
                failed?.code ||
                res.message ||
                dict('PC.Pages.CloudComputerManage.deleteFailed'),
            );
          }
        } catch (error) {
          console.error('[cloudComputer] batch delete failed', error);
          message.error(dict('PC.Pages.CloudComputerManage.deleteFailed'));
        }
      },
    });
  };

  // 右键菜单：点击外部 / 滚动 / Esc 关闭
  useEffect(() => {
    if (!contextMenu) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (
        contextMenuRef.current &&
        contextMenuRef.current.contains(event.target as Node)
      ) {
        return;
      }
      setContextMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    const handleClose = () => setContextMenu(null);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleClose);
    window.addEventListener('scroll', handleClose, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('scroll', handleClose, true);
    };
  }, [contextMenu]);

  const positionContextMenu = (
    event: React.MouseEvent,
    entry: SandboxFileEntryRes | null,
    itemCount: number,
    multi = false,
  ) => {
    const menuWidth = 156;
    const menuHeight = itemCount * 38 + 12;
    const x = Math.min(
      event.clientX,
      Math.max(0, window.innerWidth - menuWidth - 8),
    );
    const y = Math.min(
      event.clientY,
      Math.max(0, window.innerHeight - menuHeight - 8),
    );
    setContextMenu({ x, y, entry, multi });
  };

  const handleOpenContextMenu = (
    event: React.MouseEvent,
    entry: SandboxFileEntryRes,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (entry.isProtected) {
      setContextMenu(null);
      return;
    }
    const multi = selectedPaths.size > 1 && selectedPaths.has(entry.path);
    if (multi) {
      positionContextMenu(event, entry, 2, true);
      return;
    }
    const canPaste =
      entry.isDir && !!clipboard && clipboard.sandboxId === selectedId;
    const itemCount = (entry.isDir ? 5 : 4) + (canPaste ? 1 : 0);
    positionContextMenu(event, entry, itemCount, false);
  };

  const handleOpenBlankContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const canPaste = !!clipboard && clipboard.sandboxId === selectedId;
    const itemCount = 2 + (canPaste ? 1 : 0);
    positionContextMenu(event, null, itemCount, false);
  };

  const handleBlankMouseDown = (event: React.MouseEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    // 表头、行、勾选框都不是框选起点；点这些地方应保留当前勾选
    if (
      target.closest(
        '[data-entry-path], [data-table-header], [data-selection-footer], button, input, a, textarea, .ant-checkbox-wrapper',
      )
    ) {
      return;
    }
    const scrollEl = tableScrollRef.current;
    if (scrollEl) {
      const rect = scrollEl.getBoundingClientRect();
      // 点滚动条只滚动列表，不启动框选，也不改勾选
      const onVerticalScrollbar =
        scrollEl.offsetWidth > scrollEl.clientWidth &&
        event.clientX >= rect.left + scrollEl.clientWidth;
      const onHorizontalScrollbar =
        scrollEl.offsetHeight > scrollEl.clientHeight &&
        event.clientY >= rect.top + scrollEl.clientHeight;
      if (onVerticalScrollbar || onHorizontalScrollbar) return;
    }
    event.preventDefault();
    // 勾选后点击空白处保留已选项；拖拽框选在现有勾选上追加
    marqueeStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      base: new Set(selectedPaths),
    };
    setMarquee({
      left: event.clientX,
      top: event.clientY,
      width: 0,
      height: 0,
    });
  };

  const startRename = (entry: SandboxFileEntryRes) => {
    setRenameValue(entry.name);
    setEditingPath(entry.path);
  };

  const cancelRename = () => {
    setEditingPath(null);
    setRenameValue('');
  };

  const handleRenameConfirm = async (entry: SandboxFileEntryRes) => {
    if (selectedId === null || renameSubmittingRef.current) return;
    const value = renameValue.trim();
    if (!value) {
      message.warning(dict('PC.Pages.CloudComputerManage.nameRequired'));
      cancelRename();
      return;
    }
    if (/[\\/]/.test(value)) {
      message.warning(dict('PC.Pages.CloudComputerManage.invalidName'));
      cancelRename();
      return;
    }
    if (value === entry.name) {
      cancelRename();
      return;
    }
    renameSubmittingRef.current = true;
    try {
      const res = await renameSandboxFile({
        sandboxId: selectedId,
        path: entry.path,
        newName: value,
      });
      if (res.code === SUCCESS_CODE) {
        message.success(dict('PC.Pages.CloudComputerManage.renameSuccess'));
        cancelRename();
        setRefreshTick((tick) => tick + 1);
      } else {
        // 修改失败关闭输入框，行内仍展示原文件名
        message.error(
          res.message || dict('PC.Pages.CloudComputerManage.renameFailed'),
        );
        cancelRename();
      }
    } catch (error) {
      console.error('[cloudComputer] rename failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.renameFailed'));
      cancelRename();
    } finally {
      renameSubmittingRef.current = false;
    }
  };

  const openMkdirDialog = (parentPath: string) => {
    setMkdirValue('');
    setMkdirDialog({ parentPath });
  };

  const closeMkdirDialog = () => {
    if (mkdirSubmitting) return;
    setMkdirDialog(null);
    setMkdirValue('');
  };

  const handleMkdirSubmit = async () => {
    if (!mkdirDialog || selectedId === null || mkdirSubmitting) return;
    const value = mkdirValue.trim();
    if (!value) {
      message.warning(dict('PC.Pages.CloudComputerManage.nameRequired'));
      return;
    }
    if (/[\\/]/.test(value)) {
      message.warning(dict('PC.Pages.CloudComputerManage.invalidName'));
      return;
    }
    setMkdirSubmitting(true);
    try {
      const res = await createSandboxDirectory({
        sandboxId: selectedId,
        parentPath: mkdirDialog.parentPath,
        name: value,
      });
      if (res.code === SUCCESS_CODE) {
        message.success(dict('PC.Pages.CloudComputerManage.newFolderSuccess'));
        setMkdirDialog(null);
        setMkdirValue('');
        setRefreshTick((tick) => tick + 1);
      } else {
        message.error(
          res.message || dict('PC.Pages.CloudComputerManage.newFolderFailed'),
        );
      }
    } catch (error) {
      console.error('[cloudComputer] create folder failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.newFolderFailed'));
    } finally {
      setMkdirSubmitting(false);
    }
  };

  const handleCopy = (entry: SandboxFileEntryRes) => {
    if (selectedId === null || entry.isProtected) return;
    const targets =
      selectedPaths.size > 1 && selectedPaths.has(entry.path)
        ? entries.filter(
            (item) => selectedPaths.has(item.path) && !item.isProtected,
          )
        : [entry];
    const items = (targets.length > 0 ? targets : [entry]).map((item) => ({
      path: item.path,
      name: item.name,
    }));
    setClipboard({ sandboxId: selectedId, items });
  };

  const handlePaste = async (destDir: string) => {
    if (
      selectedId === null ||
      !clipboard ||
      clipboard.sandboxId !== selectedId ||
      pastingPath !== null
    ) {
      return;
    }
    const sandboxId = selectedId;
    setPastingPath(destDir);
    const sourcePaths = clipboard.items.map((item) => item.path);
    const firstPath = sourcePaths[0] || '';
    const sourceParent = firstPath.includes('/')
      ? firstPath.slice(0, firstPath.lastIndexOf('/'))
      : '';
    const reportFailed = (errorText?: string) => {
      message.error(
        errorText || dict('PC.Pages.CloudComputerManage.copyFailed'),
      );
    };
    const isBatchOk = (res: RequestResponse<SandboxFileBatchRes>) =>
      res.code === SUCCESS_CODE &&
      !!res.data &&
      res.data.failed === 0 &&
      (res.data.results || []).every((item) => item.success !== false);
    const firstBatchError = (res: RequestResponse<SandboxFileBatchRes>) => {
      const failed = (res.data?.results || []).find(
        (item) => item.success === false || item.error || item.code,
      );
      return failed?.error || failed?.code || res.message;
    };
    const finishPaste = () => {
      // 粘贴成功后清空剪贴板；目标为当前目录时刷新列表，否则进入目标文件夹
      setClipboard(null);
      setEditingPath(null);
      setRenameValue('');
      if (destDir === currentPath) {
        setRefreshTick((tick) => tick + 1);
      } else {
        setCurrentPath(destDir);
      }
    };

    // 粘贴到源所在目录时，复制接口会判定源与目标相同：先复制到临时目录再移回目标目录
    if (sourceParent === destDir) {
      const tempName = `.copy-tmp-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      const tempPath = destDir ? `${destDir}/${tempName}` : tempName;
      let tempCreated = false;
      try {
        const mkdirRes = await createSandboxDirectory({
          sandboxId,
          parentPath: destDir,
          name: tempName,
        });
        if (mkdirRes.code !== SUCCESS_CODE) {
          reportFailed(mkdirRes.message);
          return;
        }
        tempCreated = true;

        const copyRes = await copySandboxFiles({
          sandboxId,
          paths: sourcePaths,
          destDir: tempPath,
          conflictPolicy: 'rename',
        });
        if (!isBatchOk(copyRes)) {
          reportFailed(firstBatchError(copyRes));
          return;
        }
        const copyResults = copyRes.data?.results || [];
        const copiedPaths = copyResults.map((item, index) => {
          const fallbackName =
            clipboard.items[index]?.name ||
            clipboard.items[index]?.path.split('/').pop() ||
            '';
          return item.targetPath || `${tempPath}/${fallbackName}`;
        });
        const moveRes = await moveSandboxFiles({
          sandboxId,
          paths: copiedPaths,
          destDir,
          conflictPolicy: 'rename',
        });
        if (!isBatchOk(moveRes)) {
          reportFailed(firstBatchError(moveRes));
          return;
        }
        finishPaste();
      } catch (error) {
        console.error('[cloudComputer] paste failed', error);
        reportFailed();
      } finally {
        if (tempCreated) {
          try {
            await deleteSandboxFiles({
              sandboxId,
              paths: [tempPath],
            });
          } catch (error) {
            console.error('[cloudComputer] cleanup paste temp failed', error);
          }
        }
        setPastingPath(null);
      }
      return;
    }

    try {
      const res = await copySandboxFiles({
        sandboxId,
        paths: sourcePaths,
        destDir,
        conflictPolicy: 'rename',
      });
      if (isBatchOk(res)) {
        finishPaste();
      } else {
        reportFailed(firstBatchError(res));
      }
    } catch (error) {
      console.error('[cloudComputer] paste failed', error);
      reportFailed();
    } finally {
      setPastingPath(null);
    }
  };

  const canDropInto = (draggedPaths: string[], target: SandboxFileEntryRes) => {
    if (!draggedPaths.length || !target.isDir || target.isProtected) {
      return false;
    }
    return draggedPaths.every((draggedPath) => {
      if (draggedPath === target.path) return false;
      // 不能把文件夹拖入其自身子目录
      if (target.path.startsWith(`${draggedPath}/`)) return false;
      return true;
    });
  };

  const handleMoveToFolder = async (
    sourcePaths: string[],
    targetFolder: SandboxFileEntryRes,
  ) => {
    if (
      selectedId === null ||
      !sourcePaths.length ||
      !canDropInto(sourcePaths, targetFolder)
    ) {
      return;
    }
    try {
      const res = await moveSandboxFiles({
        sandboxId: selectedId,
        paths: sourcePaths,
        destDir: targetFolder.path,
        conflictPolicy: 'rename',
      });
      const results = res.data?.results || [];
      if (
        res.code === SUCCESS_CODE &&
        res.data &&
        res.data.failed === 0 &&
        results.every((item) => item.success !== false)
      ) {
        // 移动成功后进入目标文件夹
        setSelectedPaths(new Set());
        setEditingPath(null);
        setRenameValue('');
        if (targetFolder.path === currentPath) {
          setRefreshTick((tick) => tick + 1);
        } else {
          setCurrentPath(targetFolder.path);
        }
      } else {
        const failed = results.find(
          (item) => item.success === false || item.error || item.code,
        );
        message.error(
          failed?.error ||
            failed?.code ||
            res.message ||
            dict('PC.Pages.CloudComputerManage.moveFailed'),
        );
      }
    } catch (error) {
      console.error('[cloudComputer] move failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.moveFailed'));
    }
  };

  const openUploadDialog = (targetPath: string) => {
    if (selectedId === null) return;
    uploadTargetPathRef.current = targetPath;
    uploadInputRef.current?.click();
  };

  const handleUploadClick = () => {
    openUploadDialog(currentPath);
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const fileList = event.target.files ? Array.from(event.target.files) : [];
    // 清空后允许重复选择同名文件
    event.target.value = '';
    if (!fileList.length || selectedId === null) return;

    if (fileConfig) {
      if (
        fileConfig.maxUploadCount > 0 &&
        fileList.length > fileConfig.maxUploadCount
      ) {
        message.error(
          dict(
            'PC.Pages.CloudComputerManage.uploadTooMany',
            fileConfig.maxUploadCount,
          ),
        );
        return;
      }
      if (fileConfig.maxUploadBytes > 0) {
        const tooLarge = fileList.find(
          (file) => file.size > fileConfig.maxUploadBytes,
        );
        if (tooLarge) {
          message.error(
            dict(
              'PC.Pages.CloudComputerManage.uploadTooLarge',
              tooLarge.name,
              formatBytes(fileConfig.maxUploadBytes),
            ),
          );
          return;
        }
      }
    }

    const targetPath = uploadTargetPathRef.current;
    setUploading(true);
    try {
      const res = await uploadSandboxFiles({
        sandboxId: selectedId,
        path: targetPath,
        relativePaths: fileList.map((file) => file.name),
        files: fileList,
      });
      if (res.code !== SUCCESS_CODE || !res.data) {
        message.error(
          res.message || dict('PC.Pages.CloudComputerManage.uploadFailed'),
        );
        return;
      }
      const succeeded = res.data.succeeded ?? 0;
      const failed = res.data.failed ?? 0;
      if (failed > 0) {
        message.warning(
          dict('PC.Pages.CloudComputerManage.uploadPartial', succeeded, failed),
        );
      } else {
        message.success(dict('PC.Pages.CloudComputerManage.uploadSuccess'));
      }
      if (succeeded > 0 && targetPath !== currentPath) {
        // 文件夹右键菜单上传成功后进入目标文件夹
        setSelectedPaths(new Set());
        setEditingPath(null);
        setRenameValue('');
        setCurrentPath(targetPath);
      } else {
        setRefreshTick((tick) => tick + 1);
      }
    } catch (error) {
      console.error('[cloudComputer] upload failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.uploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const disk = resources?.disk;
  const storageText = disk
    ? `${formatUsedStorage(disk.usedBytes)} / ${formatGb(disk.totalBytes)} GB`
    : '--';
  const storagePercent = disk
    ? Math.min(100, Math.max(0, disk.usedPercent))
    : 0;

  const filterOptions = useMemo(
    () => [
      {
        value: 'all' as const,
        label: (
          <>
            {dict('PC.Pages.CloudComputerManage.filterAll')}
            <span className={styles['tab-count']}>{counts.total}</span>
          </>
        ),
      },
      {
        value: 'dir' as const,
        label: (
          <>
            {dict('PC.Pages.CloudComputerManage.filterDirs')}
            <span className={styles['tab-count']}>{counts.dirs}</span>
          </>
        ),
      },
      {
        value: 'file' as const,
        label: (
          <>
            {dict('PC.Pages.CloudComputerManage.filterFiles')}
            <span className={styles['tab-count']}>{counts.files}</span>
          </>
        ),
      },
    ],
    [counts.dirs, counts.files, counts.total],
  );

  // 会话目录在根目录下；进入子目录后不保留整列空白
  const showConversationColumn =
    (currentPath === '' && filter !== 'file') ||
    entries.some((entry) => entry.conversation);

  const renderEntry = (entry: SandboxFileEntryRes) => {
    const ext = getExtension(entry);
    const kind = getFileKind(entry, ext);
    const canEnter = entry.isDir && !entry.isProtected;
    const canPreview = !entry.isDir && !entry.isProtected;
    const interactive = canEnter || canPreview;
    const isDropTarget =
      dropTargetPath === entry.path && canDropInto(draggingPaths, entry);
    const isDragging = draggingPaths.includes(entry.path);
    const isSelected = selectedPaths.has(entry.path);
    const fileKindLabel = ext
      ? `${dict(KIND_LABEL_KEYS[kind])} · ${ext.toUpperCase()}`
      : dict(KIND_LABEL_KEYS[kind]);
    const { conversation } = entry;
    const conversationTopic =
      conversation?.topic || dict('PC.Utils.ChatUtils.newConversation');

    return (
      <div
        key={entry.path}
        className={cx(styles['file-row'], {
          [styles['file-row-enterable']]: interactive,
          [styles['row-dragging']]: isDragging,
          [styles['row-selected']]: isSelected,
          [styles['drop-target']]: isDropTarget,
        })}
        data-entry-path={entry.path}
        data-entry-protected={entry.isProtected ? 'true' : undefined}
        draggable={!entry.isProtected && editingPath !== entry.path}
        onClick={(event) => handleRowClick(event, entry)}
        onContextMenu={(event) => handleOpenContextMenu(event, entry)}
        onDragStart={(event) => {
          if (entry.isProtected || editingPath === entry.path) {
            event.preventDefault();
            return;
          }
          const dragPaths =
            selectedPaths.size > 1 && selectedPaths.has(entry.path)
              ? entries
                  .filter(
                    (item) => selectedPaths.has(item.path) && !item.isProtected,
                  )
                  .map((item) => item.path)
              : [entry.path];
          event.dataTransfer?.setData('text/plain', entry.path);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          const effectivePaths =
            dragPaths.length > 0 ? dragPaths : [entry.path];
          if (effectivePaths.length > 1 && event.dataTransfer?.setDragImage) {
            const names = effectivePaths.map(
              (path) =>
                entries.find((item) => item.path === path)?.name ||
                path.split('/').pop() ||
                path,
            );
            const ghost = createMultiDragGhost(names);
            document.body.appendChild(ghost);
            event.dataTransfer.setDragImage(ghost, 16, 16);
            window.setTimeout(() => ghost.remove(), 0);
          }
          setContextMenu(null);
          setDraggingPaths(effectivePaths);
        }}
        onDragEnd={() => {
          setDraggingPaths([]);
          setDropTargetPath(null);
        }}
        onDragOver={(event) => {
          if (!canDropInto(draggingPaths, entry)) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          if (dropTargetPath !== entry.path) setDropTargetPath(entry.path);
        }}
        onDragLeave={(event) => {
          if (
            dropTargetPath === entry.path &&
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          ) {
            setDropTargetPath(null);
          }
        }}
        onDrop={(event) => {
          if (!canDropInto(draggingPaths, entry)) return;
          event.preventDefault();
          const sourcePaths = draggingPaths;
          setDraggingPaths([]);
          setDropTargetPath(null);
          if (sourcePaths.length) void handleMoveToFolder(sourcePaths, entry);
        }}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        onKeyDown={(event) => {
          if (!interactive) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleEntryOpen(entry);
          }
        }}
      >
        <span
          className={styles['check-cell']}
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Checkbox
            checked={isSelected}
            disabled={entry.isProtected}
            aria-label={dict(
              'PC.Pages.CloudComputerManage.selectItem',
              entry.name,
            )}
            onChange={(event) =>
              handleToggleEntrySelect(entry, event.target.checked)
            }
          />
        </span>
        <div className={styles['name-cell']}>
          <span
            className={cx(
              styles['entry-icon'],
              entry.isDir ? styles['folder-icon'] : styles[`file-icon-${kind}`],
            )}
          >
            {entry.isDir ? <FolderOutlined /> : getKindIcon(kind)}
          </span>
          <span className={styles['name-block']}>
            {editingPath === entry.path ? (
              <span
                className={styles['rename-input-wrap']}
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Input
                  autoFocus
                  size="small"
                  value={renameValue}
                  maxLength={255}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onFocus={(event) =>
                    selectRenameContent(event.target, entry.isDir)
                  }
                  onBlur={() => {
                    void handleRenameConfirm(entry);
                  }}
                  onPressEnter={(event) => {
                    event.preventDefault();
                    void handleRenameConfirm(entry);
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelRename();
                    }
                  }}
                />
              </span>
            ) : (
              <EntryName
                name={entry.name}
                isProtected={entry.isProtected}
                suffix={
                  pastingPath === entry.path ? (
                    <span className={styles['pasting-tip']}>
                      <LoadingOutlined spin />
                      {dict('PC.Pages.CloudComputerManage.pasting')}
                    </span>
                  ) : undefined
                }
              />
            )}
            {!entry.isDir && editingPath !== entry.path && (
              <span className={styles['entry-subtitle']}>{fileKindLabel}</span>
            )}
          </span>
        </div>
        <div className={styles['count-cell']}>
          {entry.isDir
            ? dict(
                'PC.Pages.CloudComputerManage.itemCount',
                entry.childCount ?? 0,
              )
            : '-'}
        </div>
        {showConversationColumn && (
          <div className={styles['conversation-cell']}>
            {conversation ? (
              <button
                type="button"
                className={styles['conversation-link']}
                disabled={!conversation.id || !conversation.agentId}
                // 阻止冒泡，避免跳转会话时同时进入文件夹
                onClick={(event) => {
                  event.stopPropagation();
                  void openBusinessRouteWindow(
                    `/home/chat/${conversation.id}/${conversation.agentId}`,
                  );
                }}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <EllipsisTooltip
                  className={styles['conversation-text']}
                  text={conversationTopic}
                  placement="top"
                />
              </button>
            ) : (
              '-'
            )}
          </div>
        )}
        <div className={styles['size-cell']}>
          {entry.isDir ? '-' : formatBytes(entry.size)}
        </div>
        <div className={styles['modified-cell']}>
          {formatModified(entry.mtimeMs)}
        </div>
        <div className={styles['actions-cell']}>
          {!entry.isProtected && (
            <div className={styles['row-actions']}>
              {!entry.isDir && (
                <Tooltip
                  title={dict('PC.Pages.CloudComputerManage.downloadTooltip')}
                >
                  <Button
                    type="text"
                    size="small"
                    icon={<DownloadOutlined />}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDownload(entry);
                    }}
                  />
                </Tooltip>
              )}
              <Tooltip title={dict('PC.Common.Global.delete')}>
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDelete(entry);
                  }}
                />
              </Tooltip>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderPreviewBody = () => {
    if (!previewEntry || selectedId === null) return null;
    const fileType = getPreviewFileType(previewEntry);
    if (!fileType) {
      return (
        <div className={styles['preview-loading']}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={dict(
              'PC.Pages.CloudComputerManage.previewUnsupported',
            )}
          />
        </div>
      );
    }
    const url = getSandboxFileStaticUrl(selectedId, previewEntry.path);
    if (
      TEXTUAL_PREVIEW_TYPES.includes(fileType) ||
      NATIVE_MEDIA_PREVIEW_TYPES.includes(fileType)
    ) {
      if (previewLoading) {
        return (
          <div className={styles['preview-loading']}>
            <Spin />
          </div>
        );
      }
      if (previewError) {
        return (
          <div className={styles['preview-loading']}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={dict(
                'PC.Pages.CloudComputerManage.previewLoadFailed',
              )}
            />
          </div>
        );
      }
      if (TEXTUAL_PREVIEW_TYPES.includes(fileType)) {
        return (
          <FilePreview
            content={previewText}
            fileType={fileType}
            height="60vh"
            width="100%"
          />
        );
      }
      if (!previewObjectUrl) {
        return (
          <div className={styles['preview-loading']}>
            <Spin />
          </div>
        );
      }
      return (
        <FilePreview
          src={previewObjectUrl}
          fileType={fileType}
          height="60vh"
          width="100%"
        />
      );
    }
    return (
      <FilePreview src={url} fileType={fileType} height="60vh" width="100%" />
    );
  };

  return (
    <WorkspaceLayout
      title={dict('PC.Pages.CloudComputerManage.pageTitle')}
      hideScroll
      leftSlot={
        <Segmented
          value={filter}
          options={filterOptions}
          onChange={(value) => setFilter(value as SandboxFileSearchType)}
        />
      }
      rightSlot={
        <Space size={8}>
          <Button
            icon={
              <SvgIcon name="icons-nav-computer" style={{ fontSize: 16 }} />
            }
            onClick={onBack}
          >
            {dict('PC.Pages.CloudComputerManage.backToMyComputers')}
          </Button>
          <Button
            type="primary"
            icon={<UploadOutlined />}
            loading={uploading}
            disabled={selectedId === null}
            onClick={handleUploadClick}
          >
            {dict('PC.Pages.CloudComputerManage.uploadFiles')}
          </Button>
        </Space>
      }
    >
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        className={styles['upload-input']}
        onChange={handleFileChange}
      />
      <div className={styles.page}>
        <aside className={styles.sidebar}>
          <div className={styles['sidebar-title']}>
            {dict('PC.Pages.CloudComputerManage.sidebarTitle')}
          </div>
          {computersLoading ? (
            <div className={styles['sidebar-loading']}>
              <Loading />
            </div>
          ) : computers.length > 0 ? (
            <div className={styles['computer-list']}>
              {computers.map((item) => (
                <button
                  key={item.sandboxId}
                  type="button"
                  className={cx(styles['computer-item'], {
                    [styles.active]: item.sandboxId === selectedId,
                  })}
                  onClick={() => handleSelectComputer(item.sandboxId)}
                >
                  <SvgIcon
                    name="icons-nav-computer"
                    className={styles['computer-icon']}
                    style={{ fontSize: 16 }}
                  />
                  <EllipsisTooltip
                    className={styles['computer-name']}
                    text={item.name}
                    placement="right"
                  />
                  <span
                    className={cx(styles['status-dot'], {
                      [styles.online]: item.online,
                      [styles.offline]: !item.online,
                    })}
                  />
                </button>
              ))}
            </div>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={dict('PC.Pages.CloudComputerManage.emptyComputers')}
            />
          )}
          {selectedComputer && (
            <div className={styles.storage}>
              <div className={styles['storage-head']}>
                <span>{dict('PC.Pages.CloudComputerManage.storageUsage')}</span>
                <span>{storageText}</span>
              </div>
              <Progress
                className={styles['storage-progress']}
                percent={storagePercent}
                showInfo={false}
                strokeColor="#b9bac6"
                trailColor="#eeeef3"
                size="small"
              />
            </div>
          )}
        </aside>

        <section className={styles.main}>
          {selectedComputer ? (
            <>
              <div className={styles['main-head']}>
                <div className={styles.breadcrumb}>
                  <button
                    type="button"
                    className={styles['crumb-link']}
                    onClick={() => {
                      setEditingPath(null);
                      setRenameValue('');
                      setCurrentPath('');
                    }}
                  >
                    {selectedComputer.name}
                  </button>
                  {pathSegments.map((segment) => (
                    <React.Fragment key={segment.path}>
                      <span className={styles['crumb-sep']}>/</span>
                      <button
                        type="button"
                        className={styles['crumb-link']}
                        onClick={() => {
                          setEditingPath(null);
                          setRenameValue('');
                          setCurrentPath(segment.path);
                        }}
                      >
                        {segment.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
                <div className={styles.summary}>
                  {dict(
                    'PC.Pages.CloudComputerManage.summary',
                    counts.total,
                    counts.dirs,
                  )}
                </div>
              </div>

              <div
                ref={tableCardRef}
                className={cx(styles['table-card'], {
                  [styles['with-conversation']]: showConversationColumn,
                })}
                onContextMenu={handleOpenBlankContextMenu}
                onMouseDown={handleBlankMouseDown}
              >
                {/* 表头固定在滚动容器外，滚动条只出现在文件列表区域 */}
                <div className={styles['table-header']} data-table-header>
                  <span
                    className={styles['check-cell']}
                    onClick={(event) => event.stopPropagation()}
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      checked={allSelectableSelected}
                      indeterminate={someSelectableSelected}
                      disabled={selectablePaths.length === 0}
                      aria-label={dict(
                        'PC.Pages.CloudComputerManage.selectAll',
                      )}
                      onChange={handleToggleSelectAll}
                    />
                  </span>
                  <span>{dict('PC.Pages.CloudComputerManage.columnName')}</span>
                  <span className={styles['count-cell']}>
                    {dict('PC.Pages.CloudComputerManage.columnItemCount')}
                  </span>
                  {showConversationColumn && (
                    <span className={styles['conversation-cell']}>
                      {dict('PC.Pages.CloudComputerManage.columnConversation')}
                    </span>
                  )}
                  <span className={styles['size-cell']}>
                    {dict('PC.Pages.CloudComputerManage.columnSize')}
                  </span>
                  <span className={styles['modified-cell']}>
                    {dict('PC.Pages.CloudComputerManage.columnModified')}
                  </span>
                  <span />
                </div>
                <div
                  ref={tableScrollRef}
                  className={styles['table-scroll']}
                  data-file-list
                >
                  <div className={styles['table-body']}>
                    {listLoading ? (
                      <div className={styles['loading-wrap']}>
                        <Loading />
                      </div>
                    ) : entries.length > 0 ? (
                      virtualRows.enabled ? (
                        <>
                          <div
                            ref={virtualListRef}
                            className={styles['virtual-list']}
                            style={{
                              height: entries.length * FILE_ROW_HEIGHT,
                            }}
                          >
                            {entries
                              .slice(virtualRows.start, virtualRows.end)
                              .map((entry, offset) => {
                                const index = virtualRows.start + offset;
                                return (
                                  <div
                                    key={entry.path}
                                    className={styles['virtual-row']}
                                    style={{
                                      top: index * FILE_ROW_HEIGHT,
                                      height: FILE_ROW_HEIGHT,
                                    }}
                                  >
                                    {renderEntry(entry)}
                                  </div>
                                );
                              })}
                          </div>
                          <div className={styles['table-blank']} />
                        </>
                      ) : (
                        <>
                          {entries.map(renderEntry)}
                          <div className={styles['table-blank']} />
                        </>
                      )
                    ) : (
                      <div className={styles['empty-wrap']}>
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description={
                            <span className={styles['empty-desc']}>
                              <span>
                                {dict(
                                  'PC.Pages.CloudComputerManage.emptyFiles',
                                )}
                              </span>
                              <span className={styles['empty-desc-hint']}>
                                {dict(
                                  'PC.Pages.CloudComputerManage.emptyFilesHint',
                                )}
                              </span>
                            </span>
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
                {selectedPaths.size > 0 && (
                  <div
                    className={styles['selection-footer']}
                    data-selection-footer
                    onMouseDown={(event) => event.stopPropagation()}
                    onContextMenu={(event) => event.stopPropagation()}
                  >
                    <span className={styles['selection-footer-count']}>
                      {dict(
                        'PC.Pages.CloudComputerManage.selectedCount',
                        selectedPaths.size,
                      )}
                    </span>
                    <Button
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        handleBatchDelete(Array.from(selectedPaths))
                      }
                    >
                      {dict('PC.Pages.CloudComputerManage.contextDelete')}
                    </Button>
                  </div>
                )}
              </div>
            </>
          ) : computersLoading ? (
            <div className={styles['loading-wrap']}>
              <Loading />
            </div>
          ) : (
            <div className={styles['empty-wrap']}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={dict(
                  'PC.Pages.CloudComputerManage.emptyComputers',
                )}
              />
            </div>
          )}
        </section>
      </div>
      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            className={styles['context-menu']}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onContextMenu={(event) => event.preventDefault()}
          >
            {contextMenu.multi && contextMenu.entry ? (
              <>
                <button
                  type="button"
                  className={styles['context-menu-item']}
                  onClick={() => {
                    const entry = contextMenu.entry!;
                    setContextMenu(null);
                    handleCopy(entry);
                  }}
                >
                  <CopyOutlined />
                  <span>
                    {dict('PC.Pages.CloudComputerManage.contextCopy')}
                  </span>
                </button>
                <button
                  type="button"
                  className={styles['context-menu-item']}
                  onClick={() => {
                    setContextMenu(null);
                    handleBatchDelete(Array.from(selectedPaths));
                  }}
                >
                  <DeleteOutlined />
                  <span>
                    {dict('PC.Pages.CloudComputerManage.contextDelete')}
                  </span>
                </button>
              </>
            ) : (
              <>
                {contextMenu.entry && (
                  <button
                    type="button"
                    className={styles['context-menu-item']}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      startRename(entry);
                    }}
                  >
                    <EditOutlined />
                    <span>
                      {dict('PC.Pages.CloudComputerManage.contextRename')}
                    </span>
                  </button>
                )}
                {(!contextMenu.entry || contextMenu.entry.isDir) && (
                  <button
                    type="button"
                    className={styles['context-menu-item']}
                    onClick={() => {
                      const targetPath = contextMenu.entry
                        ? contextMenu.entry.path
                        : currentPath;
                      setContextMenu(null);
                      openMkdirDialog(targetPath);
                    }}
                  >
                    <FolderAddOutlined />
                    <span>
                      {dict('PC.Pages.CloudComputerManage.contextNewFolder')}
                    </span>
                  </button>
                )}
                {(!contextMenu.entry || contextMenu.entry.isDir) && (
                  <button
                    type="button"
                    className={styles['context-menu-item']}
                    onClick={() => {
                      const targetPath = contextMenu.entry
                        ? contextMenu.entry.path
                        : currentPath;
                      setContextMenu(null);
                      openUploadDialog(targetPath);
                    }}
                  >
                    <UploadOutlined />
                    <span>
                      {dict('PC.Pages.CloudComputerManage.contextUpload')}
                    </span>
                  </button>
                )}
                {contextMenu.entry && (
                  <button
                    type="button"
                    className={styles['context-menu-item']}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      handleCopy(entry);
                    }}
                  >
                    <CopyOutlined />
                    <span>
                      {dict('PC.Pages.CloudComputerManage.contextCopy')}
                    </span>
                  </button>
                )}
                {(!contextMenu.entry || contextMenu.entry.isDir) &&
                  clipboard &&
                  clipboard.sandboxId === selectedId && (
                    <button
                      type="button"
                      className={styles['context-menu-item']}
                      onClick={() => {
                        const destDir = contextMenu.entry
                          ? contextMenu.entry.path
                          : currentPath;
                        setContextMenu(null);
                        void handlePaste(destDir);
                      }}
                    >
                      <SnippetsOutlined />
                      <span>
                        {dict('PC.Pages.CloudComputerManage.contextPaste')}
                      </span>
                    </button>
                  )}
                {contextMenu.entry && !contextMenu.entry.isDir && (
                  <button
                    type="button"
                    className={styles['context-menu-item']}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      handleDownload(entry);
                    }}
                  >
                    <DownloadOutlined />
                    <span>下载</span>
                  </button>
                )}
                {contextMenu.entry && (
                  <button
                    type="button"
                    className={cx(
                      styles['context-menu-item'],
                      styles['context-menu-item-danger'],
                    )}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      handleDelete(entry);
                    }}
                  >
                    <DeleteOutlined />
                    <span>
                      {dict('PC.Pages.CloudComputerManage.contextDelete')}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>,
          document.body,
        )}
      {marquee &&
        createPortal(
          <div
            className={styles['marquee-box']}
            style={{
              left: marquee.left,
              top: marquee.top,
              width: marquee.width,
              height: marquee.height,
            }}
          />,
          document.body,
        )}
      <Modal
        open={mkdirDialog !== null}
        title={dict('PC.Pages.CloudComputerManage.newFolderTitle')}
        footer={null}
        onCancel={closeMkdirDialog}
        afterOpenChange={(open) => {
          if (open) mkdirInputRef.current?.focus();
        }}
        destroyOnHidden
      >
        <div className={styles['dialog-content']}>
          <Input
            ref={mkdirInputRef}
            autoFocus
            value={mkdirValue}
            maxLength={255}
            placeholder={dict('PC.Pages.CloudComputerManage.namePlaceholder')}
            onChange={(event) => setMkdirValue(event.target.value)}
            onPressEnter={() => {
              if (!mkdirSubmitting) void handleMkdirSubmit();
            }}
          />
          <Button
            type="primary"
            loading={mkdirSubmitting}
            onClick={() => {
              void handleMkdirSubmit();
            }}
          >
            {dict('PC.Common.Global.confirm')}
          </Button>
        </div>
      </Modal>
      <Modal
        open={previewEntry !== null}
        title={previewEntry?.name}
        footer={null}
        width={900}
        onCancel={() => setPreviewEntry(null)}
        destroyOnHidden
      >
        <div className={styles['preview-body']}>{renderPreviewBody()}</div>
      </Modal>
    </WorkspaceLayout>
  );
};

export default CloudComputerManage;
