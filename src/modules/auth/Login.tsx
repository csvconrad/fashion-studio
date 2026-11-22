import { useState, type FormEvent } from 'react';
import { useSession } from '../../core/data/index.ts';
import { useT } from '../../core/i18n/index.ts';
import { Button, Field, Notice, inputClass } from '../../ui/index.tsx';

export function Login() {
  const t = useT();
  const login = useSession((s) => s.login);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'invalid' | 'locked' | 'error' | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await login(password);
    setBusy(false);
    setFailure(result === 'ok' ? null : result);
  }

  return (
    <main className="flex min-h-full items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5">
        <div>
          <h1 className="font-display text-4xl">{t('app.name')}</h1>
          <p className="mt-2 text-stone-600">{t('login.subtitle')}</p>
        </div>
        <Field label={t('login.password')}>
          <input
            className={inputClass}
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {failure && <Notice tone="error">{t(`login.${failure}`)}</Notice>}
        <Button type="submit" disabled={busy} className="w-full">
          {t('login.submit')}
        </Button>
      </form>
    </main>
  );
}
