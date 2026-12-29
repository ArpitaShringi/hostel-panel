"use client";

import type { ReactNode } from "react";

export function ErrorText({ children }: { children?: string }) {
  return children ? <p role="alert" className="text-red-700">{children}</p> : null;
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-gray-700">{label}</span>
      {children}
    </label>
  );
}
