"use client";

import { useEffect, useRef } from "react";
import { signOut } from "next-auth/react";
import { readSuiteStatus, suiteSignOut, touchSuiteSession } from "@/lib/suite-client";

/** Sign out after this long with no user interaction. */
const IDLE_MS = 5 * 60 * 1000;
const TOUCH_MS = 15_000;
const POLL_MS = 10_000;

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  "mousemove",
  "mousedown",
  "keydown",
  "touchstart",
  "scroll",
  "click",
  "wheel",
];

/**
 * Client-side idle watchdog. Activity in any staff app keeps the suite session
 * alive; 5 minutes of inactivity signs every app out.
 */
export function IdleSessionGuard() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchRef = useRef(0);

  useEffect(() => {
    const clear = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };

    const leave = (suite: boolean) => {
      if (suite) void suiteSignOut("/login?reason=idle");
      else void signOut({ callbackUrl: "/login?reason=idle" });
    };

    const arm = () => {
      clear();
      timerRef.current = setTimeout(() => {
        void readSuiteStatus().then((status) => {
          if (!status.configured) {
            leave(false);
            return;
          }
          if (status.active) arm();
          else leave(true);
        });
      }, IDLE_MS);
    };

    const onActivity = () => {
      arm();
      const now = Date.now();
      if (now - lastTouchRef.current < TOUCH_MS) return;
      lastTouchRef.current = now;
      void touchSuiteSession();
    };

    arm();
    void touchSuiteSession();
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, onActivity, { passive: true });
    }
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      void readSuiteStatus().then((status) => {
        if (status.configured && !status.active) leave(true);
        else arm();
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    const poll = window.setInterval(() => {
      void readSuiteStatus().then((status) => {
        if (status.configured && !status.active) leave(true);
      });
    }, POLL_MS);

    return () => {
      clear();
      window.clearInterval(poll);
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, onActivity);
      }
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return null;
}
