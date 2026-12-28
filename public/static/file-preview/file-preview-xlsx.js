/**
 * file-preview-xlsx.js
 * 静态预览页在交给表格插件前，整理不规范 xlsx 副本。
 * 依赖 /libs/jszip.min.js 暴露的全局 JSZip。
 */
(function (global) {
    const SPREADSHEETML_NS =
        'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

    function looksLikeZip(buffer) {
        const bytes = new Uint8Array(buffer);
        return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    }

    function escapeRegExp(value) {
        return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function zipPath(zip, name) {
        const lower = String(name || '').toLowerCase();
        const names = Object.keys(zip.files);
        for (let i = 0; i < names.length; i += 1) {
            if (names[i].toLowerCase() === lower) return names[i];
        }
        return null;
    }

    async function readText(zip, path) {
        const actual = zipPath(zip, path);
        const file = actual ? zip.file(actual) : null;
        return file ? file.async('string') : null;
    }

    /**
     * 部分导出器把 SpreadsheetML 写成 <x:workbook>。预览库按完整标签名匹配，
     * 只认不带前缀的 workbook/sheet/row，解析结果会变成空。
     */
    function stripSpreadsheetPrefix(xml) {
        if (!xml.includes('xmlns:')) return xml;
        const nsEsc = escapeRegExp(SPREADSHEETML_NS);
        const decl = new RegExp('xmlns:([A-Za-z_][\\w.-]*)=["\']' + nsEsc + '["\']', 'g');
        const prefixes = new Set();
        let match;
        while ((match = decl.exec(xml)) != null) prefixes.add(match[1]);
        if (prefixes.size === 0) return xml;
        let out = xml;
        prefixes.forEach((prefix) => {
            const esc = escapeRegExp(prefix);
            out = out
                .replace(new RegExp('<' + esc + ':', 'g'), '<')
                .replace(new RegExp('</' + esc + ':', 'g'), '</')
                .replace(new RegExp('\\sxmlns:' + esc + '=["\']' + nsEsc + '["\']', 'g'), '');
        });
        return out;
    }

    /**
     * .rels 里 Target 写成 /xl/worksheets/sheet1.xml 时，预览库按相对路径拼接，
     * 工作表关系会对不上。改成相对当前 rels 所属目录的路径。
     */
    function normalizeRelTargets(xml, relsPath) {
        const ownerDir = relsPath.replace(/(^|\/)_rels\/[^/]+$/, '$1');
        const from = ownerDir.split('/').filter(Boolean);
        return xml.replace(
            /(\bTarget=)(["'])\/([^"']*)\2/g,
            function (_all, key, quote, target) {
                const to = target.split('/').filter(Boolean);
                let index = 0;
                while (
                    index < from.length &&
                    index < to.length &&
                    from[index] === to[index]
                ) {
                    index += 1;
                }
                const rel = from
                    .slice(index)
                    .map(function () {
                        return '..';
                    })
                    .concat(to.slice(index))
                    .join('/');
                return key + quote + rel + quote;
            },
        );
    }

    function resolveZipPath(baseFile, target) {
        let normalized = String(target || '').replace(/\\/g, '/');
        try {
            normalized = decodeURIComponent(normalized);
        } catch (error) {
            /* 非法转义保持原样 */
        }
        if (/^[a-z]+:/i.test(normalized)) return normalized;
        if (normalized.startsWith('/')) return normalized.slice(1);
        const segments = baseFile.split('/').slice(0, -1);
        normalized.split('/').forEach(function (segment) {
            if (segment === '..') segments.pop();
            else if (segment && segment !== '.') segments.push(segment);
        });
        return segments.join('/');
    }

    function readRelationships(xml) {
        const doc = new DOMParser().parseFromString(xml, 'text/xml');
        return Array.from(doc.getElementsByTagName('*'))
            .filter(function (element) {
                return element.localName === 'Relationship';
            })
            .map(function (element) {
                return {
                    id: element.getAttribute('Id') || '',
                    type: element.getAttribute('Type') || '',
                    target: element.getAttribute('Target') || '',
                };
            })
            .filter(function (item) {
                return item.id && item.target;
            });
    }

    /** openpyxl 的批注正文是 text/t，预览库只收集 text/r/t。 */
    function commentXmlForPreview(data) {
        const xml = new TextDecoder().decode(data);
        const next = xml.replace(
            /<text\b([^>]*)>([\s\S]*?)<\/text>/g,
            function (all, attrs, inner) {
                if (/<r[\s>]/.test(inner) || !/<t[\s>]/.test(inner)) return all;
                const wrapped = inner.replace(
                    /<t\b([^>]*)>([\s\S]*?)<\/t>/g,
                    '<r><t$1>$2</t></r>',
                );
                return '<text' + attrs + '>' + wrapped + '</text>';
            },
        );
        return next === xml ? data : next;
    }

    function canonicalCommentPart(kind, actual, occupied) {
        const fileName = actual.split('/').pop() || '';
        if (kind === 'comments' && /^xl\/comments\d+\.xml$/i.test(actual)) {
            return { path: 'xl/' + fileName, target: '../' + fileName };
        }
        if (kind === 'vml' && /^xl\/drawings\/vmlDrawing\d+\.vml$/i.test(actual)) {
            return {
                path: 'xl/drawings/' + fileName,
                target: '../drawings/' + fileName,
            };
        }
        const preferredMatch = /(\d+)\.[^.]+$/i.exec(fileName);
        const preferred = preferredMatch ? preferredMatch[1] : '';
        const make = function (index) {
            return kind === 'comments'
                ? 'xl/comments' + index + '.xml'
                : 'xl/drawings/vmlDrawing' + index + '.vml';
        };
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
            ? { path: path, target: '../' + name }
            : { path: path, target: '../drawings/' + name };
    }

    function setRelationshipTarget(xml, id, target) {
        return xml.replace(/<Relationship\b[^>]*\/>/g, function (tag) {
            const idMatch = tag.match(/\bId="([^"]*)"/);
            if (!idMatch || idMatch[1] !== id || tag.includes('Target="' + target + '"')) {
                return tag;
            }
            if (/\bTarget="/.test(tag)) {
                return tag.replace(/\bTarget="[^"]*"/, 'Target="' + target + '"');
            }
            return tag.replace('<Relationship', '<Relationship Target="' + target + '"');
        });
    }

    /**
     * 预览前整理不规范 xlsx 副本：去掉 SpreadsheetML 前缀，并把绝对关系路径改成相对路径。
     * 不需要改、或整理失败时返回 null，调用方继续用原文件。
     */
    async function normalizeXlsxPackage(source) {
        if (!(source instanceof ArrayBuffer) || !looksLikeZip(source)) return null;
        if (typeof JSZip === 'undefined') return null;
        try {
            const zip = await JSZip.loadAsync(source);
            let changed = false;
            const names = Object.keys(zip.files);
            for (let i = 0; i < names.length; i += 1) {
                const name = names[i];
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

    /**
     * 预览库只索引 xl/comments1.xml 和 xl/drawings/vmlDrawing1.vml。
     * openpyxl 把批注放在 xl/comments/comment1.xml，关系里仍指向它，库会在读取时崩掉。
     * 这里只改副本里的路径和关系。不需要改、或整理失败时返回 null。
     */
    async function normalizeXlsxComments(source) {
        if (!(source instanceof ArrayBuffer) || !looksLikeZip(source)) return null;
        if (typeof JSZip === 'undefined') return null;
        try {
            const zip = await JSZip.loadAsync(source);
            const relPaths = Object.keys(zip.files).filter(function (name) {
                return /^xl\/worksheets\/_rels\/.+\.rels$/i.test(name);
            });
            const jobs = [];
            for (let i = 0; i < relPaths.length; i += 1) {
                const relPath = relPaths[i];
                const xml = await readText(zip, relPath);
                if (!xml) continue;
                const sheetPath = relPath.replace(/\/_rels\/([^/]+)\.rels$/i, '/$1');
                readRelationships(xml).forEach(function (rel) {
                    const kind = rel.type.endsWith('/comments')
                        ? 'comments'
                        : rel.type.endsWith('/vmlDrawing')
                        ? 'vml'
                        : null;
                    if (!kind) return;
                    jobs.push({
                        relPath: relPath,
                        id: rel.id,
                        kind: kind,
                        resolved: resolveZipPath(sheetPath, rel.target),
                    });
                });
            }
            if (!jobs.length) return null;

            const occupied = new Set(
                Object.keys(zip.files).map(function (name) {
                    return name.toLowerCase();
                }),
            );
            const canonicalBySource = new Map();
            jobs.forEach(function (job) {
                const key = job.resolved.toLowerCase();
                if (canonicalBySource.has(key)) return;
                const actual = zipPath(zip, key);
                if (!actual || zip.files[actual]?.dir) return;
                const canonical = canonicalCommentPart(job.kind, actual, occupied);
                canonicalBySource.set(key, {
                    path: canonical.path,
                    target: canonical.target,
                    kind: job.kind,
                });
                if (canonical.path.toLowerCase() !== actual.toLowerCase()) {
                    occupied.add(canonical.path.toLowerCase());
                }
            });

            let changed = false;
            const sourceKeys = Array.from(canonicalBySource.keys());
            for (let i = 0; i < sourceKeys.length; i += 1) {
                const sourceKey = sourceKeys[i];
                const canonical = canonicalBySource.get(sourceKey);
                const actual = zipPath(zip, sourceKey);
                if (!actual || !canonical) continue;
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
                        new RegExp('PartName="/' + escapeRegExp(actual) + '"', 'i'),
                        'PartName="/' + canonical.path + '"',
                    );
                    if (next !== types) zip.file(typesName, next);
                }
            }

            const xmlByRel = new Map();
            for (let i = 0; i < jobs.length; i += 1) {
                const job = jobs[i];
                const canonical = canonicalBySource.get(job.resolved.toLowerCase());
                if (!canonical) continue;
                const current =
                    xmlByRel.get(job.relPath) || (await readText(zip, job.relPath)) || '';
                const next = setRelationshipTarget(current, job.id, canonical.target);
                if (next !== current) {
                    xmlByRel.set(job.relPath, next);
                    changed = true;
                }
            }
            xmlByRel.forEach(function (xml, path) {
                zip.file(path, xml);
            });
            if (!changed) return null;
            return zip.generateAsync({ type: 'arraybuffer' });
        } catch (error) {
            console.warn('[FilePreview] 整理 xlsx 批注失败', error);
            return null;
        }
    }

    global.normalizeXlsxPackage = normalizeXlsxPackage;
    global.normalizeXlsxComments = normalizeXlsxComments;
})(window);
