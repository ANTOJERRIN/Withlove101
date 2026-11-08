import { useEffect, useState } from "react";

const valid = value => ["light", "dark", "system"].includes(value);
const systemTheme = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

export default function useTheme() {
  const [theme, setTheme] = useState(() => {
    try { const stored = localStorage.getItem("withlove-theme"); return valid(stored) ? stored : "system"; }
    catch { return "system"; }
  });
  useEffect(() => {
    const apply = () => {
      const resolved = theme === "system" ? systemTheme() : theme;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "dark" ? "#091321" : "#f4f7fc");
    };
    apply();
    try { localStorage.setItem("withlove-theme", theme); } catch { /* Themes still work without browser storage. */ }
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", apply);
    const sync = event => { if (event.key === "withlove-theme") setTheme(valid(event.newValue) ? event.newValue : "system"); };
    window.addEventListener("storage", sync);
    return () => { media?.removeEventListener?.("change", apply); window.removeEventListener("storage", sync); };
  }, [theme]);
  return [theme, setTheme];
}
