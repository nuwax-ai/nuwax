# 伙伴微应用重新挂载验证

用户日志显示，伙伴微应用在登录会话失效并重新建立后出现 `bootstrap` 慢加载；刷新页面后下一次挂载成功。日志未包含导致当次初始化等待的完整浏览器上下文。

在隔离 Electron 窗口中，使用本地伙伴构建产物及 qiankun，依次执行首次挂载、卸载、换容器后再次挂载。原配置下第二次在 `BOOTSTRAPPING` 等待超过 8 秒；启用按应用名缓存生命周期后，第二次进入 `MOUNTED`。测试未连接真实业务账号，不能代替实际登录、消息收发与音视频验收。

在本 PR 基线上执行：

```sh
npx vitest run src/layouts/MicroAppHost/background.test.tsx src/layouts/MicroAppHost/store.test.ts src/layouts/MicroAppHost/loadDiagnostics.test.ts micro-frontends/message/storeLifecycle.test.ts micro-frontends/message/socketRecovery.test.ts
```

结果：5 个测试文件、65 项通过，包括重新挂载时的身份隔离和连接清理。原始测试输出及隔离复现脚本保存在本机交接证据目录 `伙伴白屏-20261217-evidence`；其中的构建产物和测试环境不作为发布产物提交。

仍需在 Windows 实际客户端验证会话失效后重新登录、伙伴消息展示与收发、后台接收和通话。该修复针对换容器重挂时的生命周期注册等待；入口网络加载失败等其他原因仍需分别排查。
