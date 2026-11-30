'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyCodeButtonProps {
  code: string;
  label?: string;
}

export function CopyCodeButton({ code, label }: CopyCodeButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard permissions are blocked.
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={label ? `Copy ${label}` : `Copy ${code}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold tracking-wider text-slate-800 transition hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700"
    >
      <span>{code}</span>
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
      )}
    </button>
  );
}
