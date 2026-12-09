import { useLayoutEffect } from 'react';

const target = '[style*="--booth-label-offset"]';
const translation = '--booth-label-translation';
const clips = overflow => ['hidden', 'clip', 'scroll', 'auto'].includes(overflow);

function fittedPosition(percent, origin, length, size, min, max) {
  const center = origin + length * percent / 100;
  return Math.min(Math.max(center - size / 2, min), Math.max(min, max - size));
}

export function useBoothTextPlacement(rootRef, active, settings, step, elementSettings) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const moved = config => Object.values(config || {}).some(item => item.x != null || item.y != null);
    if (!active || !root || (!moved(settings) && !moved(elementSettings))) return;
    let frame;
    let placed = [];
    const points = new WeakMap();

    const place = () => {
      const elements = [...root.querySelectorAll(target)];
      for (const element of placed) element.style.removeProperty(translation);
      const viewport = root.getBoundingClientRect();
      const content = root.dataset.appOrientation === 'portrait'
        ? root.querySelector('.photobooth-view')?.getBoundingClientRect() || viewport
        : viewport;
      const cached = new Map();
      // A moved panel changes the anchor of its children, so place parents first in DOM order.
      for (const element of elements) {
        const x = element.style.getPropertyValue('--booth-label-x');
        const y = element.style.getPropertyValue('--booth-label-y');
        points.set(element, `${x}/${y}`);
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        let left = viewport.left, right = viewport.right, top = viewport.top, bottom = viewport.bottom;
        for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
          if (!cached.has(parent)) {
            const style = getComputedStyle(parent);
            const clipX = clips(style.overflowX), clipY = clips(style.overflowY);
            cached.set(parent, clipX || clipY ? { clipX, clipY, rect: parent.getBoundingClientRect() } : null);
          }
          const boundary = cached.get(parent);
          if (boundary?.clipX) {
            left = Math.max(left, boundary.rect.left);
            right = Math.min(right, boundary.rect.right);
          }
          if (boundary?.clipY) {
            top = Math.max(top, boundary.rect.top);
            bottom = Math.min(bottom, boundary.rect.bottom);
          }
        }
        const scope = element.parentElement?.closest('[data-booth-text-scope]')?.getBoundingClientRect();
        if (scope) {
          left = Math.max(left, scope.left);
          right = Math.min(right, scope.right);
          top = Math.max(top, scope.top);
          bottom = Math.min(bottom, scope.bottom);
        }
        if (right <= left || bottom <= top) continue;
        const nextX = x === '' ? rect.left : fittedPosition(Number(x), (scope || content).left,
          (scope || content).width, rect.width, left, right);
        const nextY = y === '' ? rect.top : fittedPosition(Number(y), (scope || viewport).top,
          (scope || viewport).height, rect.height, top, bottom);
        element.style.setProperty(translation, `${nextX - rect.left}px ${nextY - rect.top}px`);
      }
      placed = elements;
    };

    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => { frame = undefined; place(); });
    };
    place();
    const observer = new MutationObserver(changes => {
      if (changes.some(change => {
        if (change.attributeName !== 'style') return true;
        const element = change.target;
        if (!element.matches(target)) return false;
        const x = element.style.getPropertyValue('--booth-label-x');
        const y = element.style.getPropertyValue('--booth-label-y');
        return points.get(element) !== `${x}/${y}`;
      })) schedule();
    });
    observer.observe(root, { childList: true, characterData: true, attributes: true, subtree: true,
      attributeFilter: ['open', 'hidden', 'class', 'style'] });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    root.addEventListener('scroll', schedule, true);
    return () => {
      observer.disconnect();
      resize.disconnect();
      root.removeEventListener('scroll', schedule, true);
      if (frame !== undefined) cancelAnimationFrame(frame);
      for (const element of placed) element.style.removeProperty(translation);
    };
  }, [rootRef, active, settings, step, elementSettings]);
}
