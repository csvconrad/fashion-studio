import { useT } from '../../core/i18n/index.ts';
import { useSession } from '../../core/data/index.ts';
import { Button, PageHeader } from '../../ui/index.tsx';
import { BrandForm } from './BrandForm.tsx';
import { useBrand } from './context.ts';

export function BrandSetup() {
  const t = useT();
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <p className="text-xs uppercase tracking-widest text-stone-500">{t('app.name')}</p>
      <h1 className="mt-2 font-display text-3xl">{t('setup.title')}</h1>
      <p className="mb-8 mt-2 text-stone-600">{t('setup.intro')}</p>
      <BrandForm submitLabel={t('setup.submit')} />
    </main>
  );
}

export function Settings() {
  const t = useT();
  const brand = useBrand();
  const logout = useSession((s) => s.logout);
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('settings.title')} />
      <BrandForm key={brand.id} brand={brand} submitLabel={t('common.save')} />
      {/* The sidebar holds this action on wide screens. */}
      <div className="mt-10 border-t border-stone-200 pt-6 md:hidden">
        <Button variant="secondary" onClick={() => void logout()}>
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
}
