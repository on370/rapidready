import React from 'react';
import { useTranslation } from 'react-i18next';

export interface SettingsNavSection {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface SettingsNavSidebarProps {
  sections: SettingsNavSection[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function SettingsNavSidebar({ sections, activeId, onSelect }: SettingsNavSidebarProps) {
  const { t } = useTranslation('settings');

  return (
    <nav
      aria-label={t('nav.title')}
      className="hidden md:flex w-52 shrink-0 flex-col border-r border-app-border bg-app-panel/40 px-3 py-6 overflow-y-auto select-none"
    >
      <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-txt-tertiary">
        {t('nav.title')}
      </div>
      <div className="flex flex-col gap-0.5">
        {sections.map((section) => {
          const isActive = section.id === activeId;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => onSelect(section.id)}
              aria-current={isActive ? 'location' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                isActive
                  ? 'bg-accent/15 text-accent font-medium'
                  : 'text-txt-secondary hover:text-txt-primary hover:bg-app-hover/60'
              }`}
            >
              <span className="shrink-0 flex items-center justify-center">
                {section.icon}
              </span>
              <span className="truncate">{section.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
