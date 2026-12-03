'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import {
  useTheme,
  type ThemePreference,
} from '@/components/theme/ThemeProvider';

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  title: string;
  icon: typeof Monitor;
}> = [
  {
    value: 'system',
    label: 'System',
    title: 'Use system theme (auto)',
    icon: Monitor,
  },
  {
    value: 'light',
    label: 'Light',
    title: 'Light theme',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Dark',
    title: 'Dark theme',
    icon: Moon,
  },
];

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label={`Theme mode (active: ${theme === 'system' ? `System (${resolvedTheme})` : theme})`}
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800/80"
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = theme === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setTheme(option.value)}
            aria-label={option.title}
            aria-pressed={active}
            title={option.title}
            className={`inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition sm:px-2.5 sm:py-1.5 ${
              active
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
