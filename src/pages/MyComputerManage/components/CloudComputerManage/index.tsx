import SvgIcon from '@/components/base/SvgIcon';
import { EllipsisTooltip } from '@/components/custom/EllipsisTooltip';
import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { dict } from '@/services/i18nRuntime';
import type {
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
  getSandboxResources,
  listSandboxFiles,
  moveSandboxFiles,
  renameSandboxFile,
  uploadSandboxFiles,
} from '@/services/sandboxResources';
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
  Empty,
  Input,
  Modal,
  Progress,
  Radio,
  Skeleton,
  Space,
  Tooltip,
  message,
} from 'antd';
import classNames from 'classnames';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './index.less';

const { confirm } = Modal;
const cx = classNames.bind(styles);

interface CloudComputerManageProps {
  onBack: () => void;
}

interface CloudComputerClipboardItem {
  sandboxId: number;
  path: string;
  name: string;
}

// 保持在页面级模块中：切换云电脑 / 离开再返回云电脑管理后，复制内容仍可粘贴
let computerClipboard: CloudComputerClipboardItem | null = null;

type FileKind = 'video' | 'image' | 'audio' | 'archive' | 'doc' | 'other';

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
]);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a']);
const ARCHIVE_EXTENSIONS = new Set([
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'bz2',
  'xz',
]);

const getExtension = (entry: SandboxFileEntryRes): string => {
  const fromApi = (entry.extension || '').replace(/^\./, '').toLowerCase();
  if (fromApi) return fromApi;
  const name = entry.name || '';
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index + 1).toLowerCase() : '';
};

const getFileKind = (entry: SandboxFileEntryRes, ext: string): FileKind => {
  const mime = (entry.mimeType || '').toLowerCase();
  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (mime.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'archive';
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
}) => {
  const [computers, setComputers] = useState<UserComputerDto[]>([]);
  const [computersLoading, setComputersLoading] = useState(false);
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
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const listRequestSeq = useRef(0);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: SandboxFileEntryRes;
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

  // 新建文件夹弹窗打开时默认聚焦输入框
  useEffect(() => {
    if (!mkdirDialog) return;
    const timer = window.setTimeout(() => mkdirInputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [mkdirDialog]);

  const selectedComputer = useMemo(
    () => computers.find((item) => item.sandboxId === selectedId) || null,
    [computers, selectedId],
  );

  const counts = listMeta?.counts || { total: 0, dirs: 0, files: 0 };

  // 加载云电脑列表（仅展示云沙箱 scope=GLOBAL）
  useEffect(() => {
    let active = true;
    const loadComputers = async () => {
      setComputersLoading(true);
      try {
        const res = await getMyComputers();
        if (!active) return;
        if (res.code === SUCCESS_CODE) {
          const cloudComputers = (res.data || []).filter(
            (item) => item.scope === 'GLOBAL',
          );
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
  }, []);

  // 切换云电脑时加载上传配置与磁盘资源
  useEffect(() => {
    if (selectedId === null) {
      setFileConfig(null);
      setResources(null);
      return;
    }
    let active = true;
    setFileConfig(null);
    setResources(null);
    getSandboxFileConfig({ sandboxId: selectedId })
      .then((res) => {
        if (active && res.code === SUCCESS_CODE) {
          setFileConfig(res.data);
        }
      })
      .catch((error) => {
        console.error('[cloudComputer] load file config failed', error);
      });
    getSandboxResources({ sandboxId: selectedId, includeProcesses: false })
      .then((res) => {
        if (active && res.code === SUCCESS_CODE) {
          setResources(res.data);
        }
      })
      .catch((error) => {
        console.error('[cloudComputer] load resources failed', error);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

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
    setSelectedId(sandboxId);
    setCurrentPath('');
    setFilter('all');
    setEntries([]);
    setListMeta(null);
    setEditingPath(null);
    setRenameValue('');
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
    const canPaste =
      entry.isDir && !!clipboard && clipboard.sandboxId === selectedId;
    const itemCount = (entry.isDir ? 3 : 2) + (canPaste ? 1 : 0);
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
    setContextMenu({ x, y, entry });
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
    setClipboard({
      sandboxId: selectedId,
      path: entry.path,
      name: entry.name,
    });
  };

  const handlePaste = async (targetFolder: SandboxFileEntryRes) => {
    if (
      selectedId === null ||
      !clipboard ||
      clipboard.sandboxId !== selectedId ||
      targetFolder.isProtected ||
      !targetFolder.isDir ||
      pastingPath !== null
    ) {
      return;
    }
    const sandboxId = selectedId;
    const destDir = targetFolder.path;
    setPastingPath(destDir);
    const sourceParent = clipboard.path.includes('/')
      ? clipboard.path.slice(0, clipboard.path.lastIndexOf('/'))
      : '';
    const reportFailed = (errorText?: string) => {
      message.error(
        errorText || dict('PC.Pages.CloudComputerManage.copyFailed'),
      );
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
          paths: [clipboard.path],
          destDir: tempPath,
          conflictPolicy: 'rename',
        });
        const copyResult = copyRes.data?.results?.[0];
        if (
          !(
            copyRes.code === SUCCESS_CODE &&
            copyRes.data &&
            copyRes.data.failed === 0 &&
            copyResult?.success !== false
          )
        ) {
          reportFailed(
            copyResult?.error || copyResult?.code || copyRes.message,
          );
          return;
        }

        const copiedPath =
          copyResult?.targetPath || `${tempPath}/${clipboard.name}`;
        const moveRes = await moveSandboxFiles({
          sandboxId,
          paths: [copiedPath],
          destDir,
          conflictPolicy: 'rename',
        });
        const moveResult = moveRes.data?.results?.[0];
        if (
          !(
            moveRes.code === SUCCESS_CODE &&
            moveRes.data &&
            moveRes.data.failed === 0 &&
            moveResult?.success !== false
          )
        ) {
          reportFailed(
            moveResult?.error || moveResult?.code || moveRes.message,
          );
          return;
        }
        // 粘贴成功后清空剪贴板并进入目标文件夹
        setClipboard(null);
        setEditingPath(null);
        setRenameValue('');
        setCurrentPath(destDir);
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
        paths: [clipboard.path],
        destDir,
        conflictPolicy: 'rename',
      });
      const result = res.data?.results?.[0];
      if (
        res.code === SUCCESS_CODE &&
        res.data &&
        res.data.failed === 0 &&
        result?.success !== false
      ) {
        // 粘贴成功后清空剪贴板并进入目标文件夹
        setClipboard(null);
        setEditingPath(null);
        setRenameValue('');
        setCurrentPath(destDir);
      } else {
        reportFailed(result?.error || result?.code || res.message);
      }
    } catch (error) {
      console.error('[cloudComputer] paste failed', error);
      reportFailed();
    } finally {
      setPastingPath(null);
    }
  };

  const canDropInto = (
    draggedPath: string | null,
    target: SandboxFileEntryRes,
  ) => {
    if (!draggedPath || !target.isDir || target.isProtected) return false;
    if (draggedPath === target.path) return false;
    // 不能把文件夹拖入其自身子目录
    if (target.path.startsWith(`${draggedPath}/`)) return false;
    return true;
  };

  const handleMoveToFolder = async (
    sourcePath: string,
    targetFolder: SandboxFileEntryRes,
  ) => {
    if (selectedId === null || !canDropInto(sourcePath, targetFolder)) return;
    try {
      const res = await moveSandboxFiles({
        sandboxId: selectedId,
        paths: [sourcePath],
        destDir: targetFolder.path,
        conflictPolicy: 'rename',
      });
      const result = res.data?.results?.[0];
      if (
        res.code === SUCCESS_CODE &&
        res.data &&
        res.data.failed === 0 &&
        result?.success !== false
      ) {
        // 移动成功后进入目标文件夹
        setEditingPath(null);
        setRenameValue('');
        setCurrentPath(targetFolder.path);
      } else {
        message.error(
          result?.error ||
            result?.code ||
            res.message ||
            dict('PC.Pages.CloudComputerManage.moveFailed'),
        );
      }
    } catch (error) {
      console.error('[cloudComputer] move failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.moveFailed'));
    }
  };

  const handleUploadClick = () => {
    if (selectedId === null) return;
    uploadInputRef.current?.click();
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

    setUploading(true);
    try {
      const res = await uploadSandboxFiles({
        sandboxId: selectedId,
        path: currentPath,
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
      setRefreshTick((tick) => tick + 1);
    } catch (error) {
      console.error('[cloudComputer] upload failed', error);
      message.error(dict('PC.Pages.CloudComputerManage.uploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const disk = resources?.disk;
  const storageText = disk
    ? `${formatGb(disk.usedBytes)} / ${formatGb(disk.totalBytes)} GB`
    : '--';
  const storagePercent = disk
    ? Math.min(100, Math.max(0, disk.usedPercent))
    : 0;

  const filterOptions: Array<{
    value: SandboxFileSearchType;
    label: string;
    count: number;
  }> = [
    {
      value: 'all',
      label: dict('PC.Pages.CloudComputerManage.filterAll'),
      count: counts.total,
    },
    {
      value: 'dir',
      label: dict('PC.Pages.CloudComputerManage.filterDirs'),
      count: counts.dirs,
    },
    {
      value: 'file',
      label: dict('PC.Pages.CloudComputerManage.filterFiles'),
      count: counts.files,
    },
  ];

  const renderEntry = (entry: SandboxFileEntryRes) => {
    const ext = getExtension(entry);
    const kind = getFileKind(entry, ext);
    const canEnter = entry.isDir && !entry.isProtected;
    const isDropTarget =
      dropTargetPath === entry.path && canDropInto(draggingPath, entry);
    const isDragging = draggingPath === entry.path;
    const subtitle = entry.isDir
      ? dict('PC.Pages.CloudComputerManage.itemCount', entry.childCount ?? 0)
      : ext
      ? `${dict(KIND_LABEL_KEYS[kind])} · ${ext.toUpperCase()}`
      : dict(KIND_LABEL_KEYS[kind]);

    return (
      <div
        key={entry.path}
        className={cx(styles['file-row'], {
          [styles['file-row-enterable']]: canEnter,
          [styles['row-dragging']]: isDragging,
          [styles['drop-target']]: isDropTarget,
        })}
        draggable={!entry.isProtected && editingPath !== entry.path}
        onClick={() => handleEnterFolder(entry)}
        onContextMenu={(event) => handleOpenContextMenu(event, entry)}
        onDragStart={(event) => {
          if (entry.isProtected || editingPath === entry.path) {
            event.preventDefault();
            return;
          }
          event.dataTransfer?.setData('text/plain', entry.path);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          setContextMenu(null);
          setDraggingPath(entry.path);
        }}
        onDragEnd={() => {
          setDraggingPath(null);
          setDropTargetPath(null);
        }}
        onDragOver={(event) => {
          if (!canDropInto(draggingPath, entry)) return;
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
          if (!canDropInto(draggingPath, entry)) return;
          event.preventDefault();
          const sourcePath = draggingPath;
          setDraggingPath(null);
          setDropTargetPath(null);
          if (sourcePath) void handleMoveToFolder(sourcePath, entry);
        }}
        role={canEnter ? 'button' : undefined}
        tabIndex={canEnter ? 0 : undefined}
        onKeyDown={(event) => {
          if (!canEnter) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleEnterFolder(entry);
          }
        }}
      >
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
            <span className={styles['entry-subtitle']}>{subtitle}</span>
          </span>
        </div>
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

  return (
    <WorkspaceLayout
      title={dict('PC.Pages.CloudComputerManage.pageTitle')}
      hideScroll
      leftSlot={
        <Radio.Group
          className={styles['filter-tabs']}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          buttonStyle="solid"
        >
          {filterOptions.map((option) => (
            <Radio.Button key={option.value} value={option.value}>
              {option.label}
              <span className={styles['tab-count']}>{option.count}</span>
            </Radio.Button>
          ))}
        </Radio.Group>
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
            <Skeleton active paragraph={{ rows: 4 }} title={false} />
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
                    placement="topLeft"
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
                percent={storagePercent}
                showInfo={false}
                strokeColor="#1f2329"
                trailColor="#eef0f3"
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
                className={styles['table-card']}
                onContextMenu={(event) => event.preventDefault()}
              >
                <div className={styles['table-scroll']}>
                  <div className={styles['table-header']}>
                    <span>
                      {dict('PC.Pages.CloudComputerManage.columnName')}
                    </span>
                    <span className={styles['size-cell']}>
                      {dict('PC.Pages.CloudComputerManage.columnSize')}
                    </span>
                    <span className={styles['modified-cell']}>
                      {dict('PC.Pages.CloudComputerManage.columnModified')}
                    </span>
                    <span />
                  </div>
                  <div className={styles['table-body']}>
                    {listLoading ? (
                      <div className={styles['loading-wrap']}>
                        <Skeleton
                          active
                          paragraph={{ rows: 5 }}
                          title={false}
                        />
                      </div>
                    ) : entries.length > 0 ? (
                      entries.map(renderEntry)
                    ) : (
                      <div className={styles['empty-wrap']}>
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description={dict(
                            'PC.Pages.CloudComputerManage.emptyFiles',
                          )}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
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
            <button
              type="button"
              className={styles['context-menu-item']}
              onClick={() => {
                const entry = contextMenu.entry;
                setContextMenu(null);
                startRename(entry);
              }}
            >
              <EditOutlined />
              <span>{dict('PC.Pages.CloudComputerManage.contextRename')}</span>
            </button>
            {contextMenu.entry.isDir && (
              <button
                type="button"
                className={styles['context-menu-item']}
                onClick={() => {
                  const entry = contextMenu.entry;
                  setContextMenu(null);
                  openMkdirDialog(entry.path);
                }}
              >
                <FolderAddOutlined />
                <span>
                  {dict('PC.Pages.CloudComputerManage.contextNewFolder')}
                </span>
              </button>
            )}
            <button
              type="button"
              className={styles['context-menu-item']}
              onClick={() => {
                const entry = contextMenu.entry;
                setContextMenu(null);
                void handleCopy(entry);
              }}
            >
              <CopyOutlined />
              <span>{dict('PC.Pages.CloudComputerManage.contextCopy')}</span>
            </button>
            {contextMenu.entry.isDir &&
              clipboard &&
              clipboard.sandboxId === selectedId && (
                <button
                  type="button"
                  className={styles['context-menu-item']}
                  onClick={() => {
                    const entry = contextMenu.entry;
                    setContextMenu(null);
                    void handlePaste(entry);
                  }}
                >
                  <SnippetsOutlined />
                  <span>
                    {dict('PC.Pages.CloudComputerManage.contextPaste')}
                  </span>
                </button>
              )}
          </div>,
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
    </WorkspaceLayout>
  );
};

export default CloudComputerManage;
