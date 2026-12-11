// DOM wiring for the demo. Loaded on intent by loader.ts; runs the engine in the browser only.
import { type DemoInput, MAX_INPUT, toView } from './adapter.ts';
import { renderResult } from './render.ts';
import samples from './samples.json';
import { sweep } from './sweep.ts';

interface Parts {
  root: HTMLElement;
  input: HTMLTextAreaElement;
  result: HTMLElement;
  live: HTMLElement;
  count: HTMLElement;
  caption: HTMLElement | null;
  errorTemplate: HTMLTemplateElement;
}

const mounted = new WeakMap<HTMLElement, Parts>();
const formatCount = (n: number) =>
  `${n.toLocaleString('en-US')} / ${MAX_INPUT.toLocaleString('en-US')}`;

function find<T extends Element>(root: HTMLElement, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`demo is missing ${selector}`);
  return el;
}

function announce(live: HTMLElement, text: string): void {
  live.textContent = '';
  requestAnimationFrame(() => {
    live.textContent = text;
  });
}

function showError(p: Parts, retry: () => void): void {
  p.result.replaceChildren(p.errorTemplate.content.cloneNode(true));
  p.result.querySelector('[data-retry]')?.addEventListener('click', retry, { once: true });
  p.result.querySelector<HTMLElement>('[data-error-heading]')?.focus();
  announce(p.live, 'Screening failed. Your text is kept. Try again.');
}

function run(p: Parts, input: DemoInput): void {
  let html: string;
  let announcement: string;
  try {
    const view = toView(input);
    html = renderResult(view);
    announcement = view.announcement;
  } catch {
    showError(p, () => run(p, input));
    return;
  }
  p.result.innerHTML = html;
  p.result.querySelector<HTMLElement>('[data-result-heading]')?.focus();
  announce(p.live, announcement);
  const ledger = p.result.querySelector<HTMLElement>('.ledger');
  if (ledger) void sweep(ledger);
}

function showCaption(p: Parts, text: string | undefined): void {
  if (p.caption) p.caption.textContent = text ?? p.caption.dataset.default ?? '';
}

function press(p: Parts, pressed: Element | null): void {
  for (const b of p.root.querySelectorAll('[data-sample]')) {
    b.setAttribute('aria-pressed', String(b === pressed));
  }
}

function act(p: Parts, button: HTMLElement): void {
  if (button.dataset.sample !== undefined) {
    const sample = samples[Number(button.dataset.sample)];
    if (!sample) return;
    press(p, button);
    showCaption(p, sample.caption);
    run(p, { summary: sample.summary, description: sample.description });
    return;
  }
  if (button.hasAttribute('data-run')) {
    const text = p.input.value;
    if (text.trim().length === 0) {
      const hint = 'Paste a message first, or pick a sample.';
      p.result.innerHTML = `<p class="demo__hint">${hint}</p>`;
      announce(p.live, hint);
      p.input.focus();
      return;
    }
    press(p, null);
    showCaption(p, undefined);
    run(p, { description: text });
  }
}

function wire(root: HTMLElement): Parts {
  const p: Parts = {
    root,
    input: find(root, '[data-input]'),
    result: find(root, '[data-result]'),
    live: find(root, '[data-live]'),
    count: find(root, '[data-count]'),
    caption: root.querySelector<HTMLElement>('[data-caption]'),
    errorTemplate: find(root, '[data-error-template]'),
  };
  root.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      'button[data-sample], button[data-run]',
    );
    if (button) act(p, button);
  });
  p.input.addEventListener('input', () => {
    p.count.textContent = formatCount(p.input.value.length);
  });
  p.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const runButton = root.querySelector<HTMLElement>('[data-run]');
      if (runButton) act(p, runButton);
    }
  });
  p.count.textContent = formatCount(p.input.value.length);
  return p;
}

export function mount(root: HTMLElement, trigger?: HTMLElement): void {
  let p = mounted.get(root);
  if (!p) {
    p = wire(root);
    mounted.set(root, p);
  }
  if (trigger) act(p, trigger);
}
