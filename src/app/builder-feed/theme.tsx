"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./screen.module.css";

const storageKey = "pipupath:feed-appearance";
type Theme = "system" | "light" | "dark";

function readTheme(): Theme {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "light" || value === "dark") return value;
  } catch {
    // Storage may be unavailable in private browsers.
  }
  return "system";
}

export function FeedTheme({ editable = false }: { editable?: boolean }) {
  const container = useRef<HTMLSpanElement>(null);
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    function sync() {
      const next = readTheme();
      const feed = container.current?.closest("main");
      if (feed) feed.dataset.feedTheme = next;
      setTheme(next);
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  if (!editable) return <span hidden ref={container} />;

  return (
    <span className={styles.themeSetting} ref={container}>
      <label htmlFor="feed-theme-preference">Feed appearance</label>
      <select
        id="feed-theme-preference"
        className={styles.themeControl}
        value={theme}
        onChange={(event) => {
          const next = event.currentTarget.value as Theme;
          setTheme(next);
          const feed = container.current?.closest("main");
          if (feed) feed.dataset.feedTheme = next;
          try {
            localStorage.setItem(storageKey, next);
          } catch {
            // The preference still applies to this page.
          }
        }}
      >
        <option value="system">Auto</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </span>
  );
}
