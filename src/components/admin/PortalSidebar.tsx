/**
 * STS Management System
 * Shared navigation for the admin and coordinator portals.
 *
 * - lg and up: a permanent sidebar that stays in view while the page scrolls.
 * - Below lg: an off-canvas drawer opened from the header's menu button. It closes on
 *   selection, on Escape and on a tap outside, and locks page scrolling while open.
 * - Groups open automatically when they contain the current page, and a quick filter
 *   narrows long menus (matching groups open while filtering).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export type PortalNavLeaf<T extends string> = {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

export type PortalNavGroup<T extends string> = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  children: PortalNavLeaf<T>[];
};

export type PortalNavItem<T extends string> = PortalNavLeaf<T> | PortalNavGroup<T>;

export type PortalNavSection<T extends string> = {
  title?: string;
  items: PortalNavItem<T>[];
};

const isGroup = <T extends string>(item: PortalNavItem<T>): item is PortalNavGroup<T> =>
  'children' in item;

type PortalSidebarProps<T extends string> = {
  /** Used for the navigation's accessible name; not shown on screen. */
  title: string;
  sections: PortalNavSection<T>[];
  activeTab: T;
  onSelect: (tab: T) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
};

export function PortalSidebar<T extends string>({
  title,
  sections,
  activeTab,
  onSelect,
  mobileOpen,
  onCloseMobile
}: PortalSidebarProps<T>) {
  const [query, setQuery] = useState('');
  const activeGroupId = useMemo(() => {
    for (const section of sections) {
      for (const item of section.items) {
        if (isGroup(item) && item.children.some(child => child.id === activeTab)) return item.id;
      }
    }
    return null;
  }, [sections, activeTab]);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(activeGroupId ? [activeGroupId] : []));

  // Keep the group holding the current page open, even when the page changes from elsewhere.
  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups(current => (current.has(activeGroupId) ? current : new Set(current).add(activeGroupId)));
  }, [activeGroupId]);

  // Drawer: Escape closes it and the page behind it does not scroll.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseMobile(); };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const previousOverflow = document.body.style.overflow;
    if (!desktop.matches) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen, onCloseMobile]);

  const normalizedQuery = query.trim().toLowerCase();
  const matches = (label: string) => !normalizedQuery || label.toLowerCase().includes(normalizedQuery);

  const filteredSections = sections
    .map(section => ({
      ...section,
      items: section.items
        .map(item => {
          if (!isGroup(item)) return matches(item.label) ? item : null;
          if (matches(item.label)) return item;
          const children = item.children.filter(child => matches(child.label));
          return children.length ? { ...item, children } : null;
        })
        .filter((item): item is PortalNavItem<T> => item !== null)
    }))
    .filter(section => section.items.length > 0);

  const select = (tab: T) => {
    onSelect(tab);
    setQuery('');
    onCloseMobile();
  };

  const toggleGroup = (id: string) => {
    setOpenGroups(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const leafButton = (leaf: PortalNavLeaf<T>, nested = false) => {
    const active = leaf.id === activeTab;
    const Icon = leaf.icon;
    return (
      <button
        key={leaf.id}
        type="button"
        onClick={() => select(leaf.id)}
        aria-current={active ? 'page' : undefined}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
          active
            ? nested
              ? 'bg-emerald-50 font-semibold text-emerald-800'
              : 'bg-emerald-700 font-semibold text-white shadow-sm'
            : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? (nested ? 'text-emerald-700' : 'text-white') : 'text-slate-400'}`} />
        <span className="min-w-0 flex-1 truncate">{leaf.label}</span>
      </button>
    );
  };

  const panel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-3 pb-2 pt-4">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Find a page</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Find a page…"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
          />
        </label>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-6" aria-label={`${title} navigation`}>
        {filteredSections.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-slate-500">No pages match “{query.trim()}”.</p>
        )}
        {filteredSections.map((section, index) => (
          <div key={section.title || index} className="pt-3">
            {section.title && (
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{section.title}</p>
            )}
            <div className="space-y-0.5">
              {section.items.map(item => {
                if (!isGroup(item)) return leafButton(item);
                const Icon = item.icon;
                const containsActive = item.children.some(child => child.id === activeTab);
                const expanded = Boolean(normalizedQuery) || openGroups.has(item.id);
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(item.id)}
                      aria-expanded={expanded}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                        containsActive ? 'font-semibold text-emerald-800' : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`h-[18px] w-[18px] shrink-0 ${containsActive ? 'text-emerald-700' : 'text-slate-400'}`} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                    {expanded && (
                      <div className="ml-[22px] mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
                        {item.children.map(child => leafButton(child, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="hidden lg:sticky lg:top-20 lg:block lg:h-[calc(100vh-5rem)] lg:w-72 lg:shrink-0 lg:border-r lg:border-slate-200 lg:bg-white">
        {panel}
      </aside>

      {/* Phones and tablets */}
      <div className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`} aria-hidden={!mobileOpen}>
        <button
          type="button"
          tabIndex={mobileOpen ? 0 : -1}
          aria-label="Close navigation"
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-slate-950/40 backdrop-blur-[1px] transition-opacity duration-200 ${mobileOpen ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={`${title} navigation`}
          className={`absolute inset-y-0 left-0 w-[min(20rem,85vw)] bg-white shadow-2xl transition-transform duration-200 ease-out ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {mobileOpen && panel}
        </aside>
      </div>
    </>
  );
}
