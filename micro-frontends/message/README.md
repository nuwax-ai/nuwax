# 消息 main 的隔离适配层

业务来源为 `submodules/nuwax-im` 的固定 main 提交，构建目标为其中 `nuwax-im-web/`。原始子模块保持干净；构建在独立缓存应用 `adapter.patch` 与 `overlay/`，依赖继续使用 main 原始 lock。只构建前端，不修改后端模块。

资源入口为 `/micro-apps/message/index.html`，业务地址为 `/instant-message/*`，稳定菜单入口为 `/message-entry`。dev/build 均强制 `VITE_IM_AUTH_MODE=platform`，REST `/api/instant-message/*` 与 WS `/instant-message/ws` 使用同源 Cookie。

适配入口 `mount/update` 接收 `container/path/active/navigationRevision/host/onNavigate/onAuthExpired`。主站经乾坤 `props.host` 传递 navigate 能力；本目录的 `overlay/src/main.tsx` 与 `hostRuntime.ts` 负责生命周期接线，将其暴露为 `window.NuwaxHost`，卸载时按对象身份清理。加载/挂载/更新失败后方法已禁用并返回 false，全局可能暂留至卸载。

IM 原仓入口不改，业务只需可选调用 `window.NuwaxHost?.navigate(path, { replace })` 和本地类型声明，无需了解乾坤、跨工程 import 或安装 SDK，详见 [IM 同事接入文档](../../docs/im-host-navigation-integration.md)。旧 `onNavigate` 保留本应用范围限制。会话选择沿用 Zustand，宿主直达使用 main 已有的查询参数，不新增会话 pathname 协议。隐藏保留消息状态和 WebSocket；未显示时不能自动标已读。

若受信 preload 提供 `NuwaClawBridge.im.setNotificationEnabled`，桌面通知交给商业壳：IM 不创建 Browser Notification、不请求浏览器权限，原桌面通知开关仍保存 `nuwax-im.notify` 并同步壳；浏览器测试通知项在此模式隐藏。普通 Web 和没有此能力的旧宿主保留原逻辑。主站 `initClientShell` 在 IM 未打开时也恢复保存的开关，等待 `auth.getContext` 完成当前文档握手后同步；等待期间只保留最新偏好，卸载会丢弃迟到动作。

显式卸载释放 React/Query、独立 store/socket、已读心跳和重试定时器、缓存订阅与通过 window.\_\_im 注册的宿主事件订阅者，并关闭仍挂着的桌面通知及其旧会话回调。重挂创建新 store，晚到的旧探测与设备注册不能建连或写进新实例。此路径不调用业务 logout，不注销设备、不删除用户磁盘缓存。

连接适配沿用上游 15 秒握手超时（一直停在 CONNECTING 的连接也算）和 PONG 看门狗，关闭旧连接后以 1 ～ 30 秒指数退避加抖动重试。离线仅本地等待，恢复联网主动重连；回到可见页面时，若上次 PONG 已超过看门狗阈值则立即重连。IM_10503 / IM_90002 拒绝可重试，服务重启服从帧内 stopReconnect。卸载、明确认证/配额拒绝或被踢后清理恢复监听，网络事件不能复活旧会话。重连后补消息与未读总数。未挂载 IM 时，主站导航每 45 秒校准可见页面的未读数，临时失败退避重试；IM 已挂载时复用微应用的周期校准，商业客户端继续消费原生未读桥。

HTTP 请求与挂载代次绑定：真卸载立即使旧代次失效，旧普通请求或上传的晚到 401 仍抛原始错误，但不能清新凭据或向新 App 广播鉴权失效。隐藏保活不换代，当前请求的 401 与静默探测维持 main 原语义。

嵌入时输入监听和所有 antd 弹层限定消息根；antd 使用私有 prefix，静态 CSS 和动画经 PostCSS 限定范围；标题由宿主管理，启动骨架查询不能删除宿主同名节点。独立运行仍保留原登录/消息行为和标题能力。

`git apply --check` 绑定 main 内容；合同测试验证路由、隐藏、样式和真实 store 的晚到请求/重挂/定时器清理。生产构建、真实账号收发、协作和桌面通知需分别验收。

宿主经 `window.__im` 订阅自定义事件与未读总数，接线口径、WS OpCode 对照及客户端独立接入要点见 [IM 事件对照表](../../docs/im-event-reference.md)。

### 语音通话重挂回归

宿主挂载时先初始化通话订阅。卸载时只清理宿主通过 `window.__im` 注册的自定义事件回调。复用同一个模块时，通话和会议的内部监听只注册一次，清空它们会导致来电邀请仍响铃，但收不到停铃事件。

运行 `npx vitest run micro-frontends/message/storeLifecycle.test.ts -t 嵌入通话`。使用固定版本的消息源码和正式适配补丁，模拟卸载、重挂、收到邀请，再依次验证取消、拒绝、超时和其他设备接听。修复前取消后仍为 `incoming`，修复后四种状态均进入 `ended`，旧宿主回调不再触发。该测试模拟媒体设备与 RTC，安装包仍需双端通话验收。

### 后台启动失败的恢复

消息微应用挂载失败、首次平台身份探测返回暂不可用时，各自按 2 秒、5 秒、15 秒的间隔最多定时重试三次。离线时等待联网，重试耗尽后仍支持联网事件和手动重试。身份失效按原流程处理，退出登录或卸载会取消恢复任务。成功建连后的网络恢复由 ImSocket 负责，宿主不会为此重挂通话页面。

运行 `npx vitest run micro-frontends/message src/layouts/MicroAppHost` 验证初次失败、联网唤醒、重试上限、登出和重挂。断线时未投递的通话控制事件无法靠重连回放。

### 通话信令恢复与验收

- 先收到取消、拒绝（含忙线）、超时或其他端接听时，按挂载代次、账号、会话代次和 callId 记入有界去重集合，迟到的邀请不再响铃。缓存只在当前运行实例内有效。
- 消息重新连通、联网、页面恢复或重新可见，以及宿主从其他菜单切回消息时，对仍在响铃且已有消息 ID 的单聊查询 `meetingPublicApi.roomInfoSafe`。同一通话 1.5 秒内合并重复触发，查询失败后允许立即再查。若首查期间合并了联网、重连、宿主切回或页面实际恢复事件（隐藏后可见、失焦后聚焦、resume 或缓存页面恢复），首查失败、超时或返回非终态后，仅为仍在响铃的原会话补查一次（NW-620）。单次等待最多 5 秒，超时或卸载时通过 AbortSignal 取消 fetch，超时后的迟到结果不生效；底层请求释放前计入跨实例的并发上限 2。如果底层实现无视取消且两个请求永久挂起，后续查询须等至少一个释放。只有相同房间明确结束或取消（状态 2 或 3），且账号、会话、通话和阶段均未变化，才本地结束响铃。不会根据人数、房间不活跃或请求失败判断对方拒绝。房间查询无法还原仍在使用的房间中漏掉的具体信令。
- 应答、拒绝、忙线、取消和超时上报不阻塞 UI。离线最多等 5 秒，网络错误及 502、503、504 最多补发一次，复用原参数，重试启动有 5 秒时限。收到同通话新信令或会话变化后取消待重试操作。相同操作有确定性事件 ID，网关去重不保证服务端只执行一次。
- 控制台过滤 `[IM-CALL-RECOVERY]`，按 callId 关联信令、阶段、连接状态、房间核对和上报结果。新增日志不写用户、房间、凭据或请求正文。

2026-12-15 在 macOS 隔离 Electron 43.8.12 窗口加载适配后的通话 Store，以本机 WebSocket 注入模拟信令。最小化和隐藏 61 秒后均观察到 incoming → ended。另一次隐藏期间仅注入邀请，恢复显示后由本机模拟接口返回同房间状态 2，观察到 ended。该验证未覆盖系统锁屏、安装版托盘、线上网关和真人双端音视频。
