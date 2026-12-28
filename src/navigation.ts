import { useSyncExternalStore, type MouseEvent } from 'react';

const routeEvent = 'clinic:navigate';
const readPath = () => location.pathname + location.search;

function subscribe(update: () => void) {
  window.addEventListener('popstate', update);
  window.addEventListener(routeEvent, update);
  return () => {
    window.removeEventListener('popstate', update);
    window.removeEventListener(routeEvent, update);
  };
}

export function useStaffPath() {
  return useSyncExternalStore(subscribe, readPath);
}

function isStaffPage(url: URL) {
  return url.origin === location.origin && /^\/admin(?:\/|$)/.test(url.pathname) && !url.hash;
}

export function navigate(path: string, replace = false) {
  const url = new URL(path, location.href);
  if (!isStaffPage(url)) throw new Error('Invalid workspace link.');
  const next = url.pathname + url.search;
  if (next === readPath()) return;
  if (replace) history.replaceState(null, '', next);
  else history.pushState(null, '', next);
  window.dispatchEvent(new Event(routeEvent));
}

// Leave downloads, new tabs, public pages and modified clicks to the browser.
export function followStaffLink(event: MouseEvent<HTMLElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || link.hasAttribute('download') || link.target || !isStaffPage(new URL(link.href))) return;
  event.preventDefault();
  navigate(link.href);
}
