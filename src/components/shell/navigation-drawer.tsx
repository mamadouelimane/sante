"use client";

import { useId, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

export function NavigationDrawer({ label, closeLabel, children }: { label: string; closeLabel: string; children: ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null);
  const title = useId();

  return (
    <div className="staff-mobile-menu">
      <button type="button" className="staff-menu-toggle" aria-label={label} aria-haspopup="dialog"
        onClick={() => panel.current?.showModal()}><Icon name="menu" /></button>
      <dialog ref={panel} aria-labelledby={title} className="staff-drawer staff-sidebar"
        onClick={(event) => {
          if (event.target === event.currentTarget || (
            event.target instanceof Element && event.target.closest("a[href]")
            && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
          )) panel.current?.close();
        }}>
        <div className="staff-drawer-panel">
          <div className="staff-drawer-header">
            <b id={title}>{label}</b>
            <button type="button" autoFocus onClick={() => panel.current?.close()} aria-label={closeLabel}>×</button>
          </div>
          {children}
        </div>
      </dialog>
    </div>
  );
}
