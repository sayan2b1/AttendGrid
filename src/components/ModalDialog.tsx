'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalDialogProps {
  open: boolean;
  labelledBy: string;
  onClose?: () => void;
  closeDisabled?: boolean;
  panelClassName?: string;
  backdropClassName?: string;
  children: ReactNode;
}

/**
 * Portals modal overlays directly into document.body so ancestor filters
 * (such as sticky headers with backdrop-blur) never clip or trap fixed dialogs.
 */
export function ModalDialog({
  open,
  labelledBy,
  onClose,
  closeDisabled = false,
  panelClassName = 'max-w-lg sm:p-6',
  backdropClassName = 'bg-slate-900/50 dark:bg-black/75',
  children,
}: ModalDialogProps) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !onClose || closeDisabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, closeDisabled]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center p-0 backdrop-blur-xs sm:items-center sm:p-4 ${backdropClassName}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={(event) => {
        if (event.target === event.currentTarget && onClose && !closeDisabled) {
          onClose();
        }
      }}
    >
      <div
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900 ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
