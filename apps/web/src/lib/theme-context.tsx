"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";

export type PlanForgeTheme = "day" | "night";

const THEME_STORAGE_KEY = "planforge.v2.theme";

interface ThemeContextValue {
  theme: PlanForgeTheme;
  setTheme: (next: PlanForgeTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "day",
  setTheme: () => {},
  toggleTheme: () => {}
});

function applyThemeToDocument(theme: PlanForgeTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", theme === "night");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<PlanForgeTheme>("day");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "night" || stored === "day") {
        setThemeState(stored);
        applyThemeToDocument(stored);
        return;
      }
    } catch {
      // ignore storage access errors
    }
    applyThemeToDocument("day");
  }, []);

  const setTheme = useCallback((next: PlanForgeTheme) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: PlanForgeTheme = prev === "day" ? "night" : "day";
      applyThemeToDocument(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage write errors
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function usePlanForgeTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
