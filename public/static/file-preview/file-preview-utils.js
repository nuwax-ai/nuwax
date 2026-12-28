/**
 * file-preview-utils.js
 * Pure utility methods: URL parsing, UI state management, basic loading tools, etc.
 */

// ============================================
// URL Parameter Parsing
// ============================================
function getQueryParams() {
    const params = {};
    const search = window.location.search.slice(1);
    if (!search) return params;

    search.split('&').forEach(pair => {
        if (!pair) return;
        // 只按第一个 '=' 分割。fileUrl 未编码时值里会带 ?ak=...，
        // 若按全部 '=' 切开，ak 会被截成空值，PDF 请求拿到登录失败 JSON。
        const eq = pair.indexOf('=');
        const key = eq === -1 ? pair : pair.slice(0, eq);
        const value = eq === -1 ? '' : pair.slice(eq + 1);
        if (key) {
            params[decodeURIComponent(key)] = decodeURIComponent(value || '');
        }
    });
    return params;
}

// Get file origin
function getBaseUrl(url) {
    try {
        if (!url) return window.location.origin;
        return new URL(url).origin;
    } catch (e) {
        return window.location.origin;
    }
}

/**
 * new URL 会保留路径里的裸 +；/api/computer/static 网关常把 + 当空格，导致 404。
 * 这里把 pathname 中的 + 编成 %2B。已是 %2B 的路径不变。
 * @param {string | URL} url
 * @returns {string}
 */
function encodePlusInUrlPath(url) {
    try {
        const parsed =
            url instanceof URL
                ? url
                : new URL(String(url), window.location.origin);
        if (!parsed.pathname.includes('+')) return parsed.href;
        parsed.pathname = parsed.pathname.replace(/\+/g, '%2B');
        return parsed.href;
    } catch (e) {
        return typeof url === 'string' ? url : String(url);
    }
}

// ============================================
// Document Title
// ============================================
/**
 * Markdown 预览：用文件名（含 .md 后缀）作为页面标题。
 * 其它格式不做处理，保持 HTML 中的默认标题。
 * @param {string} purePath 不含查询参数的文件路径
 */
function applyMarkdownDocumentTitle(purePath) {
    if (!purePath || !/\.md$/i.test(purePath)) return;
    let name = purePath.split('/').pop() || '';
    try {
        name = decodeURIComponent(name);
    } catch (e) {
        console.warn('Failed to decode filename:', e);
    }
    name = name.trim();
    if (name) document.title = name;
}

// ============================================
// UI State Management
// ============================================
function showLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) {
        overlay.classList.remove('hidden');
        const textField = overlay.querySelector('.loading-text');
        if (textField) textField.textContent = 'Loading...';
    }
    const errorOverlay = document.getElementById('errorOverlay');
    if (errorOverlay) errorOverlay.classList.add('hidden');
}

function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.add('hidden');
}

/**
 * Show error message
 * @param {string} message Error title
 * @param {string} downloadUrl Optional download URL for displaying the download button
 */
function showError(message, downloadUrl = '') {
    hideLoading();
    const icon = document.getElementById('errorIcon');
    if (icon) icon.textContent = '⚠️';
    const text = document.getElementById('errorText');
    if (text) text.textContent = message || 'Loading failed';
    const overlay = document.getElementById('errorOverlay');
    if (overlay) overlay.classList.remove('hidden');
    
    // If download URL exists, show download button
    const errorDownloadBtn = document.getElementById('errorDownloadBtn');
    if (downloadUrl && errorDownloadBtn) {
        errorDownloadBtn.classList.remove('hidden');
    } else if (errorDownloadBtn) {
        errorDownloadBtn.classList.add('hidden');
    }
}

function hideError() {
    const overlay = document.getElementById('errorOverlay');
    if (overlay) overlay.classList.add('hidden');
}

// ============================================
// Dynamic Script Loading
// ============================================
const previewScriptLoads = new Map();

function loadScript(src) {
    const url = new URL(src, document.baseURI).href;
    if (previewScriptLoads.has(url)) return previewScriptLoads.get(url);

    const promise = new Promise((resolve, reject) => {
        const existing = Array.from(document.scripts).find(script => script.src === url);
        if (existing && existing.dataset.previewLoaded === 'true') {
            resolve();
            return;
        }

        const script = existing || document.createElement('script');
        script.src = url;
        script.addEventListener('load', () => {
            script.dataset.previewLoaded = 'true';
            resolve();
        }, { once: true });
        script.addEventListener('error', () => {
            // 失败的 script 不能被下次重试当作已经加载。
            previewScriptLoads.delete(url);
            script.remove();
            reject(new Error(`Failed to load: ${src}`));
        }, { once: true });
        if (!existing) document.head.appendChild(script);
    });
    previewScriptLoads.set(url, promise);
    return promise;
}

function loadStylesheet(href) {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`link[href="${href}"]`)) {
            resolve();
            return;
        }

        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = resolve;
        link.onerror = () => reject(new Error(`Failed to load: ${href}`));
        document.head.appendChild(link);
    });
}

// ============================================
// Parent Communication
// ============================================
function notifyParent(data) {
    try {
        // For iframe（PC web / H5）：parent 直收
        if (window.parent && window.parent !== window) {
            window.parent.postMessage(data, '*');
        }

        // For WeChat Mini Program WebView
        if (typeof wx !== 'undefined' && wx.miniProgram) {
            wx.miniProgram.postMessage({ data });
        }

        // For uni-app x / App 顶层 webview（window.parent===window）：经 uni.webView.postMessage
        // 桥接到 <web-view> @message（JSSDK 由 file-preview.html 无条件加载；未就绪时此分支安全跳过）。
        if (window.parent === window) {
            var post =
                window.uni && window.uni.webView && window.uni.webView.postMessage;
            // uni-app x Android 仅稳定支持对象 payload；原生 event.detail.data
            // 会自行包装为消息数组，这里不能再预先包一层数组。
            if (post) post({ data: data });
        }
    } catch (e) {
        console.warn('[FilePreview] Failed to notify parent:', e);
    }
}
