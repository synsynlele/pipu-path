"use client";

import { useSyncExternalStore } from "react";
import { parseGuideStage } from "../domain/next-move";

export const guideStageKey = (id: string) => `pipupath:build-stage:${id}`;

function watch(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("pipupath:stage-changed", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("pipupath:stage-changed", callback);
  };
}

export function useGuideStage(id: string) {
  return useSyncExternalStore(
    watch,
    () => {
      try {
        return parseGuideStage(window.localStorage.getItem(guideStageKey(id)));
      } catch {
        return 0;
      }
    },
    () => 0,
  );
}
