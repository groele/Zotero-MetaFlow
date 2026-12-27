export class FakeNode {
  tagName: string;
  nodeType = 1;
  id = "";
  className = "";
  textContent = "";
  title = "";
  type = "";
  value = "";
  hidden = false;
  disabled = false;
  isConnected = true;
  parentNode: FakeNode | null = null;
  parentElement: FakeNode | null = null;
  ownerDocument: FakeDocument;
  children: FakeNode[] = [];
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  style: Record<string, any> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
  };

  onclick: (() => void) | null = null;
  oninput: (() => void) | null = null;
  onchange: (() => void) | null = null;
  onkeydown: ((e: any) => void) | null = null;
  private listeners = new Map<string, Array<(e?: any) => void>>();
  constructor(tag: string, doc: FakeDocument) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
  }

  get selectedOptions() {
    return this.children.filter(c => c.value === this.value);
  }

  get classList() {
    return {
      add: (...names: string[]) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const n of names) set.add(n);
        this.className = [...set].join(" ");
      },
      remove: (...names: string[]) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const n of names) set.delete(n);
        this.className = [...set].join(" ");
      },
      toggle: (name: string) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        const has = set.has(name);
        if (has)
          set.delete(name);
        else
          set.add(name);
        this.className = [...set].join(" ");
        return !has;
      },
      contains: (name: string) => this.className.split(/\s+/).includes(name),
    };
  }

  attachShadow() { return this; }
  scrollTo() {}
  contains(node: FakeNode | null): boolean {
    if (!node)
      return false;
    if (node === this)
      return true;
    return this.children.some(c => c.contains(node));
  }

  append(...nodes: Array<FakeNode | string>) {
    for (const n of nodes) {
      if (typeof n === "string") {
        this.textContent += n;
      }
      else {
        n.parentNode = this;
        n.parentElement = this;
        this.children.push(n);
      }
    }
  }

  prepend(...nodes: Array<FakeNode | string>) {
    for (const n of [...nodes].reverse()) {
      if (typeof n === "string") {
        this.textContent = n + this.textContent;
      }
      else {
        n.parentNode = this;
        n.parentElement = this;
        this.children.unshift(n);
      }
    }
  }

  insertBefore(node: FakeNode, ref: FakeNode | null) {
    node.parentNode = this;
    node.parentElement = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0)
      this.children.splice(idx, 0, node);
    else
      this.children.push(node);
  }

  replaceChildren(...nodes: FakeNode[]) {
    for (const c of this.children) {
      c.parentNode = null;
      c.parentElement = null;
    }
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  removeAttribute(k: string) { this.attributes.delete(k); }
  toggleAttribute(k: string, enabled: boolean) {
    if (enabled)
      this.setAttribute(k, "");
    else
      this.removeAttribute(k);
  }

  focus() { this.ownerDocument.activeElement = this; }
  getAttribute(k: string) { return this.attributes.get(k) ?? null; }
  addEventListener(type: string, fn: (e?: any) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  querySelector(selector: string): FakeNode | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeNode[] {
    const out: FakeNode[] = [];
    const cls = selector.startsWith(".") ? selector.slice(1) : "";
    const walk = (n: FakeNode) => {
      for (const c of n.children) {
        if ((cls && c.classList.contains(cls)) || (!cls && c.tagName === selector.toUpperCase()))
          out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }

  async click() {
    if (this.disabled)
      return;
    await this.onclick?.();
    for (const fn of this.listeners.get("click") ?? [])
      await fn();
  }
}

export class FakeDocument {
  activeElement: FakeNode | null = null;
  createElementNS(_ns: string, tag: string) { return new FakeNode(tag, this); }
  createTextNode(text: string) {
    const node = new FakeNode("#text", this);
    node.nodeType = 3;
    node.textContent = text;
    return node;
  }
}
