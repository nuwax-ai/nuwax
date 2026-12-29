/* eslint-disable */
/**
 * AppDev 页面相关工具函数
 */

import { isAgentVersionControlEnabled } from '@/constants/agent.constants';
import { FILE_CONSTANTS } from '@/constants/appDevConstants';
import type { DefaultSelectedEnum } from '@/types/enums/agent';
import type { FileNode } from '@/types/interfaces/appDev';

/** 扁平文件列表项是否指向 .gitignore（根目录或任意路径下的同名文件） */
export const isGitignoreFlatFile = (file: {
  name?: string;
  fileId?: string;
}): boolean => {
  const path = (file.fileId ?? file.name ?? '').trim();
  if (!path) {
    return false;
  }
  const baseName = path.split('/').filter(Boolean).pop() ?? '';
  return baseName === '.gitignore';
};

/** 版本管控关闭时从扁平文件列表中移除 .gitignore */
export const filterGitignoreFromFlatFileList = <
  T extends { name?: string; fileId?: string },
>(
  files: T[],
): T[] => files.filter((file) => !isGitignoreFlatFile(file));

/**
 * 按版本管控开关决定是否在构建文件树前过滤 .gitignore
 * enableVersionControl 为 1（Yes）时保留，否则过滤
 */
export const filterFlatFileListForVersionControl = <
  T extends { name?: string; fileId?: string },
>(
  files: T[] | undefined,
  enableVersionControl?: DefaultSelectedEnum,
): T[] | undefined => {
  if (!files?.length) {
    return files;
  }
  if (isAgentVersionControlEnabled(enableVersionControl)) {
    return files;
  }
  return filterGitignoreFromFlatFileList(files);
};

/**
 * 将扁平的文件列表转换为树形结构
 * @param files 文件列表
 * @param isFilterIgnoredFiles 是否过滤掉系统文件
 * @returns 树形结构
 */
export const transformFlatListToTree = (
  files: any[],
  isFilterIgnoredFiles: boolean = true,
): FileNode[] => {
  const root: FileNode[] = [];
  const map = new Map<string, FileNode>();

  // 过滤掉系统文件
  const filteredFiles = isFilterIgnoredFiles
    ? files.filter((file) => {
        const fileName = file.name.split('/').pop();
        return !FILE_CONSTANTS.IGNORED_FILE_PATTERNS.some((pattern) =>
          pattern.test(fileName || ''),
        );
      })
    : files;

  // 创建所有文件节点和必要的文件夹节点
  filteredFiles.forEach((file) => {
    const pathParts = file.name.split('/').filter(Boolean);
    const fileName = pathParts[pathParts.length - 1];
    // 后端已经提供明确的 isDir；目录名可以合法包含点号（如 foo.bar）。
    const isFile = file.isDir !== true;

    const isExternalDataSource = Boolean(
      file.dataSourceId && file.relativePath,
    );
    const nodePath = isExternalDataSource ? file.relativePath : file.name;
    const node: FileNode = {
      id: isExternalDataSource ? file.fileId : file.name,
      name: fileName,
      type: isFile ? 'file' : 'folder',
      path: isExternalDataSource ? file.relativePath : file.name,
      children: [],
      binary: file.binary || false,
      size:
        file.size || file.sizeExceeded
          ? FILE_CONSTANTS.FALLBACK_SIZE
          : file.contents?.length || FILE_CONSTANTS.FALLBACK_SIZE,
      status: file.status || null,
      fullPath: isExternalDataSource ? file.relativePath : file.name,
      parentPath: isExternalDataSource
        ? file.relativePath.split('/').slice(0, -1).join('/') || null
        : pathParts.slice(0, -1).join('/') || null,
      content: file.contents || '',
      lastModified: Date.now(),
      fileProxyUrl: file?.fileProxyUrl || '',
      localFile: file.localFile,
      isLink: file?.isLink || false,
      dataSourceId: file?.dataSourceId,
      relativePath: file?.relativePath,
    };

    map.set(nodePath, node);

    // 如果文件在子目录中，确保创建所有必要的父文件夹节点
    if (pathParts.length > 1) {
      for (let i = pathParts.length - 2; i >= 0; i--) {
        const parentPath = pathParts.slice(0, i + 1).join('/');
        const parentName = pathParts[i];

        if (!map.has(parentPath)) {
          const externalIdPrefix = isExternalDataSource
            ? String(file.fileId).slice(0, -String(file.relativePath).length)
            : '';
          const parentNode: FileNode = {
            id: `${externalIdPrefix}${parentPath}`,
            name: parentName,
            type: 'folder',
            path: parentPath,
            children: [],
            parentPath: i > 0 ? pathParts.slice(0, i).join('/') : null,
            lastModified: Date.now(),
            dataSourceId: file?.dataSourceId,
            relativePath: isExternalDataSource ? parentPath : undefined,
          };
          map.set(parentPath, parentNode);
        }
      }
    }
  });

  // 构建层次结构
  map.forEach((node) => {
    if (node.parentPath && map.has(node.parentPath)) {
      const parentNode = map.get(node.parentPath)!;
      if (
        !parentNode.children?.find((child: FileNode) => child.id === node.id)
      ) {
        parentNode.children?.push(node);
      }
    } else if (!node.parentPath) {
      if (!root.find((item: FileNode) => item.id === node.id)) {
        root.push(node);
      }
    }
  });

  return sortFileTreeNodes(root);
};

/**
 * 文件树节点排序：目录在前、文件在后；同组按名称升序且忽略大小写。
 * 固定用 en、关闭数字排序，避免 13xxx / 6xxx 在不同环境下顺序跳变。
 */
export const compareFileTreeNodes = (
  a: Pick<FileNode, 'name' | 'type'>,
  b: Pick<FileNode, 'name' | 'type'>,
): number => {
  const aIsFolder = a.type === 'folder' ? 0 : 1;
  const bIsFolder = b.type === 'folder' ? 0 : 1;
  if (aIsFolder !== bIsFolder) {
    return aIsFolder - bIsFolder;
  }
  return a.name.localeCompare(b.name, 'en', {
    sensitivity: 'base',
    numeric: false,
  });
};

/** 递归排序整棵文件树，展开/关闭/新增后都应走同一套规则 */
export const sortFileTreeNodes = (nodes: FileNode[]): FileNode[] =>
  [...nodes].sort(compareFileTreeNodes).map((node) => ({
    ...node,
    children: node.children?.length
      ? sortFileTreeNodes(node.children)
      : node.children,
  }));

/**
 * 将树形结构转换为扁平列表格式（用于保存）
 */
export const treeToFlatList = (treeData: FileNode[]): any[] => {
  const result: any[] = [];

  const traverse = (nodes: FileNode[]) => {
    for (const node of nodes) {
      if (node.type === 'file') {
        result.push({
          name: node.id,
          binary: node.binary || false,
          sizeExceeded: node.sizeExceeded || false,
          contents: node.content || '',
          size: node.size || FILE_CONSTANTS.FALLBACK_SIZE,
          status: node.status || null,
        });
      }
      if (node.children && node.children.length > 0) {
        traverse(node.children);
      }
    }
  };

  traverse(treeData);
  return result;
};

/**
 * 在文件树中查找第一个可用的文件
 */
export const findFirstFile = (treeData: FileNode[]): string | null => {
  for (const node of treeData) {
    if (node.type === 'file') {
      // 跳过系统文件和隐藏文件
      const fileName = node.name || node.id || '';
      if (
        FILE_CONSTANTS.IGNORED_FILE_PATTERNS.some((pattern) =>
          pattern.test(fileName),
        ) ||
        fileName.startsWith('.') // 跳过以"."为前缀的隐藏文件
      ) {
        continue;
      }
      return node.id;
    }
    if (node.children && node.children.length > 0) {
      const fileInChildren = findFirstFile(node.children);
      if (fileInChildren) {
        return fileInChildren;
      }
    }
  }
  return null;
};

/** 上传时跳过的路径段（隐藏目录、依赖目录等） */
const UPLOAD_IGNORED_PATH_SEGMENTS = new Set(['node_modules']);

/**
 * 根据文件树节点计算上传目标相对路径前缀
 * @param node 右键或工具栏上下文节点，null 表示根目录
 */
export const resolveFileTreeUploadRelativePath = (
  node: FileNode | null,
): string => {
  if (!node) {
    return '';
  }
  if (node.type === 'file') {
    return node.path.replace(new RegExp(`${node.name}$`), '');
  }
  if (node.type === 'folder') {
    return `${node.path}/`;
  }
  return '';
};

/**
 * 判断相对路径是否包含不可上传的目录段
 */
export const isIgnoredUploadRelativePath = (relativePath: string): boolean => {
  const segments = relativePath.split('/').filter(Boolean);
  return segments.some(
    (seg) => seg.startsWith('.') || UPLOAD_IGNORED_PATH_SEGMENTS.has(seg),
  );
};

/**
 * 判断单个上传条目的相对路径是否应被过滤
 */
export const isIgnoredUploadEntryPath = (entryPath: string): boolean => {
  const segments = entryPath.split('/').filter(Boolean);
  if (segments.length === 0) {
    return true;
  }
  const fileName = segments[segments.length - 1];
  if (
    FILE_CONSTANTS.IGNORED_FILE_PATTERNS.some((pattern) =>
      pattern.test(fileName),
    )
  ) {
    return true;
  }
  return segments.some(
    (seg) => seg.startsWith('.') || UPLOAD_IGNORED_PATH_SEGMENTS.has(seg),
  );
};

/**
 * 过滤上传文件列表，剔除隐藏文件、node_modules 等
 * @param files 原始 File 列表
 * @param isFolderMode 是否为文件夹上传（使用 webkitRelativePath）
 */
export const filterFilesForUpload = (
  files: File[],
  isFolderMode: boolean,
): File[] => {
  return files.filter((file) => {
    const entryPath =
      isFolderMode && file.webkitRelativePath
        ? file.webkitRelativePath
        : file.name;
    return !isIgnoredUploadEntryPath(entryPath);
  });
};

/**
 * 构造批量上传的 filePaths（与 files 一一对应）
 */
export const buildUploadFilePaths = (
  files: File[],
  relativePath: string,
  isFolderMode: boolean,
): string[] => {
  return files.map((file) => {
    const entryPath =
      isFolderMode && file.webkitRelativePath
        ? file.webkitRelativePath
        : file.name;
    return relativePath ? `${relativePath}${entryPath}` : entryPath;
  });
};

/**
 * 把文件树索引成 id -> 节点。
 * 一次遍历后可以 O(1) 查找，避免 git status 对每个路径都从根重新递归。
 * @param treeData 文件树
 * @returns 以节点 id 为键的映射，重复 id 保留先出现的节点
 */
export const indexFileNodesById = (
  treeData: FileNode[],
): Map<string, FileNode> => {
  const index = new Map<string, FileNode>();

  const walk = (nodes: FileNode[]) => {
    for (const node of nodes) {
      if (node.id && !index.has(node.id)) {
        index.set(node.id, node);
      }
      if (node.children?.length) {
        walk(node.children);
      }
    }
  };

  walk(treeData);
  return index;
};

/**
 * 在文件树中查找文件节点
 */
export const findFileNode = (
  fileId: string,
  treeData: FileNode[],
): FileNode | null => {
  for (const node of treeData) {
    if (node.id === fileId) {
      return node;
    }
    if (node.children) {
      const found = findFileNode(fileId, node.children);
      if (found) {
        return found;
      }
    }
  }
  return null;
};

/**
 * 从路径中提取文件名（去掉路径部分）
 * @param path 文件路径或文件名
 * @returns 文件名
 */
const extractFileName = (path: string): string => {
  // 如果包含路径分隔符，提取最后一部分作为文件名
  const lastSlashIndex = Math.max(
    path.lastIndexOf('/'),
    path.lastIndexOf('\\'),
  );
  if (lastSlashIndex !== -1) {
    return path.substring(lastSlashIndex + 1);
  }
  return path;
};

/**
 * 提取文件名的基础部分（去掉扩展名）
 * @param fileName 文件名或文件ID（可能是完整路径）
 * @returns 文件名基础部分和扩展名
 */
const extractFileNameParts = (
  fileName: string,
): {
  baseName: string;
  extension: string;
} => {
  // 先从路径中提取文件名
  const name = extractFileName(fileName);
  const lastDotIndex = name.lastIndexOf('.');
  if (lastDotIndex === -1) {
    return { baseName: name, extension: '' };
  }
  return {
    baseName: name.substring(0, lastDotIndex),
    extension: name.substring(lastDotIndex + 1),
  };
};

/**
 * 计算两个字符串的相似度（基于包含关系和长度）
 * @param str1 字符串1
 * @param str2 字符串2
 * @returns 相似度分数（0-1之间，1表示完全相同）
 */
const calculateSimilarity = (str1: string, str2: string): number => {
  if (str1 === str2) return 1;
  if (str1.includes(str2) || str2.includes(str1)) {
    // 如果互相包含，根据长度比例计算相似度
    const minLen = Math.min(str1.length, str2.length);
    const maxLen = Math.max(str1.length, str2.length);
    return minLen / maxLen;
  }
  return 0;
};

/**
 * 在文件树中查找最匹配的文件节点（模糊匹配）
 * 当精确匹配失败时，根据文件名基础部分和扩展名进行模糊匹配
 * @param fileId 文件ID（可能是文件名）
 * @param treeData 文件树数据
 * @returns 最匹配的文件节点，如果没有找到则返回 null
 */
export const findBestMatchingFileNode = (
  fileId: string,
  treeData: FileNode[],
): FileNode | null => {
  // 提取目标文件的基础部分和扩展名
  const { baseName: targetBaseName, extension: targetExtension } =
    extractFileNameParts(fileId);

  // 收集所有文件节点（扁平化）
  const allFiles: FileNode[] = [];
  const collectFiles = (nodes: FileNode[]) => {
    for (const node of nodes) {
      if (node.type === 'file') {
        allFiles.push(node);
      }
      if (node.children) {
        collectFiles(node.children);
      }
    }
  };
  collectFiles(treeData);

  // 如果没有文件，直接返回 null
  if (allFiles.length === 0) {
    return null;
  }

  // 计算每个文件的匹配分数
  const scoredFiles: Array<{ file: FileNode; score: number }> = [];

  for (const file of allFiles) {
    // 使用文件的 name 或 id 进行匹配
    const fileName = file.name || file.id;
    const { baseName, extension } = extractFileNameParts(fileName);

    // 计算基础名称的相似度
    const baseNameSimilarity = calculateSimilarity(targetBaseName, baseName);

    // 如果基础名称不匹配（相似度为0），跳过该文件
    if (baseNameSimilarity === 0) {
      continue;
    }

    // 计算扩展名的相似度
    const extensionSimilarity = calculateSimilarity(targetExtension, extension);

    // 综合分数：基础名称权重70%，扩展名权重30%
    const totalScore = baseNameSimilarity * 0.7 + extensionSimilarity * 0.3;

    scoredFiles.push({ file, score: totalScore });
  }

  // 如果没有匹配的文件，返回 null
  if (scoredFiles.length === 0) {
    return null;
  }

  // 按分数降序排序，返回分数最高的文件
  scoredFiles.sort((a, b) => b.score - a.score);
  return scoredFiles[0].file;
};

/**
 * 根据文件ID构建完整的文件路径
 */
export const getFilePath = (
  fileId: string,
  treeData: FileNode[],
): string | null => {
  for (const node of treeData) {
    if (node.id === fileId) {
      return node.name;
    }
    if (node.children) {
      const childPath = getFilePath(fileId, node.children);
      if (childPath) {
        return `${node.name}/${childPath}`;
      }
    }
  }
  return null;
};

/**
 * 文件类型枚举
 */
export enum FileType {
  SUPPORTED = 'supported',
  UNSUPPORTED = 'unsupported',
}

/**
 * 判断文件是否为图片类型
 */
export const isImageFile = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const imageExtensions = [
    'jpg',
    'jpeg',
    'png',
    'gif',
    'bmp',
    'webp',
    'svg',
    'ico',
    'tiff',
  ];
  return imageExtensions.includes(ext);
};

/**
 * 判断文件是否为视频类型
 */
export const isVideoFile = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const videoExtensions = [
    'mp4',
    'avi',
    'mov',
    'mkv',
    'webm',
    'flv',
    'wmv',
    'm4v',
    'm4p',
    'm4b',
    'm4r',
    'm4a',
  ];
  return videoExtensions.includes(ext);
};

/**
 * 判断文件是否为音频类型
 */
export const isAudioFile = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const audioExtensions = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];
  return audioExtensions.includes(ext);
};

/**
 * 判断文件是否为文档类型
 */
export const isDocumentFile = (fileName: string) => {
  if (!fileName || typeof fileName !== 'string') {
    return {
      isDoc: false,
      fileType: '',
    };
  }

  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const documentExtensions = [
    // @js-preview/docx插件不支持.doc文件预览
    // 'doc',
    'docx',
    'ppt',
    'pptx',
    'xls',
    'xlsx',
    'pdf',
  ];
  const isDoc = documentExtensions.includes(ext);

  if (!isDoc) {
    return {
      isDoc: false,
      fileType: '',
    };
  }

  // 判断文件是否为DOC类型
  const idDocExtensions = ['docx'];
  const isIdDoc = idDocExtensions.includes(ext);

  if (isIdDoc) {
    return {
      isDoc: true,
      fileType: 'docx',
    };
  }

  // 判断文件是否为PPT类型
  const pptExtensions = ['ppt', 'pptx'];
  const isPpt = pptExtensions.includes(ext);

  if (isPpt) {
    return {
      isDoc: true,
      fileType: 'pptx',
    };
  }

  // 判断文件是否为PDF类型
  const pdfExtensions = ['pdf'];
  const isPdf = pdfExtensions.includes(ext);

  if (isPdf) {
    return {
      isDoc: true,
      fileType: 'pdf',
    };
  }

  // 判断文件是否为Excel类型
  const excelExtensions = ['xls', 'xlsx'];
  const isExcel = excelExtensions.includes(ext);

  if (isExcel) {
    return {
      isDoc: true,
      fileType: 'xlsx',
    };
  }
};

/**
 * 判断文件是否支持预览（白名单方案）
 * @param fileName 文件名
 * @param isFilterIgnoredFiles 是否支持系统预览忽略的文件(如.DS_Store、.tmp、.bak、.env等文件)
 * @returns 是否支持预览
 */
export const isPreviewableFile = (
  fileName: string,
  isFilterIgnoredFiles: boolean = false,
): boolean => {
  if (!fileName || typeof fileName !== 'string') {
    return false;
  }

  // 如果需要过滤掉系统预览忽略的文件，则过滤掉
  if (isFilterIgnoredFiles && fileName.startsWith('.')) {
    return FILE_CONSTANTS.IGNORED_FILE_PATTERNS.some((pattern) =>
      pattern.test(fileName || ''),
    );
  }

  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return FILE_CONSTANTS.SUPPORTED_EXTENSIONS.includes(ext as any);
};

/**
 * 根据文件扩展名获取语言类型
 */
export const getLanguageFromFile = (fileName: string): string => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    // TypeScript/JavaScript
    case 'tsx':
    case 'jsx':
      return 'TypeScript React';
    case 'ts':
    case 'mts':
    case 'cts':
    case 'uts':
      return 'TypeScript';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'wxs':
    case 'sjs':
      return 'JavaScript';

    // Stylesheets
    case 'css':
    case 'postcss':
    case 'pcss':
    case 'wxss':
    case 'acss':
    case 'ttss':
      return 'CSS';
    case 'less':
      return 'Less';
    case 'scss':
      return 'SCSS';
    case 'sass':
      return 'Sass';
    case 'styl':
    case 'stylus':
      return 'Stylus';

    // Markup & Templates
    case 'html':
    case 'htm':
      return 'HTML';
    case 'vue':
    case 'nvue':
    case 'uvue':
      return 'Vue (HTML)';
    case 'xml':
    case 'wxml':
    case 'axml':
    case 'swan':
    case 'ttml':
      return 'XML';

    // Data & Configuration
    case 'json':
      return 'JSON';
    case 'jsonc':
      return 'JSON';
    case 'yaml':
    case 'yml':
      return 'YAML';
    case 'toml':
      return 'TOML';
    case 'ini':
      return 'INI';

    // Documentation
    case 'md':
    case 'markdown':
      return 'Markdown';
    case 'txt':
      return FILE_CONSTANTS.DEFAULT_FILE_LANGUAGE;

    // Server & Config
    case 'php':
      return 'PHP';
    case 'py':
      return 'Python';
    case 'java':
      return 'Java';
    case 'go':
      return 'Go';
    case 'rs':
      return 'Rust';
    case 'cpp':
    case 'cc':
    case 'cxx':
      return 'C++';
    case 'c':
      return 'C';
    case 'cs':
      return 'C#';
    case 'vb':
      return 'VB';
    case 'swift':
      return 'Swift';
    case 'kt':
      return 'Kotlin';
    case 'scala':
      return 'Scala';
    case 'rb':
      return 'Ruby';
    case 'dart':
      return 'Dart';
    case 'lua':
      return 'Lua';
    case 'r':
      return 'R';

    // Web & Scripts
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'Shell';
    case 'ps1':
      return 'PowerShell';
    case 'bat':
    case 'cmd':
      return 'Batch';
    case 'sql':
      return 'SQL';

    // Build & Config
    case 'dockerfile':
      return 'Dockerfile';
    case 'makefile':
      return 'Makefile';
    case 'gitignore':
    case 'dockerignore':
      return FILE_CONSTANTS.DEFAULT_FILE_LANGUAGE;

    // Other common files
    case 'log':
      return 'Log';
    case 'csv':
      return 'CSV';

    default:
      return FILE_CONSTANTS.DEFAULT_FILE_LANGUAGE;
  }
};

/**
 * 生成随机请求ID
 */
export const generateRequestId = (): string => {
  return `${FILE_CONSTANTS.REQUEST_ID_PREFIX}${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
};

/**
 * 生成会话ID
 */
export const generateSessionId = (): string => {
  return `${FILE_CONSTANTS.SESSION_ID_PREFIX}${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
};

/**
 * 防抖函数
 */
export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  wait: number,
): ((...args: Parameters<T>) => void) => {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

/**
 * 检查文件是否被修改
 */
export const isFileModified = (
  currentContent: string,
  originalContent: string,
): boolean => {
  return currentContent !== originalContent;
};

/**
 * 格式化文件大小
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

/**
 * 检测字符串是否为 base64 编码
 */
export const isBase64 = (str: string): boolean => {
  if (!str || typeof str !== 'string') return false;

  // 检查是否包含 base64 数据 URL 前缀
  if (str.startsWith('data:')) {
    return /^data:image\/[a-zA-Z0-9]+;base64,/.test(str);
  }

  // 检查是否为纯 base64 字符串（不包含 data URL 前缀）
  const base64Regex = /^[A-Za-z0-9+/]*={0,2}$/;
  return base64Regex.test(str) && str.length > 0 && str.length % 4 === 0;
};

/**
 * 检测字符串是否为 base64 图片数据
 */
export const isBase64Image = (str: string): boolean => {
  if (!str || typeof str !== 'string') return false;

  // 检查是否为 data URL 格式的图片
  if (str.startsWith('data:image/')) {
    return /^data:image\/[a-zA-Z0-9]+;base64,/.test(str);
  }

  // 检查是否为纯 base64 图片数据（通过文件头判断）
  if (isBase64(str)) {
    // 检查常见的图片文件头
    const imageHeaders = [
      '/9j/', // JPEG
      'iVBORw0KGgo', // PNG
      'R0lGOD', // GIF
      'UklGR', // WebP
      'Qk0=', // BMP
    ];

    return imageHeaders.some((header) => str.startsWith(header));
  }

  return false;
};

/**
 * 将 base64 字符串转换为 data URL 格式
 */
export const base64ToDataUrl = (
  base64: string,
  mimeType: string = 'image/png',
): string => {
  if (!base64 || typeof base64 !== 'string') return '';

  // 如果已经是 data URL 格式，直接返回
  if (base64.startsWith('data:')) {
    return base64;
  }

  // 添加 data URL 前缀
  return `data:${mimeType};base64,${base64}`;
};

/**
 * 从 base64 字符串中提取 MIME 类型
 */
export const getMimeTypeFromBase64 = (base64: string): string => {
  if (!base64 || typeof base64 !== 'string') return 'image/png';

  // 如果已经是 data URL 格式，提取 MIME 类型
  if (base64.startsWith('data:')) {
    const match = base64.match(/^data:([^;]+);base64,/);
    return match ? match[1] : 'image/png';
  }

  // 根据文件头判断 MIME 类型
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('Qk0=')) return 'image/bmp';

  // 默认返回 PNG
  return 'image/png';
};

/**
 * 处理图片内容，支持 base64 和普通 URL
 */
export const processImageContent = (
  content: string,
  fallbackUrl?: string,
): string => {
  if (!content) return fallbackUrl || '';

  // 如果是 base64 图片数据，转换为 data URL
  if (isBase64Image(content)) {
    const mimeType = getMimeTypeFromBase64(content);
    return base64ToDataUrl(content, mimeType);
  }

  // 如果是普通 URL，直接返回
  return content;
};

// smartReplace 系列函数已拆分到 smartReplace/ 目录，按 React/Vue 框架分别维护
// 入口：smartReplaceInSource 根据 filePath 后缀自动路由
export { detectFramework, smartReplaceInSource } from './smartReplace/index';
export type { SmartReplaceOptions } from './smartReplace/types';
