import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";

/** Night mode switch. The class is applied before paint by the inline script in __root.tsx. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const toggle = useCallback(() => {
    const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      window.localStorage.setItem("theme", next);
    } catch {
      // Storage can be unavailable (private mode); the switch still works for this visit.
    }
    setTheme(next);
  }, []);

  return { theme, toggle };
}
