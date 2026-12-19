import { useEffect, useRef } from 'react';

interface BackEntry {
  id: number;
  handler: () => void;
}

const stack: BackEntry[] = [];
let nextId = 1;

/**
 * Invokes the topmost registered back handler (LIFO).
 * Returns true if an overlay/dialog/submenu handled the back action.
 */
export function dispatchBackHandler(): boolean {
  const entry = stack.pop();
  if (!entry) return false;
  entry.handler();
  return true;
}

/**
 * Registers a back-button / swipe-back handler while `active` is true.
 * Most recently activated handler takes priority (LIFO).
 */
export function useBackHandler(active: boolean, handler: () => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return;
    const id = nextId++;
    const entry: BackEntry = {
      id,
      handler: () => handlerRef.current(),
    };
    stack.push(entry);

    return () => {
      const idx = stack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        stack.splice(idx, 1);
      }
    };
  }, [active]);
}
