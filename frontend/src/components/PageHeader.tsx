import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

/** Standard page heading: eyebrow, title, optional description and action. */
export function PageHeader({ eyebrow, title, description, action }: PageHeaderProps) {
  return (
    <header className="animate-panel-enter mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="kb-eyebrow">{eyebrow}</p>
        <h1 className="kb-display mt-2 text-[44px] sm:text-[64px]">{title}</h1>
        {description && <p className="mt-2 max-w-md text-[15px] text-[var(--kb-text-2)]">{description}</p>}
      </div>
      {action}
    </header>
  );
}
