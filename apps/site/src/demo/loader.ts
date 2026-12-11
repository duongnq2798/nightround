// The only script on first load. It imports the engine island on the first sign of intent inside
// the demo (pointer, focus or a click), or when the demo is in view after the first real scroll.
// A click that arrives before the island is replayed once it has loaded.
type Island = typeof import('./island.ts');

function showLoadError(root: HTMLElement, retry: () => void, focus: boolean): void {
  const result = root.querySelector<HTMLElement>('[data-result]');
  const template = root.querySelector<HTMLTemplateElement>('[data-error-template]');
  if (!result || !template) return;
  result.replaceChildren(template.content.cloneNode(true));
  result.querySelector('[data-retry]')?.addEventListener('click', retry, { once: true });
  if (focus) {
    result.querySelector<HTMLElement>('[data-error-heading]')?.focus();
  } else {
    const live = root.querySelector<HTMLElement>('[data-live]');
    if (live) live.textContent = 'Screening failed to load. Try again.';
  }
}

export function watch(root: HTMLElement): void {
  const controller = new AbortController();
  const { signal } = controller;
  let loading: Promise<Island> | null = null;

  // The button the visitor pressed stays wanted until the island has mounted, so a retry (or a
  // later passive start, such as the scroll check) never loses the click that asked for a result.
  let wanted: HTMLElement | undefined;

  const start = (trigger?: HTMLElement) => {
    if (trigger) wanted = trigger;
    loading ??= import('./island.ts');
    loading.then(
      (island) => {
        controller.abort();
        const press = wanted;
        wanted = undefined;
        island.mount(root, press);
      },
      () => {
        loading = null;
        showLoadError(root, () => start(), wanted !== undefined);
      },
    );
  };

  root.addEventListener('pointerover', () => start(), { once: true, signal });
  root.addEventListener('focusin', () => start(), { once: true, signal });
  root.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>(
        'button[data-sample], button[data-run]',
      );
      if (button) start(button);
    },
    { signal },
  );
  window.addEventListener(
    'scroll',
    () => {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          start();
        }
      });
      observer.observe(root);
    },
    { once: true, passive: true, signal },
  );
}
