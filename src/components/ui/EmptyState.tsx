'use client';

import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
}

/** What a page shows when there is nothing to show: an icon, what is missing and why. */
export function EmptyState({ icon: Icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="w-12 h-12 rounded-xl border border-border flex items-center justify-center mb-4">
        <Icon className="w-6 h-6" style={{ color: 'var(--border-bright)' }} />
      </div>
      <h3 className="text-sm font-semibold text-text mb-1">{title}</h3>
      <p className="text-xs text-text-muted max-w-xs leading-relaxed">{description}</p>
    </div>
  );
}
