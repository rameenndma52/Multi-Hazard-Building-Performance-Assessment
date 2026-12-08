// Small DOM helpers. Everything renders through textContent; only fixed
// internal icon markup is ever assigned with innerHTML.

export type Child = Node | string | number | null | undefined | false;

interface ElementProps {
  class?: string;
  id?: string;
  text?: string;
  html?: string;
  title?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  on?: Partial<Record<keyof HTMLElementEventMap, EventListener>>;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElementProps | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    if (props.class) node.className = props.class;
    if (props.id) node.id = props.id;
    if (props.text !== undefined) node.textContent = props.text;
    if (props.html !== undefined) node.innerHTML = props.html;
    if (props.title) node.title = props.title;
    if (props.attrs) {
      for (const [name, value] of Object.entries(props.attrs)) {
        if (value === null || value === undefined || value === false) continue;
        node.setAttribute(name, value === true ? "" : String(value));
      }
    }
    if (props.on) {
      for (const [event, handler] of Object.entries(props.on)) {
        if (handler) node.addEventListener(event, handler as EventListener);
      }
    }
  }
  append(node, ...children);
  return node;
}

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function replace(node: Node, ...children: Child[]): void {
  clear(node);
  append(node, ...children);
}

const ICONS: Record<string, string> = {
  cube: '<path d="M12 2 21 7v10l-9 5-9-5V7l9-5Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 12v10"/>',
  upload: '<path d="M12 16V3"/><path d="m7 8 5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.4"/><path d="M20 4v7h-7"/>',
  play: '<path d="M7 4v16l13-8Z"/>',
  pause: '<path d="M8 4v16"/><path d="M16 4v16"/>',
  frame: '<path d="M3 8V4h4"/><path d="M17 4h4v4"/><path d="M21 16v4h-4"/><path d="M7 20H3v-4"/><path d="M8 8h8v8H8z"/>',
  fit: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/><path d="M9 12h6"/>',
  grid: '<path d="M4 4h16v16H4z"/><path d="M4 10h16"/><path d="M4 16h16"/><path d="M10 4v16"/><path d="M16 4v16"/>',
  download: '<path d="M12 3v13"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/>',
  alert: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5"/><path d="M12 18h.01"/>',
  warning: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5"/><path d="M12 18h.01"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  file: '<path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7h.01"/>',
  close: '<path d="m6 6 12 12"/><path d="m18 6-12 12"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  building: '<path d="M4 21V5l8-3v19"/><path d="M12 8h8v13"/><path d="M7 8h2"/><path d="M7 12h2"/><path d="M7 16h2"/><path d="M15 12h2"/><path d="M15 16h2"/>',
  waveform: '<path d="M2 12h3l2-7 4 14 3-9 2 4h6"/>',
  shield: '<path d="M12 3 4 6v6c0 5 4 8 8 9 4-1 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
};

export function icon(name: keyof typeof ICONS | string, size = 16): HTMLElement {
  const svg = ICONS[name] ?? ICONS.info;
  return h("span", {
    class: "icon",
    html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg>`,
  });
}

export function button(
  label: string,
  opts: {
    variant?: "primary" | "secondary" | "ghost" | "danger";
    icon?: string;
    onClick?: (event: MouseEvent) => void;
    disabled?: boolean;
    title?: string;
    type?: "button" | "submit";
    small?: boolean;
  } = {},
): HTMLButtonElement {
  const node = h("button", {
    class: `btn ${opts.variant ?? "secondary"}${opts.small ? " sm" : ""}`,
    attrs: { type: opts.type ?? "button", title: opts.title, disabled: opts.disabled || false },
  });
  if (opts.icon) node.appendChild(icon(opts.icon, opts.small ? 14 : 16));
  node.appendChild(h("span", { text: label }));
  if (opts.onClick) {
    node.addEventListener("click", (event) => {
      if (!node.disabled) opts.onClick?.(event as MouseEvent);
    });
  }
  return node;
}

export function badge(text: string, kind = "neutral", title?: string): HTMLElement {
  return h("span", { class: `badge ${kind}`, text, title });
}

export function card(
  title: string,
  opts: { subtitle?: string; icon?: string; actions?: Child; class?: string; id?: string } = {},
  ...children: Child[]
): HTMLElement {
  const header = h(
    "div",
    { class: "card-head" },
    h(
      "div",
      { class: "card-title" },
      opts.icon ? icon(opts.icon, 15) : null,
      h("span", { text: title }),
      opts.subtitle ? h("small", { text: opts.subtitle }) : null,
    ),
    opts.actions ? h("div", { class: "card-actions" }, opts.actions) : null,
  );
  return h("section", { class: `card ${opts.class ?? ""}`.trim(), id: opts.id }, header, ...children);
}

export function kv(label: string, value: Child, opts: { mono?: boolean; class?: string } = {}): HTMLElement {
  return h(
    "div",
    { class: `kv ${opts.class ?? ""}`.trim() },
    h("span", { class: "kv-label", text: label }),
    h("span", { class: `kv-value${opts.mono ? " mono" : ""}` }, value),
  );
}

export function emptyState(text: string, iconName = "info"): HTMLElement {
  return h(
    "div",
    { class: "empty-state" },
    icon(iconName, 22),
    h("p", { text }),
  );
}

export function progressBar(percent: number, label?: string): HTMLElement {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return h(
    "div",
    { class: "progress-wrap" },
    h(
      "div",
      {
        class: "progress",
        attrs: {
          role: "progressbar",
          "aria-valuenow": value,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-label": label ?? "Job progress",
        },
      },
      h("span", { class: "progress-fill", attrs: { style: `width:${value}%` } }),
    ),
    h("span", { class: "progress-label", text: `${value}%` }),
  );
}

export function copyButton(text: string, label = "Copy"): HTMLButtonElement {
  return button(label, {
    variant: "ghost",
    small: true,
    onClick: () => {
      void navigator.clipboard?.writeText(text).catch(() => undefined);
    },
  });
}
