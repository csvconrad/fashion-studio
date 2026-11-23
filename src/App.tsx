import { useEffect, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useRecords, useSession } from './core/data/index.ts';
import { useLocale, useLocaleStore, useT, type MessageKey } from './core/i18n/index.ts';
import { Login } from './modules/auth/Login.tsx';
import { BrandContext, useBrand } from './modules/brand/context.ts';
import { BrandSetup, Settings } from './modules/brand/pages.tsx';
import { CollectionPage, Collections } from './modules/collections/pages.tsx';
import { Glossary } from './modules/glossary/Glossary.tsx';
import { Library } from './modules/library/Library.tsx';
import { LineSheet } from './modules/linesheet/LineSheet.tsx';
import { StylePage } from './modules/styles/StylePage.tsx';
import { QueryState } from './ui/index.tsx';

const NAV: { to: string; label: MessageKey; icon: string }[] = [
  { to: '/', label: 'nav.collections', icon: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z' },
  { to: '/library', label: 'nav.library', icon: 'M4 6h16M4 12h16M4 18h16M8 4v4M14 10v4M10 16v4' },
  { to: '/glossary', label: 'nav.glossary', icon: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h6' },
  { to: '/settings', label: 'nav.settings', icon: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6' },
];

function NavIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const brand = useBrand();
  const logout = useSession((s) => s.logout);
  const { pathname } = useLocation();
  // Collections stays highlighted on collection and style pages.
  const inCollections = pathname === '/' || /^\/(collections|styles)\//.test(pathname);

  return (
    <div className="flex h-full flex-col md:flex-row print:block print:h-auto">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-stone-200 bg-white md:flex print:!hidden">
        <div className="px-5 py-6">
          <div className="font-display text-xl leading-tight">{t('app.name')}</div>
          <div className="mt-1 truncate text-xs text-stone-500">{brand.name}</div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => {
                const active = item.to === '/' ? inCollections : isActive;
                return `flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
                  active ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`;
              }}
            >
              <NavIcon path={item.icon} />
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => void logout()}
          className="m-3 rounded-md px-3 py-2 text-left text-sm text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          {t('nav.logout')}
        </button>
      </aside>

      <main className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</div>
      </main>

      <nav className="flex shrink-0 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => {
              const active = item.to === '/' ? inCollections : isActive;
              return `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${
                active ? 'text-stone-900' : 'text-stone-400'
              }`;
            }}
          >
            <NavIcon path={item.icon} />
            {t(item.label)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function Workspace() {
  const brands = useRecords('brand');
  const brand = brands.data?.[0];
  const setLocale = useLocaleStore((s) => s.setLocale);

  useEffect(() => {
    if (brand) setLocale(brand.locale);
  }, [brand, setLocale]);

  if (!brands.data) {
    return (
      <div className="p-8">
        <QueryState loading={brands.loading} failed={brands.failed} />
      </div>
    );
  }
  if (!brand) return <BrandSetup />;

  return (
    <BrandContext value={brand}>
      <Shell>
        <Routes>
          <Route path="/" element={<Collections />} />
          <Route path="/collections/:id" element={<CollectionPage />} />
          <Route path="/collections/:id/catalogue" element={<LineSheet />} />
          <Route path="/styles/:id" element={<StylePage />} />
          <Route path="/styles/:id/:step" element={<StylePage />} />
          <Route path="/library" element={<Library />} />
          <Route path="/glossary" element={<Glossary />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </BrandContext>
  );
}

export default function App() {
  const status = useSession((s) => s.status);
  const locale = useLocale();
  const t = useT();

  useEffect(() => {
    void useSession.getState().check();
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  if (status === 'loading') return <p className="p-8 text-sm text-stone-500">{t('common.loading')}</p>;
  if (status === 'out') return <Login />;
  return <Workspace />;
}
