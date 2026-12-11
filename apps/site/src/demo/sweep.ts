// The mark sweep: one absolutely positioned bar per line box of each mark, animated with
// transform (or, under reduced motion, opacity) only. When the bars finish, the mark's own
// background takes over and the bars are removed.
export const SWEEP_MS = 420;
export const FADE_MS = 120;
const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

export function sweep(container: HTMLElement): Promise<void> {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const origin = container.getBoundingClientRect();
  const jobs: Promise<void>[] = [];
  for (const mark of container.querySelectorAll<HTMLElement>('[data-sweep]')) {
    const rects = [...mark.getClientRects()];
    const total = rects.reduce((sum, r) => sum + r.width, 0) || 1;
    const hollow = mark.classList.contains('m--hollow');
    mark.classList.add('m--pending');
    let delay = 0;
    const bars = rects.map((r) => {
      const bar = document.createElement('span');
      bar.className = hollow ? 'sweep sweep--hollow' : 'sweep';
      bar.setAttribute('aria-hidden', 'true');
      // CSSOM writes, not style attributes: allowed under the strict CSP.
      bar.style.left = `${r.left - origin.left}px`;
      bar.style.top = `${r.top - origin.top}px`;
      bar.style.width = `${r.width}px`;
      bar.style.height = `${r.height}px`;
      container.append(bar);
      const share = (r.width / total) * SWEEP_MS;
      const animation = reduce
        ? bar.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: FADE_MS,
            easing: 'linear',
            fill: 'backwards',
          })
        : bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
            duration: share,
            delay,
            easing: rects.length === 1 ? EASE : 'linear',
            fill: 'backwards',
          });
      delay += share;
      return { bar, animation };
    });
    jobs.push(
      Promise.all(bars.map((b) => b.animation.finished))
        .catch(() => undefined)
        .then(() => {
          mark.classList.remove('m--pending');
          for (const b of bars) b.bar.remove();
        }),
    );
  }
  return Promise.all(jobs).then(() => undefined);
}
