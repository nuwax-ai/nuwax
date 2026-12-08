import {
  ConversationBottomConsole,
  FileTreeViewPanel,
} from '@/components/business-component';
import AppPageState from '@/components/business-component/AppPageState';
import { useWorkspaceFileTreeSession } from '@/components/business-component/FileTreeGitSourcePanel/hooks/useWorkspaceFileTreeSession';
import {
  parentDirectory,
  workspaceNodeId,
  workspaceRelativePath,
} from '@/components/business-component/FileTreeGitSourcePanel/utils/workspaceFileList';
import type { FileTreeViewRef } from '@/components/business-component/FileTreePreviewPanel/types/file-tree';
import CreateAgent from '@/components/CreateAgent';
import Loading from '@/components/custom/Loading';
import PublishComponentModal from '@/components/PublishComponentModal';
import ResizableSplit from '@/components/ResizableSplit';
import ShowStand from '@/components/ShowStand';
import type { PromptVariable } from '@/components/TiptapVariableInput/types';
import { transformToPromptVariables } from '@/components/TiptapVariableInput/utils/variableTransform';
import VersionHistory from '@/components/VersionHistory';
import { isAgentVersionControlEnabled } from '@/constants/agent.constants';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { useLocalFilesContext } from '@/features/client-shell/localFileService';
import { useTerminalWsUrl } from '@/hooks/useTerminalWsUrl';
import useUnifiedTheme from '@/hooks/useUnifiedTheme';
import AnalyzeStatistics from '@/pages/SpaceDevelop/AnalyzeStatistics';
import CreateTempChatModal from '@/pages/SpaceDevelop/CreateTempChatModal';
import {
  apiAgentConfigInfo,
  apiAgentConfigUpdate,
} from '@/services/agentConfig';
import { dict } from '@/services/i18nRuntime';
import { apiModelList } from '@/services/modelConfig';
import {
  apiDownloadAllFiles,
  apiUpdateStaticFile,
  apiUploadFiles,
} from '@/services/vncDesktop';
import {
  AgentComponentTypeEnum,
  DefaultSelectedEnum,
  HideDesktopEnum,
} from '@/types/enums/agent';
import { CreateUpdateModeEnum, PublishStatusEnum } from '@/types/enums/common';
import { ModelTypeEnum } from '@/types/enums/modelConfig';
import {
  AgentSubTypeEnum,
  AgentTypeEnum,
  ApplicationMoreActionEnum,
  EditAgentShowType,
  OpenCloseEnum,
} from '@/types/enums/space';
import {
  AgentBaseInfo,
  AgentComponentInfo,
  AgentConfigInfo,
  AgentConfigUpdateParams,
  ComponentModelBindConfig,
  GuidQuestionDto,
} from '@/types/interfaces/agent';
import type { AgentHeaderTabKey } from '@/types/interfaces/agentConfig';
import { FileNode } from '@/types/interfaces/appDev';
import type {
  AnalyzeStatisticsItem,
  BindConfigWithSub,
} from '@/types/interfaces/common';
import { UpdateFileInfo } from '@/types/interfaces/fileTree';
import type {
  ModelConfigInfo,
  ModelListParams,
} from '@/types/interfaces/model';
import { RequestResponse } from '@/types/interfaces/request';
import {
  IUpdateStaticFileParams,
  StaticFileInfo,
} from '@/types/interfaces/vncDesktop';
import { checkFileSizeExceedLimit } from '@/utils';
import { modalConfirm } from '@/utils/ant-custom';
import { addBaseTarget } from '@/utils/common';
import { exportConfigFile } from '@/utils/exportImportFile';
import { updateFilesListContent, updateFilesListName } from '@/utils/fileTree';
import { isPermissionDeniedError } from '@/utils/requestError';
import {
  TTYD_TERMINAL_WIRE_PROTOCOL,
  TTYD_TERMINAL_WS_SUBPROTOCOLS,
} from '@/utils/terminalWsUrl';
import { useRequest } from 'ahooks';
import { message as messageAntd } from 'antd';
import classNames from 'classnames';
import dayjs from 'dayjs';
import cloneDeep from 'lodash/cloneDeep';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { history, useLocation, useModel, useParams } from 'umi';
import PagePreviewIframe from '../../components/business-component/PagePreviewIframe';
import AgentArrangeConfig from './AgentArrangeConfig';
import AgentFlowCanvas, { type AgentFlowCanvasRef } from './AgentFlowCanvas';
import AgentHeader from './AgentHeader';
import AgentModelSetting from './AgentModelSetting';
import ArrangeTitle from './ArrangeTitle';
import DebugDetails from './DebugDetails';
import styles from './index.less';
import PreviewAndDebug from './PreviewAndDebug';
import SubscriptionSetting from './SubscriptionSetting';
import SubscriptionStats from './SubscriptionStats';
import SystemUserTipsWord, { SystemUserTipsWordRef } from './SystemTipsWord';
import { updateAgentModelSelection } from './updateAgentModelSelection';

const cx = classNames.bind(styles);

/**
 * 编辑智能体
 */
const EditAgent: React.FC = () => {
  const params = useParams();
  const location = useLocation();

  // 系统/用户提示词组件引用
  const systemUserTipsWordRef = useRef<SystemUserTipsWordRef>(null);
  const fileTreePanelRef = useRef<FileTreeViewRef>(null);
  const spaceId = Number(params.spaceId);
  const agentId = Number(params.agentId);
  const currentAgentIdRef = useRef(agentId);
  currentAgentIdRef.current = agentId;
  const [open, setOpen] = useState<boolean>(false);
  const [openEditAgent, setOpenEditAgent] = useState<boolean>(false);
  const [openAgentModel, setOpenAgentModel] = useState<boolean>(false);
  const { navigationStyle } = useUnifiedTheme();
  // 智能体配置信息
  const [agentConfigInfo, setAgentConfigInfo] = useState<AgentConfigInfo>();
  const [agentConfigError, setAgentConfigError] = useState<unknown>(null);
  const [promptVariables, setPromptVariables] = useState<PromptVariable[]>([]);
  const [promptTools, setPromptTools] = useState<AgentComponentInfo[]>([]);
  const agentFlowCanvasRef = useRef<AgentFlowCanvasRef>(null);
  const {
    cardList,
    showType,
    setShowType,
    setIsSuggest,
    conversationInfo,
    messageList,
    setChatSuggestList,
    setIsLoadingConversation,
    runQueryConversation,
    // 文件树显隐状态
    isFileTreeVisible,
    // 文件树是否固定（用户点击后固定）
    isFileTreePinned,
    setIsFileTreePinned,
    closePreviewView,
    // 文件树视图模式
    viewMode,
    fileTreeRefreshTrigger,
    previewFileContentRefreshTrigger,
    setPreviewFileId,
    setFileTreeSelfManaged,
    // 处理文件列表刷新事件
    handleRefreshFileList,
    // 是否立即刷新文件列表
    refreshFileListImmediately,
    openPreviewView,
    restartVncPod,
    restartAgent,
    ensureDesktopConnection,
    taskAgentSelectedFileId,
    setTaskAgentSelectedFileId,
    taskAgentSelectTrigger,
    setIsLoadingOtherInterface,
  } = useModel('conversationInfo');
  const { setTitle } = useModel('tenantConfigInfo');
  const { agentComponentList } = useModel('spaceAgent');

  const [agentStatistics, setAgentStatistics] = useState<
    AnalyzeStatisticsItem[]
  >([]);
  // 打开分析弹窗
  const [openAnalyze, setOpenAnalyze] = useState<boolean>(false);
  // 打开创建临时会话弹窗
  const [openTempChat, setOpenTempChat] = useState<boolean>(false);
  // 顶部分段菜单选中项
  const [headerTab, setHeaderTab] = useState<AgentHeaderTabKey>('arrange');
  /** 是否允许拉取 Git status（版本管控 API 保存成功后再开启，避免乐观更新误请求） */
  const [gitStatusEnabled, setGitStatusEnabled] = useState(false);

  // 获取 chat model 中的页面预览状态
  const { pagePreviewData, hidePagePreview, showPagePreview } =
    useModel('chat');

  // 原始模型列表
  const [originalModelConfigList, setOriginalModelConfigList] = useState<
    ModelConfigInfo[]
  >([]);

  // 获取智能体配置信息是否加载中
  const [loadingAgentConfigInfo, setLoadingAgentConfigInfo] =
    useState<boolean>(true);

  // 当前选中的电脑ID（用于通用型智能体切换电脑时，保存当前选中的电脑ID）
  const [currentSelectedComputerId, setCurrentSelectedComputerId] =
    useState<string>('');

  // 是否隐藏返回箭头
  const [hideBack, setHideBack] = useState<boolean>(false);

  // 单栏风格（style3）下内容区（section）最小宽度：横向滚动收敛在
  // AgentHeader 之下的滚动层内（顶栏不随滚）；经典风格下为空（走 html 最小宽度）
  const [style3MinWidth, setStyle3MinWidth] = useState<string>();

  // 查询可使用模型列表接口
  const runMode = async (params: ModelListParams) => {
    const result = await apiModelList(params);
    setOriginalModelConfigList(result?.data || []);
  };

  // 最终选中的电脑ID
  const finalSelectedComputerId = useMemo(() => {
    return (
      currentSelectedComputerId ||
      conversationInfo?.agent?.sandboxId ||
      conversationInfo?.sandboxServerId
    );
  }, [currentSelectedComputerId, conversationInfo]);

  // 是否为 AgentFlow（通用型智能体的 Flow 子类型）。AgentFlow 与 TaskAgent 的唯一差异是
  // 用「工作流画布」替代「工具下的工作流」，其余完全一致。所有 Flow 专属分支统一用此标志。
  const isFlowAgent = agentConfigInfo?.subType === AgentSubTypeEnum.Flow;
  // AgentFlow 画布所需的工作流 ID：优先取 workflowId，回退到组件列表中 Workflow 组件的 targetId
  const agentFlowWorkflowId = useMemo(() => {
    // if (agentConfigInfo?.workflowId) return agentConfigInfo.workflowId;
    const wfComponent = agentConfigInfo?.agentComponentConfigList?.find(
      (c) => c.type === AgentComponentTypeEnum.Workflow,
    );
    return wfComponent?.targetId;
  }, [agentConfigInfo]);

  useEffect(() => {
    // 查询可使用模型列表接口
    runMode({
      spaceId: spaceId,
      modelType: ModelTypeEnum.Chat,
    });
  }, [spaceId]);

  // 查询智能体配置信息
  const { run } = useRequest(apiAgentConfigInfo, {
    manual: true,
    debounceWait: 300,
    onSuccess: (result: RequestResponse<AgentConfigInfo>) => {
      setLoadingAgentConfigInfo(false);
      setAgentConfigError(null);
      setAgentConfigInfo(result?.data);
    },
    onError: (error) => {
      setAgentConfigError(error);
      setLoadingAgentConfigInfo(false);
    },
  });

  useEffect(() => {
    setIsLoadingOtherInterface(loadingAgentConfigInfo);
  }, [loadingAgentConfigInfo]);

  // 查询智能体配置信息
  const { run: runUpdateAgent } = useRequest(apiAgentConfigInfo, {
    manual: true,
    debounceWait: 300,
    onSuccess: (result: RequestResponse<AgentConfigInfo>) => {
      const { data } = result;
      const _agentConfigInfo = {
        ...agentConfigInfo,
        pageHomeIndex: data?.pageHomeIndex,
      } as AgentConfigInfo;

      setAgentConfigInfo(_agentConfigInfo);
    },
  });

  useEffect(() => {
    const _variablesInfo = agentComponentList?.find(
      (item: AgentComponentInfo) =>
        item.type === AgentComponentTypeEnum.Variable,
    );
    setPromptVariables(
      transformToPromptVariables(_variablesInfo?.bindConfig?.variables || []),
    );
    setPromptTools(
      agentComponentList
        ?.filter(
          (item: AgentComponentInfo) =>
            item.type === AgentComponentTypeEnum.Plugin ||
            item.type === AgentComponentTypeEnum.Workflow ||
            item.type === AgentComponentTypeEnum.MCP ||
            item.type === AgentComponentTypeEnum.Skill ||
            item.type === AgentComponentTypeEnum.SubAgent,
        )
        ?.map((item: AgentComponentInfo) => ({
          ...item,
          id: item.targetId || 0,
        })) || [],
    );
  }, [agentComponentList]);

  // 处理变量列表变化，同步到 promptVariables
  const handleVariablesChange = useCallback(
    (variables: BindConfigWithSub[]) => {
      setPromptVariables((prev) => {
        const systemVariables = prev.filter((item) => item.systemVariable);
        return [
          ...systemVariables,
          ...transformToPromptVariables(variables || []),
        ];
      });
    },
    [],
  );

  // 记忆区变量弹窗确认后，AgentFlow 重新拉取关联工作流
  const handleMemoryVariablesConfirmed = useCallback(() => {
    if (isFlowAgent) {
      void agentFlowCanvasRef.current?.refreshWorkflow();
    }
  }, [isFlowAgent]);

  // 处理工具列表变化，同步到 promptTools
  const handleToolsChange = useCallback(
    (_agentComponentList: AgentComponentInfo[]) => {
      setPromptTools(
        _agentComponentList
          ?.filter(
            (item: AgentComponentInfo) =>
              item.type === AgentComponentTypeEnum.Plugin ||
              item.type === AgentComponentTypeEnum.Workflow ||
              item.type === AgentComponentTypeEnum.MCP ||
              item.type === AgentComponentTypeEnum.Skill ||
              item.type === AgentComponentTypeEnum.SubAgent,
          )
          ?.map((item: AgentComponentInfo) => ({
            ...item,
            id: item.targetId || 0,
          })) || [],
      );
    },
    [],
  );

  const { runAsync: runUpdate } = useRequest(apiAgentConfigUpdate, {
    manual: true,
    debounceWait: 600,
  });

  useEffect(() => {
    setAgentConfigError(null);
    setLoadingAgentConfigInfo(true);
    run(agentId);
    // 设置页面title
    setTitle();
  }, [agentId]);

  useEffect(() => {
    addBaseTarget();

    const _hideBack = new URLSearchParams(location.search)?.get('hideBack');
    const _hideBackValue = _hideBack ? Boolean(_hideBack) : false;

    setHideBack(_hideBackValue);
  }, [location]);

  // 确认编辑智能体
  const handlerConfirmEditAgent = (info: AgentBaseInfo) => {
    const _agentConfigInfo = {
      ...agentConfigInfo,
      ...info,
    } as AgentConfigInfo;
    setAgentConfigInfo(_agentConfigInfo);
    setOpenEditAgent(false);
  };

  /**
   * 更新智能体绑定模型
   * @param targetId: 会话模型ID
   * @param name: 会话模型名称
   * @param config: 模型配置信息
   */
  const handleSetModel = async (
    targetId: number | null,
    name: string,
    config: ComponentModelBindConfig,
  ) => {
    // 关闭弹窗
    setOpenAgentModel(false);
    // 更新智能体配置信息
    const _agentConfigInfo = cloneDeep(agentConfigInfo) as AgentConfigInfo;
    _agentConfigInfo.modelComponentConfig.bindConfig = config;
    _agentConfigInfo.modelComponentConfig.targetId = targetId;
    _agentConfigInfo.modelComponentConfig.name =
      name || _agentConfigInfo.modelComponentConfig.name;
    setAgentConfigInfo(_agentConfigInfo);
  };

  // 更新智能体配置信息
  const handleUpdateEventQuestions = (
    value: string | string[] | number | GuidQuestionDto[],
    attr: string,
  ) => {
    // 更新智能体配置信息
    const _agentConfigInfo = {
      ...agentConfigInfo,
      [attr]: value,
    } as AgentConfigInfo;

    setAgentConfigInfo(_agentConfigInfo);

    // 预置问题, 并且没有消息时，更新建议预置问题列表
    if (attr === 'guidQuestionDtos' && !messageList?.length) {
      const _suggestList = value as GuidQuestionDto[];
      // 过滤掉空值
      const list =
        _suggestList?.filter((item) => !!item.info)?.map((item) => item.info) ||
        [];
      setChatSuggestList(list);
    }

    // 返回更新后的智能体配置信息
    return _agentConfigInfo;
  };

  // 获取开发会话ID
  const devConversationId = agentConfigInfo?.devConversationId;
  useLocalFilesContext(
    devConversationId &&
      conversationInfo?.id === devConversationId &&
      finalSelectedComputerId
      ? {
          cId: devConversationId,
          sandboxId: String(finalSelectedComputerId),
          workspacePath: conversationInfo.fileWorkspacePath || undefined,
          projectId: conversationInfo.devTargetId,
          serviceType: conversationInfo.devTargetType,
          userId: conversationInfo.userId,
        }
      : null,
  );

  const terminalWsUrl = useTerminalWsUrl(devConversationId);

  /**
   * 本页自己按层拉文件树，不再走模型里的整树 file-list。
   * 离开页面时关掉，避免其它仍依赖整树的页面被跳过。
   */
  useEffect(() => {
    setFileTreeSelfManaged(true);
    return () => setFileTreeSelfManaged(false);
  }, [setFileTreeSelfManaged]);

  /** 文件树面板打开后才拉根目录；刷新信号也只在面板可见时处理 */
  const workspaceFilesEnabled = Boolean(devConversationId) && isFileTreeVisible;
  const workspaceFiles = useWorkspaceFileTreeSession({
    conversationId: devConversationId,
    enabled: workspaceFilesEnabled,
    fileTreeRefreshTrigger,
    refreshEnabled: workspaceFilesEnabled,
    taskAgentSelectedFileId,
    taskAgentSelectTrigger,
  });
  const workspaceTaskSelectedFileId = taskAgentSelectedFileId
    ? workspaceNodeId(workspaceRelativePath(taskAgentSelectedFileId))
    : '';
  const isAutoSelectDirectoryLoaded = useCallback(
    (fileId: string) => {
      const parentPath = parentDirectory(workspaceRelativePath(fileId));
      if (workspaceFiles.openingTaskResultRef.current?.parent === parentPath) {
        return false;
      }
      return workspaceFiles.loadedDirectoryPaths.has(parentPath);
    },
    [workspaceFiles.loadedDirectoryPaths, workspaceFiles.openingTaskResultRef],
  );

  /** 智能体配置初次加载后，同步 Git status 开关（不随乐观更新立即变化） */
  useEffect(() => {
    if (!agentConfigInfo) {
      setGitStatusEnabled(false);
      return;
    }
    setGitStatusEnabled(
      agentConfigInfo.type === AgentTypeEnum.TaskAgent &&
        isAgentVersionControlEnabled(agentConfigInfo.enableVersionControl),
    );
  }, [agentId, agentConfigInfo?.id]);
  /** 文件树预览区底部终端是否显示（含折叠态） */
  const [terminalConsoleVisible, setTerminalConsoleVisible] =
    useState<boolean>(false);
  /** 终端是否处于展开态（折叠时为 false，用于头部图标选中态） */
  const [isTerminalExpanded, setIsTerminalExpanded] = useState<boolean>(false);
  /** 终端首次渲染后保持挂载，避免 wss 反复重连 */
  const [hasTerminalConsoleRendered, setHasTerminalConsoleRendered] =
    useState<boolean>(false);
  /** 递增时通知终端从折叠恢复默认高度 */
  const [terminalExpandSignal, setTerminalExpandSignal] = useState(0);
  /** 递增时通知终端折叠 */
  const [terminalCollapseSignal, setTerminalCollapseSignal] = useState(0);

  // 更新智能体信息
  const handleChangeAgent = useCallback(
    async (
      value: string | string[] | number | GuidQuestionDto[],
      attr: string,
    ) => {
      // 获取当前配置信息
      const currentConfig = agentConfigInfo;

      // 如果配置信息还未加载，跳过处理
      if (!currentConfig) {
        console.log(
          '[EditAgent] Configuration not yet loaded, skipping update:',
          attr,
        );
        return;
      }

      // 检查值是否有实际变化，避免不必要的API调用
      const currentValue = currentConfig[attr as keyof AgentConfigInfo];

      // 对于字符串类型，进行深度比较
      if (typeof value === 'string' && typeof currentValue === 'string') {
        // 如果值相同（都为空字符串或值相等），不触发更新
        if (value === currentValue) {
          return;
        }
      }

      // 对于数组类型（如guidQuestionDtos），进行深度比较
      if (Array.isArray(value) && Array.isArray(currentValue)) {
        if (JSON.stringify(value) === JSON.stringify(currentValue)) {
          console.log(
            '[EditAgent] Array value unchanged, skipping API call:',
            attr,
          );
          return;
        }
      }

      // 对于布尔值，直接比较
      if (typeof value === 'boolean' && typeof currentValue === 'boolean') {
        if (value === currentValue) {
          console.log(
            '[EditAgent] Boolean value unchanged, skipping API call:',
            attr,
          );
          return;
        }
      }

      // 对于数字类型，直接比较
      if (typeof value === 'number' && typeof currentValue === 'number') {
        if (value === currentValue) {
          console.log(
            '[EditAgent] Number value unchanged, skipping API call:',
            attr,
          );
          return;
        }
      }

      // 关闭版本管控时立即禁用 Git status，避免乐观更新触发的重渲染误拉取
      if (attr === 'enableVersionControl') {
        const versionControlEnabled = value === DefaultSelectedEnum.Yes;
        if (!versionControlEnabled) {
          setGitStatusEnabled(false);
        }
      }

      // 更新智能体配置信息
      const _agentConfigInfo = handleUpdateEventQuestions(value, attr);
      // 用户问题建议
      if (attr === 'openSuggest') {
        setIsSuggest(value === OpenCloseEnum.Open);
      }
      // 打开扩展页面时，检查页面是否存在
      // 展开页面区在删除页面后重新添加没有后端接口没有返回添加的页面地址，需要前端手动刷新
      if (attr === 'expandPageArea') {
        runUpdateAgent(agentId);
      }

      // 如果执行的是隐藏远程桌面操作，并且当前是智能体电脑视图，则关闭智能体电脑视图
      if (
        attr === 'hideDesktop' &&
        value === HideDesktopEnum.Yes &&
        viewMode === 'desktop'
      ) {
        // 关闭智能体电脑视图
        closePreviewView();
      }

      const {
        id,
        name,
        description,
        icon,
        userPrompt,
        openSuggest,
        systemPrompt,
        suggestPrompt,
        openingChatMsg,
        openScheduledTask,
        openLongMemory,
        expandPageArea,
        guidQuestionDtos,
        hideDesktop,
        allowOtherModel,
        allowAtSkill,
        allowPrivateSandbox,
        enableAskQuestion,
        enableVersionControl,
        allowChooseMode,
      } = _agentConfigInfo;

      const params = {
        id,
        name,
        description,
        icon,
        systemPrompt,
        userPrompt,
        openSuggest,
        suggestPrompt,
        openingChatMsg,
        openScheduledTask,
        openLongMemory,
        expandPageArea,
        guidQuestionDtos,
        hideDesktop,
        allowOtherModel,
        allowAtSkill,
        allowPrivateSandbox,
        enableAskQuestion,
        enableVersionControl,
        allowChooseMode,
      } as AgentConfigUpdateParams;

      // 更新智能体信息
      try {
        await runUpdate(params);
      } catch (error) {
        // 全局请求层已提示失败；资源权限拒绝在页面展示对应状态，
        // 普通保存失败保留当前输入，且不执行保存成功的后续操作。
        if (
          currentAgentIdRef.current === id &&
          isPermissionDeniedError(error)
        ) {
          setAgentConfigError(error);
        }
        return;
      }

      // 保存成功后才更新时间，避免将失败的草稿标记为已保存。
      if (_agentConfigInfo.publishStatus === PublishStatusEnum.Published) {
        setAgentConfigInfo((prev) =>
          prev?.id === id ? { ...prev, modified: dayjs().toString() } : prev,
        );
      }

      // 版本管控开关保存成功后：刷新文件树；开启时由 enableGitStatus effect 拉取一次 Git status
      if (attr === 'enableVersionControl' && currentConfig.devConversationId) {
        const cId = currentConfig.devConversationId;
        const versionControlEnabled = value === DefaultSelectedEnum.Yes;
        await refreshFileListImmediately(cId);
        if (versionControlEnabled) {
          setGitStatusEnabled(
            currentConfig.type === AgentTypeEnum.TaskAgent &&
              versionControlEnabled,
          );
        }
      }

      // 获取消息列表长度
      const messageListLength = messageList?.length || 0;

      /**
       * 更新开场白预置问题列表, 当消息列表长度小于等于1时，更新开场白预置问题列表，
       * 如果消息长度等于1，此消息是由开场白内容由后端填充的，所以需要同步更新
       */
      if (
        (attr === 'openingChatMsg' && messageListLength <= 1) ||
        (attr === 'guidQuestionDtos' && messageListLength === 1)
      ) {
        if (agentConfigInfo) {
          const { devConversationId } = agentConfigInfo;
          setIsLoadingConversation(false);
          // 查询会话
          runQueryConversation(devConversationId);
        }
      }
    },
    [agentConfigInfo, viewMode, refreshFileListImmediately],
  );

  useEffect(() => {
    if (pagePreviewData) {
      setShowType(EditAgentShowType.Hide);
    }
  }, [pagePreviewData]);

  useEffect(() => {
    // 如果文件树可见，则关闭展示台
    if (isFileTreeVisible) {
      setShowType(EditAgentShowType.Hide);
    }
  }, [isFileTreeVisible]);

  // 发布智能体
  const handleConfirmPublish = () => {
    setOpen(false);
    // 同步发布时间和修改时间
    const time = dayjs().toString();
    // 更新智能体配置信息
    const _agentConfigInfo = {
      ...agentConfigInfo,
      publishDate: time,
      modified: time,
      publishStatus: PublishStatusEnum.Published,
    } as AgentConfigInfo;
    setAgentConfigInfo(_agentConfigInfo);
  };

  // 新建文件（空内容）、文件夹
  const handleCreateFileNode = async (
    fileNode: FileNode,
    newName: string,
  ): Promise<boolean> => {
    if (!devConversationId) {
      messageAntd.error(dict('PC.Pages.EditAgent.convIdNotFoundCreateFile'));
      return false;
    }

    const trimmedName = newName.trim();
    if (!trimmedName) {
      return false;
    }

    // 计算新文件的完整路径：父路径 + 新文件名
    const parentPath = fileNode.parentPath || '';
    const newPath = parentPath ? `${parentPath}/${trimmedName}` : trimmedName;

    const newFile: UpdateFileInfo = {
      localFile: fileNode.localFile,
      name: newPath,
      binary: false,
      sizeExceeded: false,
      contents: '',
      renameFrom: '',
      operation: 'create',
      isDir: fileNode.type === 'folder',
    };

    const updatedFilesList: UpdateFileInfo[] = [newFile];

    const newSkillInfo: IUpdateStaticFileParams = {
      cId: devConversationId,
      files: updatedFilesList,
    };

    const { code } = await apiUpdateStaticFile(newSkillInfo);
    if (code === SUCCESS_CODE && devConversationId) {
      await handleRefreshFileList(devConversationId);
    }

    return code === SUCCESS_CODE;
  };

  // 删除文件
  const handleDeleteFile = async (fileNode: FileNode): Promise<boolean> => {
    return new Promise((resolve) => {
      modalConfirm(
        dict('PC.Pages.EditAgent.deleteFileConfirmTitle'),
        fileNode.name,
        async () => {
          try {
            if (!devConversationId) {
              messageAntd.error(
                dict('PC.Pages.EditAgent.convIdNotFoundDeleteFile'),
              );
              resolve(false);
              return;
            }

            // 更新文件列表
            let updatedFilesList: UpdateFileInfo[] = [];
            if (fileNode.type === 'folder') {
              updatedFilesList = [
                {
                  contents: '',
                  name: fileNode.relativePath || fileNode.path || fileNode.id,
                  localFile: fileNode.localFile,
                  operation: 'delete', // 操作类型
                  isDir: true,
                },
              ];
            } else {
              // 分层列表的 fileId 带 workspace: 前缀，提交给接口时用相对路径 name
              const currentFile = workspaceFiles.files?.find(
                (item: StaticFileInfo) => item.fileId === fileNode.id,
              );
              if (!currentFile) {
                messageAntd.error(
                  dict('PC.Pages.EditAgent.fileNotFoundDelete'),
                );
                resolve(false);
                return;
              }

              updatedFilesList = [
                {
                  name: currentFile.name,
                  localFile: currentFile.localFile,
                  binary: currentFile.binary,
                  sizeExceeded: currentFile.sizeExceeded,
                  isDir: currentFile.isDir,
                  operation: 'delete',
                  contents: '',
                },
              ];
            }

            // 更新技能信息
            const newSkillInfo: IUpdateStaticFileParams = {
              cId: devConversationId,
              files: updatedFilesList,
            };
            const { code } = await apiUpdateStaticFile(newSkillInfo);
            if (code === SUCCESS_CODE) {
              handleRefreshFileList(devConversationId);
              messageAntd.success(dict('PC.Toast.Global.deletedSuccessfully'));
              resolve(true);
            } else {
              resolve(false);
            }
          } catch (error) {
            console.error('Failed to delete file:', error);
            resolve(false);
          }
        },
        () => {
          // 用户取消删除
          resolve(false);
        },
      );
    });
  };

  // 确认重命名文件
  const handleConfirmRenameFile = async (
    fileNode: FileNode,
    newName: string,
  ) => {
    if (!devConversationId) {
      messageAntd.error(dict('PC.Pages.EditAgent.convIdNotFoundRenameFile'));
      return false;
    }

    // 更新原始文件列表中的文件名（用于提交更新）
    const updatedFilesList = updateFilesListName(
      workspaceFiles.files || [],
      fileNode,
      newName,
    );

    // 更新技能信息，用于提交更新
    const newSkillInfo: IUpdateStaticFileParams = {
      cId: devConversationId,
      files: updatedFilesList as UpdateFileInfo[],
    };

    // 使用文件全量更新逻辑
    const { code } = await apiUpdateStaticFile(newSkillInfo);
    if (code === SUCCESS_CODE) {
      await handleRefreshFileList(devConversationId);
    }
    return code === SUCCESS_CODE;
  };

  // 保存文件
  const handleSaveFiles = async (
    data: {
      fileId: string;
      fileContent: string;
      originalFileContent: string;
    }[],
  ) => {
    if (!devConversationId) {
      messageAntd.error(dict('PC.Pages.EditAgent.convIdNotFoundSaveFile'));
      return false;
    }

    // 更新文件列表(只更新修改过的文件)
    const updatedFilesList = updateFilesListContent(
      workspaceFiles.files || [],
      data,
      'modify',
    );

    // 更新技能信息，用于提交更新
    const newSkillInfo: IUpdateStaticFileParams = {
      cId: devConversationId,
      files: updatedFilesList as UpdateFileInfo[],
    };

    // 使用文件全量更新逻辑
    const { code } = await apiUpdateStaticFile(newSkillInfo);
    return code === SUCCESS_CODE;
  };

  /**
   * 处理上传多个文件回调
   * @param files 文件列表
   * @param filePaths 文件路径列表
   * @returns Promise<void>
   */
  const handleUploadMultipleFiles = async (
    files: File[],
    filePaths: string[],
  ) => {
    if (!devConversationId) {
      messageAntd.error(dict('PC.Pages.EditAgent.convIdNotFoundUploadFile'));
      return;
    }

    // 检查文件大小是否超过最大上传文件大小
    const { isExceedLimitSize, maxFileSize } = checkFileSizeExceedLimit(
      files || [],
    );
    // 如果超过最大上传文件大小，则提示错误
    if (isExceedLimitSize) {
      messageAntd.error(
        dict('PC.Common.Global.uploadFileSizeExceed').replace(
          '{0}',
          String(maxFileSize),
        ),
      );
      return;
    }

    try {
      // 直接调用上传接口，使用文件名作为路径
      const { code } = await apiUploadFiles({
        files,
        cId: devConversationId,
        filePaths,
      });
      if (code === SUCCESS_CODE && devConversationId) {
        messageAntd.success(dict('PC.Pages.EditAgent.uploadSuccess'));
        // 上传成功后，重新查询文件树列表
        await handleRefreshFileList(devConversationId);
      }
    } catch (error) {
      console.error('Upload failed', error);
    }
  };

  // 导出项目
  const handleExportProject = async () => {
    // 检查项目ID是否有效
    if (!devConversationId) {
      messageAntd.warning(dict('PC.Pages.EditAgent.convIdNotFoundExport'));
      return;
    }

    await apiDownloadAllFiles(devConversationId, agentConfigInfo?.name);
  };

  // 设置统计信息
  const handleSetStatistics = (agentInfo: AgentConfigInfo) => {
    const {
      userCount = 0,
      convCount = 0,
      collectCount = 0,
      likeCount = 0,
    } = agentInfo?.agentStatistics || {};
    const analyzeList = [
      {
        label: dict('PC.Pages.EditAgent.statUserCount'),
        value: userCount,
      },
      {
        label: dict('PC.Pages.EditAgent.statConvCount'),
        value: convCount,
      },
      {
        label: dict('PC.Pages.EditAgent.statCollectCount'),
        value: collectCount,
      },
      {
        label: dict('PC.Pages.EditAgent.statLikeCount'),
        value: likeCount,
      },
    ];
    setAgentStatistics(analyzeList);
  };

  // 点击更多操作
  const handlerClickMore = (type: ApplicationMoreActionEnum) => {
    switch (type) {
      // 分析
      case ApplicationMoreActionEnum.Analyze:
        handleSetStatistics(agentConfigInfo as AgentConfigInfo);
        setOpenAnalyze(true);
        break;
      // 临时会话
      case ApplicationMoreActionEnum.Temporary_Session:
        setOpenTempChat(true);
        break;
      // 导出配置
      case ApplicationMoreActionEnum.Export_Config:
        modalConfirm(
          dict('PC.Pages.EditAgent.exportConfigTitle').replace(
            '{0}',
            agentConfigInfo?.name || '',
          ),
          dict('PC.Pages.EditAgent.exportConfigContent'),
          () => {
            exportConfigFile(
              agentConfigInfo?.id as number,
              AgentComponentTypeEnum.Agent,
            );
            return new Promise((resolve) => {
              setTimeout(resolve, 1000);
            });
          },
        );
        break;
      // 日志
      case ApplicationMoreActionEnum.Log:
        history.push(
          `/space/${spaceId}/library-log?targetType=${
            AgentComponentTypeEnum.Agent
          }&targetId=${agentConfigInfo?.id ?? ''}`,
        );
        break;
    }
  };

  // 打开预览页面回调方法
  const handleOpenPreview = useCallback(() => {
    // 隐藏文件预览
    closePreviewView();

    // 判断是否默认展示页面首页
    if (
      agentConfigInfo &&
      agentConfigInfo?.expandPageArea &&
      agentConfigInfo?.pageHomeIndex
    ) {
      // 自动触发预览
      showPagePreview({
        uri: agentConfigInfo?.pageHomeIndex,
        params: {},
      });
    } else {
      showPagePreview(null);
    }
  }, [
    agentConfigInfo?.expandPageArea,
    agentConfigInfo?.pageHomeIndex,
    showPagePreview,
  ]);

  /** 读取右侧文件树面板当前选中的文件 ID */
  const getSelectedPreviewFileId = useCallback(
    () => fileTreePanelRef.current?.selectedFileId ?? '',
    [],
  );

  /** 打开 / 切换文件树底部终端 */
  const handleOpenTerminalPanel = useCallback(() => {
    if (!devConversationId) {
      messageAntd.warning(
        dict('PC.Pages.PreviewAndDebug.convIdNotFoundFilePreview'),
      );
      return;
    }
    showPagePreview(null);
    openPreviewView(devConversationId);
    setHasTerminalConsoleRendered(true);

    if (!terminalConsoleVisible) {
      setTerminalConsoleVisible(true);
      setIsTerminalExpanded(true);
      setTerminalCollapseSignal(0);
      setTerminalExpandSignal((n) => n + 1);
      return;
    }

    if (!isTerminalExpanded) {
      setIsTerminalExpanded(true);
      setTerminalCollapseSignal(0);
      setTerminalExpandSignal((n) => n + 1);
      return;
    }

    setTerminalConsoleVisible(false);
    setIsTerminalExpanded(false);
  }, [
    devConversationId,
    isTerminalExpanded,
    openPreviewView,
    showPagePreview,
    terminalConsoleVisible,
  ]);

  /** 折叠底部终端（保留头部，文件预览图标可接管选中态） */
  const handleCollapseTerminalPanel = useCallback(() => {
    if (!terminalConsoleVisible) {
      return;
    }
    setIsTerminalExpanded(false);
    setTerminalCollapseSignal((n) => n + 1);
  }, [terminalConsoleVisible]);

  /** 关闭底部终端（切换智能体电脑等场景） */
  const handleCloseTerminalPanel = useCallback(() => {
    setTerminalConsoleVisible(false);
    setIsTerminalExpanded(false);
    setTerminalCollapseSignal(0);
    setTerminalExpandSignal(0);
  }, []);

  /** 关闭文件树预览面板时同步清除终端图标选中态 */
  const handleCloseFileTreeViewPanel = useCallback(() => {
    handleCloseTerminalPanel();
    closePreviewView();
  }, [closePreviewView, handleCloseTerminalPanel]);

  useEffect(() => {
    setTerminalConsoleVisible(false);
    setIsTerminalExpanded(false);
    setHasTerminalConsoleRendered(false);
    setTerminalExpandSignal(0);
    setTerminalCollapseSignal(0);
  }, [devConversationId]);

  useEffect(() => {
    handleOpenPreview();
  }, [handleOpenPreview]);

  /**
   * 关闭预览
   */
  const handleClosePreview = (type: EditAgentShowType) => {
    hidePagePreview();
    setShowType(type);
    // 关闭文件树
    closePreviewView();
  };

  useEffect(() => {
    /**
     * 设置最小宽度
     */
    const pageContainerEl = document.getElementById('page-container-selector');
    // 单栏风格（style3）：不拓宽 html（否则窗口窄于阈值时出现窗口级全局
    // 滚动条）；横向滚动收敛在本页 section 外层滚动层（AgentHeader 顶栏
    // 不随滚），section 自带 style3MinWidth，窄窗口在内容区底部出横向
    // 滚动条而非被裁剪
    if (document.body.classList.contains('xagi-nav-style3')) {
      document.documentElement.style.minWidth = 'unset';
      // 与渲染处分栏 minWidth 一一对应：左栏（编排）+ 右栏（调试/预览）+ 第三栏（调试详情），
      // 保证横向滚动到最右时内容零裁剪
      const isTaskAgent = agentConfigInfo?.type === AgentTypeEnum.TaskAgent;
      const leftMinWidth = isTaskAgent ? 380 : 680;
      const isRightVisible =
        !agentConfigInfo?.hideChatArea || pagePreviewData || isFileTreeVisible;
      const rightMinWidth = isRightVisible
        ? pagePreviewData || isFileTreeVisible
          ? 1290
          : 530
        : 0;
      // 调试详情第三栏（ToggleWrap min-width 300）：不计时窄窗口下该栏被
      // section 的 overflow:hidden 裁掉且无任何滚动条可滚（与经典风格 1540 特例对齐）
      const debugDetailsMinWidth =
        showType === EditAgentShowType.Debug_Details ? 300 : 0;
      // 24px = section 左右 margin（@marginSm = 12px，styles/token.less）
      const columnsMinWidth =
        leftMinWidth + rightMinWidth + debugDetailsMinWidth + 24;
      // 订阅设置/订阅统计页签不渲染分栏，分栏最小宽不适用；订阅设置面板
      // 自带 min-width 580（右侧开关/取值控件不可裁），窄于 580+24 时以面板为准
      // 出横向滚动（NW-080 桌面客户端窄窗口右侧控件被裁）
      const isSubscriptionTab =
        headerTab === 'subscriptionSetting' ||
        headerTab === 'subscriptionStats';
      const subscriptionTabMinWidth = 580 + 24;
      setStyle3MinWidth(
        `${Math.max(
          columnsMinWidth,
          isSubscriptionTab ? subscriptionTabMinWidth : 0,
        )}px`,
      );
      return () => {
        document.documentElement.style.minWidth = '1200px';
        pageContainerEl?.style.removeProperty('overflow-x');
        setStyle3MinWidth(undefined);
      };
    }
    pageContainerEl?.style.removeProperty('overflow-x');
    // 通用型智能体才会存在文件树，当文件树可见、扩展页面可见时，设置最小宽度为1750px
    if (isFileTreeVisible || pagePreviewData) {
      document.documentElement.style.minWidth = '1750px';
    } else {
      // 设置最小宽度-调试详情
      if (showType === EditAgentShowType.Debug_Details) {
        document.documentElement.style.minWidth = '1540px';
      } else {
        document.documentElement.style.minWidth = '1240px';
      }
    }

    return () => {
      document.documentElement.style.minWidth = '1200px';
    };
  }, [
    agentConfigInfo?.type,
    agentConfigInfo?.hideChatArea,
    headerTab,
    pagePreviewData,
    isFileTreeVisible,
    showType,
  ]);

  /**
   * 加载中
   */
  if (loadingAgentConfigInfo) {
    return (
      <div
        className={cx(
          'h-full',
          'flex',
          'flex-1',
          'items-center',
          'justify-center',
        )}
      >
        <Loading />
      </div>
    );
  }

  if (agentConfigError || !agentConfigInfo) {
    return <AppPageState error={agentConfigError} />;
  }

  return (
    <div className={cx(styles.container, 'h-full', 'flex', 'flex-col')}>
      <AgentHeader
        hideBack={hideBack}
        agentConfigInfo={agentConfigInfo}
        onToggleShowStand={() =>
          handleClosePreview(EditAgentShowType.Show_Stand)
        }
        onToggleVersionHistory={() =>
          handleClosePreview(EditAgentShowType.Version_History)
        }
        // 点击编辑智能体按钮，打开弹窗
        onEditAgent={() => setOpenEditAgent(true)}
        // 点击发布按钮，打开发布智能体弹窗
        onPublish={() => setOpen(true)}
        onOtherAction={handlerClickMore}
        activeTab={headerTab}
        onTabChange={setHeaderTab}
      />
      {/*单栏窄窗口：横向滚动收敛层——仅内容（面板区）横滚，顶部 AgentHeader 不动*/}
      <div className={cx('flex-1', 'flex', styles['section-scroll'])}>
        <section
          className={cx(
            'flex',
            'flex-1',
            styles.section,
            `xagi-nav-${navigationStyle}`,
          )}
          style={style3MinWidth ? { minWidth: style3MinWidth } : undefined}
        >
          {headerTab === 'subscriptionSetting' ? (
            <SubscriptionSetting
              agentId={agentId}
              spaceId={spaceId}
              visible={true}
            />
          ) : headerTab === 'subscriptionStats' ? (
            <SubscriptionStats agentId={agentId} visible={true} />
          ) : (
            <>
              {/*编排*/}
              <div
                className={cx(
                  'radius-6',
                  'flex',
                  'flex-col',
                  styles['edit-info'],
                  {
                    [styles['chat-bot-edit-info']]:
                      agentConfigInfo?.type === AgentTypeEnum.TaskAgent,
                  },
                )}
              >
                {/*编排title*/}
                <ArrangeTitle
                  originalModelConfigList={originalModelConfigList}
                  agentConfigInfo={agentConfigInfo}
                  icon={agentConfigInfo?.modelComponentConfig?.icon}
                  modelName={agentConfigInfo?.modelComponentConfig?.name}
                  onClick={() => setOpenAgentModel(true)}
                  onModelChange={async (modelId, name) => {
                    if (!agentConfigInfo) return;
                    try {
                      const modelComponentConfig =
                        await updateAgentModelSelection(
                          agentConfigInfo,
                          modelId,
                          name,
                          originalModelConfigList.find(
                            (item) => item.id === modelId,
                          ),
                        );
                      if (!modelComponentConfig) {
                        messageAntd.error(
                          dict(
                            'PC.Pages.EditAgent.ArrangeTitle.modelComponentMissing',
                          ),
                        );
                        return;
                      }
                      setAgentConfigInfo((current) =>
                        current?.id === agentConfigInfo.id
                          ? { ...current, modelComponentConfig }
                          : current,
                      );
                    } catch {
                      // 请求层已展示错误，避免事件 Promise 泄漏未处理的拒绝。
                    }
                  }}
                />
                <div
                  className={cx(
                    'flex-1',
                    'flex',
                    'overflow-y',
                    styles['edit-content'],
                  )}
                >
                  {/* 问答型智能体、应用页面 */}
                  {agentConfigInfo?.type !== AgentTypeEnum.TaskAgent && (
                    // 系统提示词/用户提示词
                    <SystemUserTipsWord
                      ref={systemUserTipsWordRef}
                      agentConfigInfo={agentConfigInfo}
                      valueUser={agentConfigInfo?.userPrompt}
                      valueSystem={agentConfigInfo?.systemPrompt}
                      onChangeUser={(value) =>
                        handleChangeAgent(value, 'userPrompt')
                      }
                      onChangeSystem={(value) =>
                        handleChangeAgent(value, 'systemPrompt')
                      }
                      onReplace={(value) =>
                        handleChangeAgent(value!, 'systemPrompt')
                      }
                      variables={promptVariables}
                      skills={promptTools}
                    />
                  )}

                  {/*配置区域*/}
                  <AgentArrangeConfig
                    extraComponent={
                      agentConfigInfo?.type === AgentTypeEnum.TaskAgent && (
                        <>
                          {/* AgentFlow 画布（自带全屏）：位于系统提示词之前，与提示词同处编排流 */}
                          {isFlowAgent && agentFlowWorkflowId && (
                            <AgentFlowCanvas
                              ref={agentFlowCanvasRef}
                              workflowId={agentFlowWorkflowId}
                              spaceId={spaceId}
                            />
                          )}
                          <SystemUserTipsWord
                            className={cx(styles['prompt-wrapper'], 'w-full')}
                            ref={systemUserTipsWordRef}
                            agentConfigInfo={agentConfigInfo}
                            valueUser={agentConfigInfo?.userPrompt}
                            valueSystem={agentConfigInfo?.systemPrompt}
                            onChangeUser={(value) =>
                              handleChangeAgent(value, 'userPrompt')
                            }
                            onChangeSystem={(value) =>
                              handleChangeAgent(value, 'systemPrompt')
                            }
                            onReplace={(value) =>
                              handleChangeAgent(value!, 'systemPrompt')
                            }
                            variables={promptVariables}
                            skills={promptTools}
                          />
                        </>
                      )
                    }
                    agentId={agentId}
                    agentConfigInfo={agentConfigInfo}
                    onChangeAgent={handleChangeAgent}
                    onVariablesChange={handleVariablesChange}
                    onMemoryVariablesConfirmed={handleMemoryVariablesConfirmed}
                    onToolsChange={handleToolsChange}
                  />
                </div>
              </div>

              {(!agentConfigInfo?.hideChatArea ||
                pagePreviewData ||
                isFileTreeVisible) && (
                <div
                  style={{
                    flex: pagePreviewData || isFileTreeVisible ? '9 1' : '4 1',
                    minWidth:
                      pagePreviewData || isFileTreeVisible ? '1290px' : '530px',
                  }}
                >
                  {/*预览与调试和预览页面*/}
                  <ResizableSplit
                    resetTrigger={
                      pagePreviewData || isFileTreeVisible
                        ? 'visible'
                        : 'hidden'
                    }
                    minRightWidth={530}
                    defaultLeftWidth={33}
                    left={
                      agentConfigInfo?.hideChatArea ? null : (
                        // 预览与调试
                        <PreviewAndDebug
                          agentConfigInfo={agentConfigInfo}
                          agentId={agentId}
                          onPressDebug={() =>
                            handleClosePreview(EditAgentShowType.Debug_Details)
                          }
                          onAgentConfigInfo={setAgentConfigInfo}
                          onOpenPreview={handleOpenPreview}
                          onOpenTerminalPanel={handleOpenTerminalPanel}
                          onCloseTerminalPanel={handleCloseTerminalPanel}
                          onCollapseTerminalPanel={handleCollapseTerminalPanel}
                          isTerminalActive={
                            isTerminalExpanded && viewMode === 'preview'
                          }
                          onChangeSelectedComputerId={
                            setCurrentSelectedComputerId
                          }
                          getSelectedPreviewFileId={getSelectedPreviewFileId}
                        />
                      )
                    }
                    right={
                      // 页面预览可见时，显示页面预览
                      pagePreviewData && !isFileTreeVisible ? (
                        <PagePreviewIframe
                          pagePreviewData={pagePreviewData}
                          showHeader={true}
                          onClose={hidePagePreview}
                          showCloseButton={!agentConfigInfo?.hideChatArea}
                          titleClassName={cx(styles['title-style'])}
                        />
                      ) : (
                        isFileTreeVisible && // 文件树侧边栏 - 只在文件树可见时显示
                        devConversationId && (
                          <div
                            className={cx(
                              styles['file-tree-sidebar'],
                              'flex',
                              'w-full',
                            )}
                          >
                            {/*文件树侧边栏 - 只在文件树可见时显示 */}
                            <FileTreeViewPanel
                              ref={fileTreePanelRef}
                              taskAgentSelectedFileId={
                                workspaceTaskSelectedFileId
                              }
                              clearTaskAgentSelectedFileId={() =>
                                setTaskAgentSelectedFileId('')
                              }
                              taskAgentSelectTrigger={taskAgentSelectTrigger}
                              fileTreeRefreshTrigger={fileTreeRefreshTrigger}
                              previewFileContentRefreshTrigger={
                                previewFileContentRefreshTrigger
                              }
                              onPreviewFileIdChange={setPreviewFileId}
                              originalFiles={workspaceFiles.files}
                              fileTreeDataLoading={workspaceFiles.loading}
                              onOpenDirectory={workspaceFiles.onOpenDirectory}
                              loadedFolderIds={workspaceFiles.loadedFolderIds}
                              loadingFolderIds={workspaceFiles.loadingFolderIds}
                              onLoadDirectory={workspaceFiles.onLoadDirectory}
                              remoteFileSearch={workspaceFiles.remoteFileSearch}
                              onEnsureFallbackDirectory={
                                workspaceFiles.ensureFallbackDirectory
                              }
                              selectFileRef={workspaceFiles.selectFileRef}
                              isAutoSelectDirectoryLoaded={
                                isAutoSelectDirectoryLoaded
                              }
                              targetId={devConversationId.toString()}
                              viewMode={viewMode}
                              readOnly={false}
                              // 导出项目
                              onExportProject={handleExportProject}
                              // 上传文件
                              onUploadFiles={handleUploadMultipleFiles}
                              // 重命名文件
                              onRenameFile={handleConfirmRenameFile}
                              // 新建文件、文件夹
                              onCreateFileNode={handleCreateFileNode}
                              // 删除文件
                              onDeleteFile={handleDeleteFile}
                              // 保存文件
                              onSaveFiles={handleSaveFiles}
                              // 用户选择的智能体电脑ID
                              agentSandboxId={finalSelectedComputerId}
                              // 用户选择的智能体电脑名称
                              agentSandboxName={''}
                              // 重启容器
                              onRestartServer={() =>
                                restartVncPod(
                                  devConversationId,
                                  finalSelectedComputerId,
                                )
                              }
                              // 重启智能体
                              onRestartAgent={() =>
                                restartAgent(devConversationId)
                              }
                              // VNC 重连前回调：应先 ensurePod 并恢复 keepalive 轮询
                              onReconnect={() =>
                                ensureDesktopConnection(devConversationId)
                              }
                              // 关闭整个面板
                              onClose={handleCloseFileTreeViewPanel}
                              // 文件树是否固定（用户点击后固定）
                              isFileTreePinned={isFileTreePinned}
                              // 文件树固定状态变化回调
                              onFileTreePinnedChange={setIsFileTreePinned}
                              isCanDeleteSkillFile={true}
                              // 刷新文件树回调
                              onRefreshFileTree={() =>
                                refreshFileListImmediately(devConversationId)
                              }
                              // 刷新后目标文件不存在时，清除会话内待选文件，避免空树死循环
                              onSelectedFileMissing={() => {
                                setTaskAgentSelectedFileId('');
                              }}
                              // VNC 空闲检测配置（仅通用型智能体启用）
                              idleDetection={{
                                enabled:
                                  agentConfigInfo?.type ===
                                  AgentTypeEnum.TaskAgent,
                                onIdleTimeout: () =>
                                  openPreviewView(devConversationId),
                              }}
                              hideDesktop={agentConfigInfo?.hideDesktop}
                              // 静态资源文件基础路径
                              staticFileBasePath={`/api/computer/static/${devConversationId}`}
                              gitSourceControl={{
                                workspace: {
                                  workspaceType: 'taskAgent',
                                  cid: devConversationId,
                                },
                              }}
                              enableVersionControl={
                                agentConfigInfo?.enableVersionControl
                              }
                              enableGitStatus={
                                agentConfigInfo?.type ===
                                  AgentTypeEnum.TaskAgent && gitStatusEnabled
                              }
                              bottomContent={
                                hasTerminalConsoleRendered ? (
                                  <ConversationBottomConsole
                                    // 在EditAgent中，conversationId 为 devConversationId
                                    conversationId={
                                      finalSelectedComputerId === '-1'
                                        ? devConversationId
                                        : undefined
                                    }
                                    visible={terminalConsoleVisible}
                                    terminalSignal={terminalExpandSignal}
                                    collapseSignal={terminalCollapseSignal}
                                    wsUrl={terminalWsUrl}
                                    wireProtocol={TTYD_TERMINAL_WIRE_PROTOCOL}
                                    wsSubprotocols={[
                                      ...TTYD_TERMINAL_WS_SUBPROTOCOLS,
                                    ]}
                                    defaultActiveTab="terminal"
                                    defaultLayoutMode="default"
                                    showLogsTab={false}
                                  />
                                ) : null
                              }
                            />
                          </div>
                        )
                      )
                    }
                  />
                </div>
              )}

              {/*调试详情（宽度收窄：默认 434 太占空间，压到 320）*/}
              <DebugDetails
                className={styles['debug-details-panel']}
                visible={showType === EditAgentShowType.Debug_Details}
                onClose={() => setShowType(EditAgentShowType.Hide)}
              />
              {/*展示台*/}
              <ShowStand
                cardList={cardList}
                visible={showType === EditAgentShowType.Show_Stand}
                onClose={() => setShowType(EditAgentShowType.Hide)}
              />
              {/*版本历史*/}
              <VersionHistory
                targetId={agentId}
                targetName={agentConfigInfo?.name}
                targetType={AgentComponentTypeEnum.Agent}
                permissions={agentConfigInfo?.permissions || []}
                visible={showType === EditAgentShowType.Version_History}
                onClose={() => setShowType(EditAgentShowType.Hide)}
              />
            </>
          )}
        </section>
      </div>
      {/*发布智能体弹窗*/}
      <PublishComponentModal
        targetId={agentId}
        open={open}
        spaceId={spaceId}
        category={agentConfigInfo?.category}
        // 取消发布
        onCancel={() => setOpen(false)}
        onConfirm={handleConfirmPublish}
      />
      {/*编辑智能体弹窗*/}
      <CreateAgent
        type={agentConfigInfo?.type as AgentTypeEnum}
        spaceId={spaceId}
        mode={CreateUpdateModeEnum.Update}
        agentConfigInfo={agentConfigInfo}
        open={openEditAgent}
        onCancel={() => setOpenEditAgent(false)}
        onConfirmUpdate={handlerConfirmEditAgent}
      />
      {/*智能体模型设置*/}
      <AgentModelSetting
        originalModelConfigList={originalModelConfigList}
        spaceId={spaceId}
        agentConfigInfo={agentConfigInfo}
        modelComponentConfig={
          agentConfigInfo?.modelComponentConfig as AgentComponentInfo
        }
        open={openAgentModel}
        devConversationId={agentConfigInfo?.devConversationId}
        onCancel={handleSetModel}
      />
      {/*分析统计弹窗*/}
      <AnalyzeStatistics
        open={openAnalyze}
        onCancel={() => setOpenAnalyze(false)}
        title={dict('PC.Pages.EditAgent.agentOverview')}
        list={agentStatistics}
      />
      {/* 临时会话弹窗 */}
      <CreateTempChatModal
        agentId={agentConfigInfo?.id}
        open={openTempChat}
        name={agentConfigInfo?.name}
        onCancel={() => setOpenTempChat(false)}
      />
    </div>
  );
};

export default EditAgent;
