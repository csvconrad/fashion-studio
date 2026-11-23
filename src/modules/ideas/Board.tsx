import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { deleteRecord, linkPreview, patchRecord, saveRecord, uploadFile, useRecords, type Entity } from '../../core/data/index.ts';
import { prepareImage, samplePixels } from '../../core/images.ts';
import { useT } from '../../core/i18n/index.ts';
import { extractPalette, readableOn } from '../../core/palette.ts';
import { Button, Notice, QueryState } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';

type Item = Entity<'boardItem'>;
type Draft = Omit<Item, 'createdAt' | 'updatedAt'>;

const isHttpUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

function useWideScreen(): boolean {
  const query = '(min-width: 768px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setWide(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return wide;
}

function ItemBody({ item, onSave }: { item: Item; onSave: (patch: Partial<Draft>) => void }) {
  const t = useT();
  if (item.kind === 'image') {
    return <img src={item.content} alt={item.label} draggable={false} className="h-full w-full rounded-md object-cover" />;
  }
  if (item.kind === 'note') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden rounded-md bg-amber-100">
        {/* The text area keeps the pointer for typing; this strip is where the note is grabbed. */}
        <div aria-hidden="true" className="h-4 shrink-0 bg-amber-200" />
        <textarea
        defaultValue={item.content}
        onBlur={(e) => e.target.value !== item.content && onSave({ content: e.target.value })}
        onPointerDown={(e) => e.stopPropagation()}
        placeholder={t('ideas.notePlaceholder')}
        aria-label={t('ideas.note')}
        maxLength={4000}
        className="min-h-0 w-full flex-1 resize-none bg-transparent p-3 text-sm text-stone-800 placeholder:text-stone-500 focus:outline-none"
        />
      </div>
    );
  }
  if (item.kind === 'link') {
    return (
      <a
        href={isHttpUrl(item.content) ? item.content : undefined}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        className="flex h-full w-full flex-col overflow-hidden rounded-md border border-stone-300 bg-white text-sm hover:border-stone-900"
      >
        {item.preview && <img src={item.preview} alt="" draggable={false} className="min-h-0 w-full flex-1 object-cover" />}
        <span className="flex shrink-0 flex-col justify-center p-3">
          <span className="text-xs uppercase tracking-wider text-stone-500">{hostOf(item.content)}</span>
          <span className="truncate font-medium underline">{item.label || hostOf(item.content)}</span>
        </span>
      </a>
    );
  }
  return (
    <div
      className="flex h-full w-full flex-col justify-end rounded-md border border-stone-200 p-2 text-xs font-medium"
      style={{ background: item.content, color: readableOn(item.content) }}
    >
      {item.label && <span className="truncate">{item.label}</span>}
      <span className="uppercase">{item.content}</span>
    </div>
  );
}

export function Board({ ownerId }: { ownerId: string }) {
  const t = useT();
  const brand = useBrand();
  const wide = useWideScreen();
  const query = useRecords('boardItem', { key: 'ownerId', value: ownerId });
  const library = useRecords('color', { key: 'brandId', value: brand.id });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Position of the item being dragged or resized, until it is saved.
  const [moving, setMoving] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLInputElement>(null);

  const items = query.data ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const topZ = items.reduce((max, item) => Math.max(max, item.z), 0);

  const save = (draft: Draft) => saveRecord('boardItem', draft).catch(() => setError(t('common.saveError')));
  const update = (item: Item, patch: Partial<Draft>) => patchRecord('boardItem', item.id, patch).catch(() => setError(t('common.saveError')));

  /** Where a new item goes: to the right of the latest one, or on a new row when the board is full across. */
  function nextSpot(): { x: number; y: number } {
    const gap = 24;
    const latest = items.reduce<Item | null>((last, item) => (!last || item.createdAt >= last.createdAt ? item : last), null);
    if (!latest) return { x: gap, y: gap };
    const width = boardRef.current?.clientWidth ?? 900;
    if (latest.x + latest.w + gap + 260 <= width) return { x: latest.x + latest.w + gap, y: latest.y };
    return { x: gap, y: Math.max(...items.map((item) => item.y + item.h)) + gap };
  }

  function add(kind: Item['kind'], content: string, size: { w: number; h: number }, at = nextSpot(), label = '', z = topZ + 1) {
    const id = crypto.randomUUID();
    setSelectedId(id);
    return save({ id, ownerId, kind, content, label, x: Math.round(at.x), y: Math.round(at.y), w: size.w, h: size.h, z });
  }

  /** Adds a link, then completes it with the page's own title and image when it offers them. */
  async function addLink(url: string) {
    const id = crypto.randomUUID();
    setSelectedId(id);
    const spot = nextSpot();
    await save({ id, ownerId, kind: 'link', content: url, label: '', x: Math.round(spot.x), y: Math.round(spot.y), w: 220, h: 80, z: topZ + 1 });
    const preview = await linkPreview(url);
    if (!preview.title && !preview.imageUrl) return;
    await patchRecord('boardItem', id, (current) => ({
      label: current.label || preview.title,
      ...(preview.imageUrl ? { preview: preview.imageUrl, h: 220 } : {}),
    })).catch(() => undefined);
  }

  async function addImages(files: Iterable<File>, at?: { x: number; y: number }) {
    setBusy(true);
    setError(null);
    let index = 0;
    for (const file of files) {
      try {
        const image = await prepareImage(file);
        const url = await uploadFile(image.blob);
        const w = 260;
        const spot = at ? { x: at.x + index * 28, y: at.y + index * 28 } : nextSpot();
        await add('image', url, { w, h: Math.max(20, Math.round((w * image.height) / image.width)) }, spot, '', topZ + 1 + index);
        index++;
      } catch {
        setError(t('ideas.imageError', { name: file.name }));
      }
    }
    setBusy(false);
  }

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files?.length) void addImages([...event.target.files]);
    event.target.value = '';
  }

  // Paste images, links or text straight onto the board.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea')) return;
      const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith('image/'));
      const text = event.clipboardData?.getData('text/plain').trim() ?? '';
      if (files.length > 0) void addImages(files);
      else if (isHttpUrl(text)) void addLink(text);
      else if (text) void add('note', text.slice(0, 4000), { w: 220, h: 160 });
      else return;
      event.preventDefault();
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  async function addPalette(item: Item) {
    setBusy(true);
    try {
      const palette = extractPalette(await samplePixels(item.content), 5);
      await Promise.all(
        palette.map((hex, index) =>
          add('color', hex, { w: 90, h: 90 }, { x: item.x + index * 98, y: item.y + item.h + 12 }, '', topZ + 1 + index),
        ),
      );
      setSelectedId(item.id);
    } catch {
      setError(t('ideas.paletteError'));
    }
    setBusy(false);
  }

  function addToLibrary(item: Item) {
    saveRecord('color', {
      id: crypto.randomUUID(),
      brandId: brand.id,
      // The caption field may hold a name that is still being saved.
      name: captionRef.current?.value.trim() || item.label || item.content.toUpperCase(),
      hex: item.content,
      reference: '',
    }).catch(() => setError(t('common.saveError')));
  }

  function startMove(event: ReactPointerEvent, item: Item, mode: 'move' | 'resize') {
    if (!wide || event.button !== 0) return;
    event.stopPropagation();
    setSelectedId(item.id);
    const start = { x: event.clientX, y: event.clientY };
    const ratio = item.kind === 'image' ? item.h / item.w : null;
    let latest = { id: item.id, x: item.x, y: item.y, w: item.w, h: item.h };
    let moved = false;

    function onMove(e: PointerEvent) {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      if (mode === 'move') {
        latest = { ...latest, x: Math.max(0, item.x + dx), y: Math.max(0, item.y + dy) };
      } else {
        const w = Math.max(60, item.w + dx);
        latest = { ...latest, w, h: ratio ? Math.max(20, w * ratio) : Math.max(40, item.h + dy) };
      }
      setMoving(latest);
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) return;
      const rounded = { x: Math.round(latest.x), y: Math.round(latest.y), w: Math.round(latest.w), h: Math.round(latest.h) };
      void update(item, rounded).then(() => setMoving(null));
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  const inLibrary = (hex: string) => (library.data ?? []).some((color) => color.hex === hex);

  const actions = selected && (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-white p-2 text-sm">
      <input
        key={selected.id}
        ref={captionRef}
        defaultValue={selected.label}
        onBlur={(e) => e.target.value !== selected.label && void update(selected, { label: e.target.value })}
        placeholder={t('ideas.caption')}
        aria-label={t('ideas.caption')}
        maxLength={200}
        className="min-w-0 flex-1 rounded border border-stone-300 px-2 py-1"
      />
      {selected.kind === 'color' && (
        <input
          type="color"
          value={selected.content}
          onChange={(e) => void update(selected, { content: e.target.value })}
          aria-label={t('ideas.color')}
          className="h-8 w-10 rounded border border-stone-300"
        />
      )}
      {selected.kind === 'image' && (
        <Button variant="secondary" disabled={busy} onClick={() => void addPalette(selected)}>
          {t('ideas.extractPalette')}
        </Button>
      )}
      {selected.kind === 'color' && (
        <Button variant="secondary" disabled={inLibrary(selected.content)} onClick={() => addToLibrary(selected)}>
          {inLibrary(selected.content) ? t('ideas.inLibrary') : t('ideas.addToLibrary')}
        </Button>
      )}
      {wide && selected.z < topZ && (
        <Button variant="secondary" onClick={() => void update(selected, { z: topZ + 1 })}>
          {t('ideas.bringToFront')}
        </Button>
      )}
      <Button
        variant="danger"
        onClick={() => {
          setSelectedId(null);
          deleteRecord('boardItem', selected.id).catch(() => setError(t('common.saveError')));
        }}
      >
        {t('common.delete')}
      </Button>
    </div>
  );

  const ordered = [...items].sort((a, b) => a.z - b.z);
  const extent = items.reduce(
    (size, item) => ({ w: Math.max(size.w, item.x + item.w + 200), h: Math.max(size.h, item.y + item.h + 200) }),
    { w: 0, h: 0 },
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex cursor-pointer items-center rounded-md bg-stone-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-stone-700">
          {t('ideas.addImage')}
          <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
        </label>
        <label className="inline-flex cursor-pointer items-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-100 md:hidden">
          {t('ideas.takePhoto')}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onFiles} />
        </label>
        <Button variant="secondary" onClick={() => void add('note', '', { w: 220, h: 160 })}>
          {t('ideas.note')}
        </Button>
        <Button variant="secondary" onClick={() => setLinkDraft('')}>
          {t('ideas.link')}
        </Button>
        <Button variant="secondary" onClick={() => void add('color', '#c2410c', { w: 90, h: 90 })}>
          {t('ideas.color')}
        </Button>
      </div>

      {linkDraft !== null && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isHttpUrl(linkDraft)) return;
            void addLink(linkDraft.trim());
            setLinkDraft(null);
          }}
        >
          <input
            type="url"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            placeholder="https://"
            aria-label={t('ideas.linkUrl')}
            autoFocus
            required
            pattern="https?://.+"
            className="min-w-0 flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm"
          />
          <Button type="submit">{t('common.create')}</Button>
          <Button variant="secondary" onClick={() => setLinkDraft(null)}>
            {t('common.cancel')}
          </Button>
        </form>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      <QueryState loading={query.loading} failed={query.failed} />
      {actions}

      {query.data && items.length === 0 && (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-600">
          {wide ? t('ideas.emptyWide') : t('ideas.emptyPhone')}
        </div>
      )}

      {wide ? (
        <div
          ref={boardRef}
          data-testid="board"
          onPointerDown={() => setSelectedId(null)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const at = { x: e.clientX - rect.left + e.currentTarget.scrollLeft, y: e.clientY - rect.top + e.currentTarget.scrollTop };
            void addImages([...e.dataTransfer.files].filter((file) => file.type.startsWith('image/')), at);
          }}
          className={`relative h-[70vh] overflow-auto rounded-xl border border-stone-200 bg-[radial-gradient(circle,#d6d3d1_1px,transparent_1px)] bg-[length:24px_24px] ${items.length === 0 ? 'hidden' : ''}`}
        >
          <div style={{ width: extent.w, height: extent.h }} />
          {ordered.map((item) => {
            const box = moving?.id === item.id ? moving : item;
            const isSelected = item.id === selectedId;
            return (
              <div
                key={item.id}
                data-kind={item.kind}
                onPointerDown={(e) => startMove(e, item, 'move')}
                style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: item.z }}
                className={`absolute cursor-grab touch-none rounded-md shadow-sm ${isSelected ? 'outline-2 outline-offset-2 outline-stone-900' : ''}`}
              >
                <ItemBody item={item} onSave={(patch) => void update(item, patch)} />
                {item.kind === 'image' && item.label && (
                  <div className="absolute inset-x-0 bottom-0 truncate rounded-b-md bg-black/60 px-2 py-1 text-xs text-white">{item.label}</div>
                )}
                {isSelected && (
                  <div
                    onPointerDown={(e) => startMove(e, item, 'resize')}
                    aria-hidden="true"
                    className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-white bg-stone-900"
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="columns-2 gap-3">
          {ordered.map((item) => (
            <div
              key={item.id}
              data-kind={item.kind}
              onClick={() => setSelectedId(item.id)}
              style={{ aspectRatio: `${item.w} / ${item.h}` }}
              className={`mb-3 break-inside-avoid rounded-md ${item.id === selectedId ? 'outline-2 outline-offset-2 outline-stone-900' : ''}`}
            >
              <ItemBody item={item} onSave={(patch) => void update(item, patch)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
