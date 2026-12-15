/**
 * 테스트 환경 보강 — 노드에는 DOM이 없으므로 알림 조각(DocumentFragment)만 흉내 낸다.
 */
interface FakeNode {
  text?: string;
  children: FakeNode[];
  listeners: Record<string, Array<() => void>>;
  createDiv(opts?: { text?: string }): FakeNode;
  createEl(tag: string, opts?: { text?: string }): FakeNode;
  addEventListener(ev: string, cb: () => void): void;
}

function fakeNode(text?: string): FakeNode {
  const node: FakeNode = {
    text,
    children: [],
    listeners: {},
    createDiv(opts) {
      const child = fakeNode(opts?.text);
      node.children.push(child);
      return child;
    },
    createEl(_tag, opts) {
      const child = fakeNode(opts?.text);
      node.children.push(child);
      return child;
    },
    addEventListener(ev, cb) {
      (node.listeners[ev] ??= []).push(cb);
    },
  };
  return node;
}

const g = globalThis as unknown as { document?: unknown };
if (!g.document) {
  g.document = { createDocumentFragment: () => fakeNode() };
}
