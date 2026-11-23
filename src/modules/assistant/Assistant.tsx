import { useEffect, useRef, useState, type FormEvent } from 'react';
import { aiChat, useAiEnabled, type ChatMessage } from '../../core/data/index.ts';
import { useT, type MessageKey } from '../../core/i18n/index.ts';
import { Button, Notice } from '../../ui/index.tsx';

const STARTERS: MessageKey[] = ['assistant.starter.review', 'assistant.starter.next', 'assistant.starter.grading', 'assistant.starter.factory'];

/** A side panel to ask questions about the open style. It reads the style; it never changes it. */
export function Assistant({ styleId, onClose }: { styleId: string; onClose: () => void }) {
  const t = useT();
  const enabled = useAiEnabled();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'refused' | 'failed' | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history: ChatMessage[] = [...messages, { role: 'user', content: question }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setDraft('');
    setBusy(true);
    setProblem(null);
    let reply = '';
    const outcome = await aiChat(styleId, history, (piece) => {
      reply += piece;
      setMessages([...history, { role: 'assistant', content: reply }]);
    });
    // A reply that failed or was declined is not kept: it must not be sent back as history.
    if (outcome !== 'done') {
      setMessages(history.slice(0, -1));
      setDraft(question);
      setProblem(outcome);
    }
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <aside aria-label={t('assistant.title')} className="fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l border-stone-200 bg-white shadow-2xl sm:w-[26rem]">
      <header className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
        <h2 className="font-display text-lg">{t('assistant.title')}</h2>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
          ✕
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {enabled === false && <Notice>{t('assistant.off')}</Notice>}
        {enabled && messages.length === 0 && (
          <>
            <p className="text-stone-600">{t('assistant.intro')}</p>
            <div className="flex flex-col gap-2">
              {STARTERS.map((key) => (
                <button key={key} type="button" onClick={() => void send(t(key))} className="rounded-lg border border-stone-300 px-3 py-2 text-left hover:border-stone-900">
                  {t(key)}
                </button>
              ))}
            </div>
          </>
        )}
        {messages.map((message, index) => (
          <div
            key={index}
            data-role={message.role}
            className={`whitespace-pre-wrap rounded-lg px-3 py-2 leading-relaxed ${message.role === 'user' ? 'ml-8 bg-stone-900 text-white' : 'mr-4 bg-stone-100 text-stone-900'}`}
          >
            {message.content || t('assistant.thinking')}
          </div>
        ))}
        {problem && <Notice tone="error">{t(`assistant.${problem}`)}</Notice>}
        <div ref={end} />
      </div>

      {enabled && (
        <form onSubmit={submit} className="border-t border-stone-200 p-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
            rows={2}
            maxLength={8000}
            placeholder={t('assistant.placeholder')}
            aria-label={t('assistant.placeholder')}
            className="w-full resize-none rounded-md border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-stone-500">{t('assistant.disclaimer')}</span>
            <Button type="submit" disabled={busy || !draft.trim()}>
              {t('assistant.send')}
            </Button>
          </div>
        </form>
      )}
    </aside>
  );
}
