"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Boolean UI flag (e.g. "Copied!") that auto-resets after `defaultMs` and cleanly
 * cancels its timer on unmount or re-trigger to prevent post-unmount state updates.
 */
export function useTransientFlag(defaultMs = 1800): [boolean, (ms?: number) => void] {
  const [active, setActive] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const trigger = useCallback(
    (ms = defaultMs) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setActive(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setActive(false);
      }, ms);
    },
    [defaultMs]
  );

  return [active, trigger];
}

/**
 * Keyed UI flag (e.g. copied item ID) that auto-resets to null after `defaultMs`
 * with automatic unmount cleanup.
 */
export function useTransientValue<T>(defaultMs = 1800): [T | null, (value: T, ms?: number) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const trigger = useCallback(
    (next: T, ms = defaultMs) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setValue(next);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setValue(null);
      }, ms);
    },
    [defaultMs]
  );

  return [value, trigger];
}
