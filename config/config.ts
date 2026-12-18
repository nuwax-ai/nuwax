// 取消以下注释并确保已安装依赖
import CopyWebpackPlugin from 'copy-webpack-plugin';
import MonacoWebpackPlugin from 'monaco-editor-webpack-plugin';
import path from 'path';
import { defineConfig } from 'umi';
import { readPdfCharacterMaps } from '../scripts/pdf-character-maps';
import routes from '../src/routes';
import { getImEntryRedirect } from '../src/utils/imEntryRedirect';
import { getQrLoginEntryRedirect } from '../src/utils/qrLoginEntry';
import { getSpaceInviteEntryRedirect } from '../src/utils/spaceInvite';

export default defineConfig({
  // 优先从环境变量读取（需要创建 .env 文件）
  // publicPath: process.env.UMI_PUBLIC_PATH || '/',
  antd: {
    appConfig: {
      style: {
        height: '100%',
      },
    },
    configProvider: {
      direction: 'ltr',
      theme: {
        cssVar: {
          prefix: 'xagi',
        },
      },
    },
  },
  locale: {
    default: 'zh-CN',
    antd: true,
    baseSeparator: '-',
    baseNavigator: true,
  },
  layout: false,
  access: {},
  model: {},
  initialState: {
    loading: '@/components/business-component/AppStartup/Loading',
  },
  request: {},
  define: {
    'process.env.RELEASE0930_LICENSE_MOCK': '0',
    NUWAX_PDF_CMAPS: readPdfCharacterMaps(),
  },
  // 实例由 SidebarShell 的持久宿主管理；资源目录与 /repo 业务路由分开。
  qiankun: {
    master: {
      apps: [
        {
          name: 'nuwax-repo-web',
          entry: '/micro-apps/repo/index.html',
        },
        {
          name: 'nuwax-im-web',
          entry: '/micro-apps/message/index.html',
        },
      ],
      prefetch: false,
    },
  },
  // qiankun master 默认改为 root-master，主站布局继续使用既有根节点。
  mountElementId: 'root',
  routes,
  npmClient: 'pnpm',
  // 阻止浏览器自动请求 /favicon.ico，站点图标只使用租户配置。
  favicons: ['data:,'],
  // 排除不兼容模块联邦的包
  // mfsu: {
  //   exclude: ['jspdf', 'html2canvas'],
  // },
  mfsu: false,
  // 添加阿里云验证码脚本和双向跳转脚本
  headScripts: [
    {
      // 在外部脚本和应用加载前恢复配置图标，避免刷新时先显示默认图标。
      content: `
        (function () {
          try {
            var config = JSON.parse(localStorage.getItem('TENANT_CONFIG_INFO') || 'null');
            var link = document.querySelector('link[rel~="icon"]');
            if (link && config && config.faviconUrl) {
              link.href = config.faviconUrl;
            }
          } catch (error) {
            // 缓存不可用时保持无图标，等待租户配置接口。
          }
        })();
      `,
      type: 'text/javascript',
    },
    {
      // 注意：阿里云官方不提供带版本号的 SDK 地址，此 URL 为无版本滚动更新，
      // SDK 行为可能随阿里云发布随时变化（2026-08 曾因此发生登录验证码无法唤起故障，
      // 详见 docs/captcha-login-no-popup-report.md）。
      // 约束：唤起验证码必须用官方姿势——触发 button 参数指向元素的 click 事件，
      // 不得依赖实例方法 show()（非官方承诺，会静默失效）。
      src: 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js',
      type: 'text/javascript',
    },
    {
      content: `
        (function () {
				if (typeof window === 'undefined') {
					return;
				}

				// 开发模式检测 - 如果是开发环境则不执行跳转
				if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'development') {
					console.log('开发模式检测到，跳过双向跳转逻辑');
					return;
				}

				const { protocol, host, href, hash } = window.location;
				const { userAgent } = navigator;
				const isMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(userAgent);
				const baseUrl = protocol + '//' + host;
        // 手机邀请和旧 Web 登录回跳统一转换到 M 站，并携带原始邀请码。
        const inviteRedirect = (${getSpaceInviteEntryRedirect.toString()})(href, isMobile);
        if (inviteRedirect) { window.location.replace(inviteRedirect); return; }
        // 登录二维码的打开方统一使用 M 站确认；手机 Cookie 属于手机自己的账号。
        const qrLoginRedirect = (${getQrLoginEntryRedirect.toString()})(href);
        if (qrLoginRedirect) {
          if (qrLoginRedirect !== href) window.location.replace(qrLoginRedirect);
          return;
        }
        // IM 直达只搬原始 query。spaceId 换成群会话由 M 站承接页在登录后完成。
        const imEntryRedirect = (${getImEntryRedirect.toString()})(href, isMobile, userAgent);
        if (imEntryRedirect) { window.location.replace(imEntryRedirect); return; }
				const agentDetailPathMobile = '/pages/agent-detail/agent-detail'; //分包前的页面路径
				const chatTempPathMobile = '/pages/chat-temp/chat-temp'; //分包前的页面路径
				const newAgentDetailPathMobile = '/subpackages' + agentDetailPathMobile; //分包后的页面路径
				const newChatTempPathMobile = '/subpackages' + chatTempPathMobile; //分包后的页面路径

        // 应用详情页路径
        const appDetailsPathMobile = '/subpackages/pages/app-details/app-details';

				//兼容分包前的页面 先转为分包后的页面 然后跳转
				if (isMobile && href.includes('/m/#/pages/')) {
					let mHash = hash;
					if (hash.indexOf(agentDetailPathMobile) !== -1) {
						mHash = mHash.replace(agentDetailPathMobile, newAgentDetailPathMobile);
						window.location.replace(baseUrl + '/m/' + mHash);
						return;
					}
					if(hash.indexOf(chatTempPathMobile) !== -1) {
						mHash = mHash.replace(chatTempPathMobile, newChatTempPathMobile);
						window.location.replace(baseUrl + '/m/' + mHash);
						return;
					}
				}

				// PC 端访问 M 页面 => 跳转 PC
				if (!isMobile && href.includes('/m/')) {
					if (hash && hash.indexOf(agentDetailPathMobile) !== -1) {
						const matchId = hash.match(new RegExp('[?&]id=([^&#]+)'));
						const matchConversationId = hash.match(new RegExp('[?&]conversationId=([^&#]+)'));
						if (matchId && matchId[1]) {
							const agentId = matchId[1];
							// 若带 conversationId 则跳转到 PC 会话详情页，否则跳转到智能体详情页
							if (matchConversationId && matchConversationId[1]) {
								const conversationId = matchConversationId[1];
								window.location.replace(baseUrl + '/home/chat/' + conversationId + '/' + agentId);
							} else {
								window.location.replace(baseUrl + '/agent/' + agentId);
							}
							return;
						}
					}

          // 应用详情页路径
          if (hash && hash.indexOf(appDetailsPathMobile) !== -1) {
						const matchId = hash.match(new RegExp('[?&]id=([^&#]+)'));
						const matchConversationId = hash.match(new RegExp('[?&]conversationId=([^&#]+)'));
						if (matchId && matchId[1]) {
							const agentId = matchId[1];
							// 若带 conversationId 则跳转到 PC 应用会话详情页，否则跳转到应用智能体详情页
							if (matchConversationId && matchConversationId[1]) {
								const conversationId = matchConversationId[1];
								window.location.replace(baseUrl + '/app/chat/' + agentId + '/' + conversationId);
							} else {
								window.location.replace(baseUrl + '/app/' + agentId);
							}
							return;
						}
					}

					// 临时会话页面: PC 端访问 M 页面 => 跳转 PC
					if (hash && hash.indexOf(chatTempPathMobile) !== -1) {
						const matchChatTemp = hash.match(new RegExp('[?&]chatKey=([^&#]+)'));
						if (matchChatTemp && matchChatTemp[1]) {
							const chatKey = matchChatTemp[1];
							window.location.replace(baseUrl + '/chat-temp/' + chatKey);
							return;
						}
					}
					window.location.replace(baseUrl + '/');
					return;
				}

				// 移动端访问 PC 页面 => 跳转 M
				if (isMobile && !href.includes('/m/')) {
          // 智能体详情页
					const match = href.match(new RegExp('/agent/([^/?#]+)'));
					if (match) {
						const agentId = match[1];
						window.location.replace(baseUrl + '/m/#' + newAgentDetailPathMobile + '?id=' + agentId);
						return;
					}

          // 应用会话页 (这里必须要放在应用详情页匹配之前，否则会匹配到应用详情页)
          const matchAppChat = href.match(new RegExp('/app/chat/([^/]+)/([^/]+)'));
          if (matchAppChat) {
            const agentId = matchAppChat[1];
            const conversationId = matchAppChat[2];
            replaceUrl = baseUrl + '/m/#' + appDetailsPathMobile + '?id=' + agentId + '&conversationId=' + conversationId;
            window.location.replace(replaceUrl);
            return;
          }

          // 应用详情页
          const matchAppDetails = href.match(new RegExp('/app/([^/?#]+)'));
          if (matchAppDetails) {
            replaceUrl = baseUrl + '/m/#' + appDetailsPathMobile + '?id=' + matchAppDetails[1];

            // url 中携带 params 参数时，仅保留并追加 params 参数
            const hasParamsQuery = /[?&]params=/.test(href);
            if (hasParamsQuery) {
              const queryString = href.split('?')[1] || '';
              const paramsQuery = queryString
                .split('&')
                .find((queryItem) => queryItem.startsWith('params='));
              if (paramsQuery) {
                replaceUrl += '&' + paramsQuery;
              }
            }

            window.location.replace(replaceUrl);
            return;
          }

					// 临时会话页面: 移动端访问 PC 页面 => 跳转 M
					const matchChatTemp = href.match(new RegExp('/chat-temp/([^/?#]+)'));
					if (matchChatTemp) {
						const chatKey = matchChatTemp[1];
						window.location.replace(baseUrl + '/m/#' + newChatTempPathMobile + '?chatKey=' + chatKey);
						return;
					}

					// H5 会话详情链接: /home/chat/conversationId/agentId，在移动端打开时跳转到 M 端 agent-detail 并带 id、conversationId
					const matchHomeChat = href.match(new RegExp('home/chat/([^/]+)/([^/]+)'));
					if (matchHomeChat) {
						const conversationId = matchHomeChat[1];
						const agentId = matchHomeChat[2];
						window.location.replace(baseUrl + '/m/#' + newAgentDetailPathMobile + '?id=' + agentId + '&conversationId=' + conversationId);
						return;
					}

					window.location.replace(baseUrl + '/m/');
					return;
				}
			})();
      `,
      type: 'text/javascript',
    },
  ],
  // 添加在顶层配置中
  jsMinifier: 'esbuild',
  esbuildMinifyIIFE: true,
  jsMinifierOptions: {
    minify: true,
    target: ['es2020'],
    // 勿使用 format: 'iife'，会破坏 webpack 分包后 ES class 继承链（xterm 报 Super constructor null）
  },
  chainWebpack(config: any) {
    config.plugin('copy-monaco').use(CopyWebpackPlugin, [
      {
        patterns: [
          {
            from: path.join(
              path.dirname(require.resolve('monaco-editor/package.json')),
              'min/vs',
            ),
            to: 'vs', // 修改为直接复制到 vs 目录
            force: true,
          },
        ],
      },
    ]);

    // 复制并压缩 dev-monitor.js
    config.plugin('copy-dev-monitor').use(CopyWebpackPlugin, [
      {
        patterns: [
          {
            from: path.resolve(__dirname, '../public/sdk/dev-monitor.js'),
            to: 'sdk/dev-monitor.js',
            force: true,
            // 使用 transform 在复制时进行压缩
            transform: async (content: Buffer) => {
              const code = content.toString('utf-8');
              // 动态导入 esbuild 进行压缩
              const { transform } = await import('esbuild');
              const result = await transform(code, {
                minify: true,
                target: 'es2020',
                format: 'iife',
                // 保持代码为单行，移除注释和空白
                legalComments: 'none',
              });
              return Buffer.from(result.code, 'utf-8');
            },
          },
        ],
      },
    ]);

    // 复制并压缩 tailwind_design_mode.all.css
    config.plugin('copy-tailwind-css').use(CopyWebpackPlugin, [
      {
        patterns: [
          {
            from: path.resolve(
              __dirname,
              '../public/sdk/tailwind_design_mode.all.css',
            ),
            to: 'sdk/tailwind_design_mode.all.css',
            force: true,
            // 使用 transform 在复制时进行压缩
            transform: async (content: Buffer) => {
              const css = content.toString('utf-8');
              // 动态导入 clean-css 进行压缩
              const CleanCSS = (await import('clean-css')).default;
              const minifier = new CleanCSS({
                level: 2, // 启用所有优化级别
                format: false, // 不格式化输出
                returnPromise: false,
              });
              const result = minifier.minify(css);
              if (result.errors && result.errors.length > 0) {
                console.warn(
                  'CSS minification warnings:',
                  result.errors.join('\n'),
                );
              }
              // 确保返回压缩后的 CSS
              const minifiedCss = result.styles || css;
              return Buffer.from(minifiedCss, 'utf-8');
            },
          },
        ],
      },
    ]);

    // 保证所有 @xterm 依赖打入同一 vendor chunk，且共用同一份 ESM 入口
    // 必须为每个 addon 都指定 .mjs 入口，否则 CJS/ESM 混用会导致
    // "Super constructor null of X is not a constructor" 运行时错误
    const xtermAddons = [
      'addon-fit',
      'addon-attach',
      'addon-image',
      'addon-ligatures',
      'addon-search',
      'addon-serialize',
      'addon-unicode11',
      'addon-web-links',
      'addon-webgl',
    ];
    const xtermPackagePath = path.dirname(
      require.resolve('@xterm/xterm/package.json'),
    );
    config.resolve.alias.set(
      '@xterm/xterm',
      path.join(xtermPackagePath, 'lib/xterm.js'),
    );
    for (const addon of xtermAddons) {
      try {
        const addonPath = path.dirname(
          require.resolve(`@xterm/${addon}/package.json`),
        );
        config.resolve.alias.set(
          `@xterm/${addon}`,
          path.join(addonPath, `lib/${addon}.js`),
        );
      } catch {
        // addon 未安装则跳过
      }
    }

    // Umi 开发页只加载 umi.js；拆出初始依赖会让入口缺少 runtime/vendor 而白屏。
    // 生产 HTML 会自动注入完整产物，独立分包与缓存优化仅在构建时启用。
    if (process.env.NODE_ENV === 'production') {
      config.optimization.splitChunks({
        ...(config.optimization.get('splitChunks') || {}),
        cacheGroups: {
          ...((config.optimization.get('splitChunks') || {}).cacheGroups || {}),
          xtermVendor: {
            test: /[\\/]node_modules[\\/]@xterm[\\/]/,
            name: 'xterm-vendor',
            chunks: 'all',
            priority: 100,
            enforce: true,
          },
        },
      });

      // runtime（含全量 chunk 文件名映射）抽成独立单文件：任一异步 chunk 哈希
      // 变化不再连带入口 chunk 哈希变化，增量发版时未改动页面的缓存仍可命中。
      config.optimization.runtimeChunk('single');
    }

    config.plugin('monaco').use(MonacoWebpackPlugin, [
      {
        languages: [
          'javascript',
          'typescript',
          'json',
          'python',
          'html',
          'css',
          'scss',
          'less',
        ],
        publicPath: '/', // 修改为根路径
        filename: 'vs/[name].worker.js',
        features: [
          'accessibilityHelp',
          'bracketMatching',
          'clipboard',
          'find',
          'folding',
          'hover',
          'links',
          'suggest',
          'wordHighlighter',
        ],
      },
    ]);
  },
});
