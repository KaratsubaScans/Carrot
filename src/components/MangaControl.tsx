import { Suspense, lazy, memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReaderSettings, ReaderMode, KeyBindings, ImageSizing, Chapter, Page } from 'types/reader.types';
import Select from './Select';
const ThemePicker = lazy(() => import('./ThemePicker'));
import 'components/MangaControl.css';
import { LeftArrowIcon, RightArrowIcon, ShareIcon, ChevronLeftIcon, ChevronRightIcon } from 'components/Icons';
const Modal = lazy(() => import('./Modal'));
const HotKeys = lazy(() => import('./HotKeys'));
const Share = lazy(() => import('./Share'));

type Props = {
  mangaName: string; mangafile: string; mangaType?: string;
  readerSettings: ReaderSettings;
  updateReaderSettings: (s: Partial<ReaderSettings>) => void;
  keyBindings: KeyBindings;
  setKeyBindings: (s: Partial<KeyBindings>) => void;
  chapters: Chapter[]; chapter: number;
  nextChapter: () => void; previousChapter: () => void; updateChapter: (n: number) => void;
  page: number; pages: Page[];
  nextPage: () => void; previousPage: () => void; updatePage: (n: number) => void;
};
function MangaControl(props: Props) {
  const { readerSettings, updateReaderSettings, keyBindings, setKeyBindings, chapter, chapters, updateChapter, page, pages, updatePage, mangaType } = props;
  const [isOpenHotKeys, setIsOpenHotKeys] = useState(false);
  const [isOpenShare, setIsOpenShare] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const open = readerSettings.menuOpen;
  // inert while closed: focusable children leave tab order + a11y tree.
  useEffect(() => {
    const el = menuRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) el.inert = !open;
    if (!open && el?.contains(document.activeElement)) toggleRef.current?.focus();
  }, [open]);
  const closeMenu = () => {
    updateReaderSettings({ menuOpen: false });
    toggleRef.current?.focus();
  };
  // The open menu is a fixed opaque 20rem overlay; tab order runs
  // toggle -> menu controls -> end-card buttons, so at common widths
  // keyboard focus lands on end-card controls entirely underneath it
  // (WCAG 2.4.11 Focus Not Obscured). Close the menu when keyboard
  // focus leaves it for page content. Pointer users are untouched
  // (clicking content keeps the menu; auto-hide stays removed), and
  // focus into a dialog/listbox (portalled outside the menu DOM) or
  // back to the toggle never closes it.
  const keyboardModality = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab') keyboardModality.current = true; };
    const onPointer = () => { keyboardModality.current = false; };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
  const onMenuBlur = (e: React.FocusEvent) => {
    if (!open || !keyboardModality.current) return;
    const next = e.relatedTarget as HTMLElement | null;
    if (!next) return; // focus to body/browser UI: not content
    if (menuRef.current?.contains(next) || toggleRef.current === next) return;
    if (next.closest('[role="dialog"], [role="listbox"], [role="option"]')) return;
    if (document.querySelector('[role="dialog"], [role="listbox"]')) return;
    // Focus is already on the content control; closing must not move
    // it (the inert effect only refocuses the toggle when focus is
    // still inside the menu).
    updateReaderSettings({ menuOpen: false });
  };
  // Prev/next page buttons disable themselves when the click lands on
  // the first/last page; without a successor, keyboard focus drops to
  // <body> and tab order restarts. Hand focus to the page select.
  const pageStep = (dir: 1 | -1) => () => {
    if (dir < 0) props.previousPage(); else props.nextPage();
    const landsOnBound = dir < 0 ? page - 1 <= 0 : page + 1 >= pages.length - 1;
    if (landsOnBound) document.getElementById('page-select')?.focus({ preventScroll: true });
  };
  const isManga = mangaType === 'manga';
  const effectiveMode = isManga ? readerSettings.readerMode : ReaderMode.longStrip;
  const effectiveSizing = isManga ? readerSettings.imageSizing : ImageSizing.original;
  return (
    <div className="menuWrapper">
      {/* Toggle travel matches the menu width (MangaControl.css .menu):
          capped so left offset + travel + 44px button + focus halo
          stays inside a 320px viewport instead of clipping ~4px. */}
      <div className="menu-toggle-wrap" style={{ transform: readerSettings.menuOpen ? 'translateX(min(20rem, calc(100vw - 4rem)))' : 'translateX(0)' }}>
        <button ref={toggleRef} type="button" aria-label={readerSettings.menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={readerSettings.menuOpen} aria-controls="reader-menu"
          onClick={() => updateReaderSettings({ menuOpen: !readerSettings.menuOpen })}
          onKeyDown={(e) => { if (e.key === 'Escape' && open && !document.querySelector('[role="dialog"]')) { e.stopPropagation(); closeMenu(); } }}
          className="menu-toggle p-2 rounded-full icon-btn">
          {readerSettings.menuOpen ? <LeftArrowIcon /> : <RightArrowIcon />}
        </button>
      </div>
      <div ref={menuRef} id="reader-menu" role="region" aria-label="Reader menu"
        onBlur={onMenuBlur}
        onKeyDown={(e) => { if (e.key === 'Escape' && open && !document.querySelector('[role="dialog"]')) { e.stopPropagation(); closeMenu(); } }}
        className={`menu glass ${readerSettings.menuOpen ? '' : 'menu-closed'}`}>
        <div>
          <p className="menu-label">Now reading</p>
          <p className="pt-1 text-xl font-bold leading-snug"><Link className="link-underline" to={`/manga/${props.mangafile}/`}>{props.mangaName}</Link></p>
        </div>
        <div className="control">
          <label htmlFor="chapter-select" className="menu-label">Chapter</label>
          <div className="control-title">
            <button type="button" aria-label="Previous chapter" className="icon-btn" disabled={chapter <= 0} onClick={props.previousChapter}><ChevronLeftIcon /></button>
            <Select id="chapter-select" wrapClassName="flex-1" value={chapter} onChange={(e) => updateChapter(Number(e.currentTarget.value))}>
              {chapters.map((c, i) => <option value={i} key={c.name}>{c.label}</option>)}
            </Select>
            <button type="button" aria-label="Next chapter" className="icon-btn" disabled={chapter >= chapters.length - 1} onClick={props.nextChapter}><ChevronRightIcon /></button>
          </div>
        </div>
        <div className="control">
          <label htmlFor="page-select" className="menu-label">Page</label>
          <div className="control-title">
            <button type="button" aria-label="Previous page" className="icon-btn" disabled={page <= 0} onClick={pageStep(-1)}><ChevronLeftIcon /></button>
            <Select id="page-select" wrapClassName="flex-1" value={page} onChange={(e) => updatePage(Number(e.currentTarget.value))}>
              {pages.map((p, i) => <option value={i} key={p.name}>{i + 1}</option>)}
            </Select>
            <button type="button" aria-label="Next page" className="icon-btn" disabled={pages.length === 0 || page >= pages.length - 1} onClick={pageStep(1)}><ChevronRightIcon /></button>
          </div>
          <div className="text-sm text-muted">Page {pages.length ? page + 1 : 0} of {pages.length}</div>
        </div>
        <div className="control">
          <label htmlFor="mode-select" className="menu-label">Reading Mode</label>
          <Select id="mode-select" wrapClassName="w-full" value={effectiveMode} disabled={!isManga}
            onChange={(e) => updateReaderSettings({ readerMode: e.currentTarget.value as ReaderMode })}>
            {Object.values(ReaderMode).filter((m) => isManga || m === ReaderMode.longStrip)
              .map((m) => <option value={m} key={m}>{m}</option>)}
          </Select>
          {!isManga && <span className="text-sm text-muted">Long Strip is used for this type.</span>}
        </div>
        <div className="control">
          <label htmlFor="sizing-select" className="menu-label">Image Size</label>
          <Select id="sizing-select" wrapClassName="w-full" value={effectiveSizing} disabled={!isManga}
            onChange={(e) => updateReaderSettings({ imageSizing: e.currentTarget.value as ImageSizing })}>
            {Object.values(ImageSizing).filter((s) => isManga || s === ImageSizing.original)
              .map((s) => <option value={s} key={s}>{s}</option>)}
          </Select>
        </div>
        <div className="control">
          <span id="theme-select-label" className="menu-label">Colour Theme</span>
          <Suspense fallback={<span aria-hidden="true" className="dropdown flex w-full items-center gap-2 pr-8 text-left"><span className="flex-1 truncate">{readerSettings.colourTheme}</span></span>}>
            <ThemePicker id="theme-select" labelledBy="theme-select-label" fullWidth value={readerSettings.colourTheme} onChange={(name) => updateReaderSettings({ colourTheme: name })} />
          </Suspense>
        </div>
        <div>
          <button type="button" onClick={() => setIsOpenHotKeys(true)} className="btn w-full">Keyboard shortcuts</button>
          {isOpenHotKeys && (
            <Suspense fallback={null}>
              <Modal title="HotKeys" isOpen={isOpenHotKeys} setIsOpen={setIsOpenHotKeys} buttonMsg="Close">
                <HotKeys settings={keyBindings} setSettings={setKeyBindings} />
              </Modal>
            </Suspense>
          )}
        </div>
        <div className="flex min-h-11 items-center text-[15px]">
          <input type="checkbox" className="switch" id="autoLoadChapter" checked={readerSettings.autoLoadChapter}
            onChange={() => updateReaderSettings({ autoLoadChapter: !readerSettings.autoLoadChapter })} />
          <label htmlFor="autoLoadChapter" className="flex min-h-11 cursor-pointer items-center px-2">Autoload next/previous chapters</label>
        </div>
        <div>
          <button type="button" className="btn w-full" onClick={() => setIsOpenShare(true)}><ShareIcon /> Share this page</button>
          {isOpenShare && (
            <Suspense fallback={null}>
              <Modal title="Share" isOpen={isOpenShare} setIsOpen={setIsOpenShare} buttonMsg="Close"><Share /></Modal>
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(MangaControl);
