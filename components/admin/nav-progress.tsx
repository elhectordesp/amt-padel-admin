"use client";

import { AppProgressBar } from "next-nprogress-bar";

export function NavProgress() {
  return (
    <AppProgressBar
      height="2px"
      color="var(--primary)"
      options={{ showSpinner: false }}
      shallowRouting
    />
  );
}
