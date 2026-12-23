import React from 'react';

export type IconName =
  | 'home' | 'building' | 'users' | 'map' | 'team' | 'palette' | 'whistle' | 'apple' | 'book' | 'chevron' | 'rail' | 'plus' | 'exit' | 'money' | 'tag' | 'bell';

const PATHS: Record<IconName, React.ReactNode> = {
  home: <><path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/></>,
  users: <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.8 2.5 3.2 5.2"/></>,
  map: <><path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></>,
  team: <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2M3 12h18"/></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-1 1.1-2-.6-1.3.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4C21 6.9 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/></>,
  whistle: <><circle cx="9" cy="14" r="5"/><path d="M12.5 10.5 21 6v4l-6.6 2.6"/></>,
  apple: <><path d="M12 7c-1.5-1.3-6-1.6-6 4 0 4.5 3 9 5 9 .6 0 .8-.3 1-.3s.4.3 1 .3c2 0 5-4.5 5-9 0-5.6-4.5-5.3-6-4z"/><path d="M12 7c0-2 1-3.5 3-4"/></>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/></>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  rail: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  exit: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/></>,
  tag: <><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/></>,
  money: <><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v5M17.5 9.5v5"/></>,
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ?? 'icon'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
