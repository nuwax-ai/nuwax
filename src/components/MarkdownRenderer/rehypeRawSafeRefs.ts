import rehypeRaw from 'rehype-raw';
import { visit } from 'unist-util-visit';

/** 原始 JSX 的 ref 会被解析成字符串，React 无法为它找到 owner。 */
export default function rehypeRawSafeRefs() {
  const parseRaw = rehypeRaw();
  return (...args: Parameters<typeof parseRaw>) => {
    const [tree, file] = args;
    const parsed = parseRaw(tree, file);
    const source = String(file);
    visit(parsed, 'element', (node, index, parent) => {
      if (typeof node.properties?.ref !== 'string') return;

      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (
        parent &&
        index !== undefined &&
        start !== undefined &&
        end !== undefined
      ) {
        // 将异常标签原样展示，不能把 JSX 的属性作为 React ref 执行。
        parent.children[index] = {
          type: 'text',
          value: source.slice(start, end),
        };
        return 'skip';
      }
      // 位置信息缺失时仍需阻止字符串 ref 进入 React。
      delete node.properties.ref;
    });
    return parsed;
  };
}
