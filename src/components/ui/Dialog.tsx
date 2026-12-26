"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A native modal dialog: focus stays inside, Escape closes, focus returns to the opener.
 * look="wide" is for video. look="sheet" slides up from the bottom on a phone and is a side panel on a wide screen.
 */
export function Dialog({ open, onClose, title, children, footer, look = "dialog" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; look?: "dialog" | "sheet" | "wide" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const used = useRef(false);
  used.current ||= open;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // The browser closes it first: that gives the focus back, also when the owner takes the whole dialog out of the page.
  const leave = () => {
    ref.current?.close();
    onClose();
  };
  // A page can hold a button with a dialog for every poster: nothing is in the page until one opens.
  if (!used.current) return null;
  return (
    <dialog
      ref={ref}
      className={`ui-dialog ui-dialog-${look}`}
      aria-labelledby={heading}
      // The browser reports "close" a moment later. Somebody who presses Enter right after Escape has it open again by then.
      onCancel={(event) => { if (event.target === ref.current) { event.preventDefault(); leave(); } }}
      onClose={() => { if (!ref.current?.open) onClose(); }}
      onClick={(event) => event.target === ref.current && leave()}
    >
      {open ? (
        <div className="ui-dialog-body">
          <div className="ui-dialog-head">
            <h2 id={heading}>{title}</h2>
            <button type="button" className="ui-icon-btn" onClick={leave} aria-label="Close">
              <X aria-hidden="true" size={22} />
            </button>
          </div>
          <div className="ui-dialog-content">{children}</div>
          {footer ? <div className="ui-dialog-foot">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
