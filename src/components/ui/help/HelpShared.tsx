import React from 'react';
import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../i18n';
import { isMac } from '../../../utils/platform';
import { Command, ArrowBigUp, Lightbulb, Info } from 'lucide-react';

interface KbdProps {
  keys: string[];
}

export function Kbd({ keys }: KbdProps) {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <span className="inline-flex items-center gap-1 mx-0.5 select-none">
      {keys.map((k, i) => {
        if (k === '|') {
          return (
            <span key={i} className="text-txt-tertiary text-xs px-0.5 font-normal">
              /
            </span>
          );
        }

        let label: React.ReactNode = k;
        let title: string | undefined = undefined;
        if (k === 'Cmd') {
          label = isMac ? <Command className="w-3 h-3 inline" /> : (isEn ? 'Ctrl' : 'Strg');
          title = isMac ? 'Command (⌘)' : undefined;
        } else if (k === 'Ctrl') {
          label = isMac ? '⌃' : (isEn ? 'Ctrl' : 'Strg');
          title = isMac ? 'Control (⌃)' : undefined;
        } else if (k === 'Shift') {
          label = isMac ? <ArrowBigUp className="w-3 h-3 inline" /> : (isEn ? 'Shift' : 'Umschalt');
          title = isMac ? 'Shift (⇧)' : undefined;
        } else if (k === 'Opt' || k === 'Alt') {
          label = isMac ? '⌥' : 'Alt';
          title = isMac ? 'Option (⌥)' : undefined;
        } else if (k === 'Space') {
          label = isEn ? 'Space' : 'Leertaste';
        }

        return (
          <span
            key={i}
            title={title}
            className="min-w-[22px] px-1.5 py-0.5 rounded bg-app-deepest border border-app-border text-[11px] font-mono font-medium text-txt-secondary shadow-xs text-center inline-flex items-center justify-center"
          >
            {label}
          </span>
        );
      })}
    </span>
  );
}

interface TipBoxProps {
  title?: string;
  children: React.ReactNode;
}

export function TipBox({ title, children }: TipBoxProps) {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);
  const defaultTitle = isEn ? 'Pro Tip' : 'Praxis-Tipp';

  return (
    <div className="border-l-2 border-accent bg-accent/5 rounded-r-lg px-3.5 py-2.5 flex gap-2.5 text-[13px] text-txt-secondary leading-relaxed my-4">
      <Lightbulb className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="font-semibold text-accent text-xs">{title || defaultTitle}</span>
        <div className="text-[12.5px] leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

interface InfoBoxProps {
  title?: string;
  children: React.ReactNode;
}

export function InfoBox({ title, children }: InfoBoxProps) {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);
  const defaultTitle = isEn ? 'Note' : 'Hinweis';

  return (
    <div className="border-l-2 border-app-border bg-app-card/40 rounded-r-lg px-3.5 py-2.5 flex gap-2.5 text-[13px] text-txt-secondary leading-relaxed my-4">
      <Info className="w-4 h-4 text-txt-tertiary flex-shrink-0 mt-0.5" />
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="font-semibold text-txt-primary text-xs">{title || defaultTitle}</span>
        <div className="text-[12.5px] leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  badge?: string;
}

export function SectionHeading({ title, subtitle, badge }: SectionHeadingProps) {
  return (
    <div className="border-b border-app-border/60 pb-3.5 mb-5">
      <div className="flex items-center gap-2.5 flex-wrap">
        <h2 className="text-lg font-bold tracking-tight text-txt-primary">{title}</h2>
        {badge && (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-accent/15 text-accent border border-accent/30 font-semibold">
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="text-[13px] text-txt-tertiary mt-1.5 leading-relaxed">{subtitle}</p>
      )}
    </div>
  );
}

interface SubHeadingProps {
  icon?: React.ReactNode;
  title: string;
  badge?: string;
}

export function SubHeading({ icon, title, badge }: SubHeadingProps) {
  return (
    <h3 className="text-sm font-semibold text-txt-primary mt-6 mb-2 flex items-center gap-2">
      {icon && <span className="text-accent flex-shrink-0">{icon}</span>}
      <span>{title}</span>
      {badge && (
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-accent/10 text-accent font-medium">
          {badge}
        </span>
      )}
    </h3>
  );
}

interface DocParagraphProps {
  children: React.ReactNode;
  className?: string;
}

export function DocParagraph({ children, className = '' }: DocParagraphProps) {
  return (
    <p className={`text-[13px] text-txt-secondary leading-relaxed ${className}`}>
      {children}
    </p>
  );
}

interface DocListProps {
  children: React.ReactNode;
  className?: string;
}

export function DocList({ children, className = '' }: DocListProps) {
  return <ul className={`space-y-2 my-2.5 ${className}`}>{children}</ul>;
}

interface DocListItemProps {
  label?: React.ReactNode;
  children: React.ReactNode;
}

export function DocListItem({ label, children }: DocListItemProps) {
  return (
    <li className="text-[13px] text-txt-secondary leading-relaxed flex gap-2.5 items-start">
      <span className="w-1 h-1 rounded-full bg-txt-tertiary/70 flex-shrink-0 mt-[9px]" />
      <div className="min-w-0">
        {label && <strong className="font-semibold text-txt-primary mr-1.5">{label}</strong>}
        {children}
      </div>
    </li>
  );
}

export interface DocTableRow {
  cells: React.ReactNode[];
}

interface DocTableProps {
  headers: React.ReactNode[];
  rows: DocTableRow[];
  className?: string;
}

export function DocTable({ headers, rows, className = '' }: DocTableProps) {
  return (
    <div className={`my-3 overflow-x-auto ${className}`}>
      <table className="w-full text-left border-collapse text-[12.5px]">
        <thead>
          <tr className="border-b border-app-border/70 text-[11px] font-semibold uppercase tracking-wider text-txt-tertiary">
            {headers.map((h, i) => (
              <th key={i} className="py-1.5 pr-4 last:pr-0 font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-app-border/40">
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.cells.map((cell, ci) => (
                <td
                  key={ci}
                  className="py-2 pr-4 last:pr-0 text-txt-secondary align-top leading-relaxed"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface FeatureCardProps {
  icon: React.ReactNode;
  title: string;
  badge?: string;
  children: React.ReactNode;
}

export function FeatureCard({ icon, title, badge, children }: FeatureCardProps) {
  return (
    <div className="p-3.5 bg-app-card border border-app-border rounded-xl flex flex-col gap-2 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-txt-primary font-semibold text-xs">
          <span className="text-accent">{icon}</span>
          <span>{title}</span>
        </div>
        {badge && (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 font-semibold whitespace-nowrap">
            {badge}
          </span>
        )}
      </div>
      <div className="text-xs text-txt-secondary leading-relaxed">{children}</div>
    </div>
  );
}

interface StepRowProps {
  step: number;
  title: string;
  description: React.ReactNode;
}

export function StepRow({ step, title, description }: StepRowProps) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="w-6 h-6 rounded-full bg-accent/12 text-accent font-semibold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
        {step}
      </div>
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[13px] font-semibold text-txt-primary">{title}</span>
        <div className="text-[13px] text-txt-secondary leading-relaxed">{description}</div>
      </div>
    </div>
  );
}
