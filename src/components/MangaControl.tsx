import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReaderSettings, ReaderMode, KeyBindings, ImageSizing, Chapter, Page } from 'types/reader.types';
import Select from './Select';
import ThemePicker from './ThemePicker';
import 'components/MangaControl.css';
import { LeftArrowIcon, RightArrowIcon, ShareIcon, ChevronLeftIcon, ChevronRightIcon } from 'components/Icons';
import Modal from './Modal';
import HotKeys from './HotKeys';
import Share from './Share';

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
export default function MangaControl(props: Props) {
  const { readerSettings, updateReaderSettings, keyBindings, setKeyBindings, chapter, chapters, updateChapter, page, pages, updatePage, mangaType } = props;
  const [isOpenHotKeys, setIsOpenHotKeys] = useState(false);
  const [isOpenShare, setIsOpenShare] = useState(false);
  const isManga = mangaType === 'manga';
  const effectiveMode = isManga ? readerSettings.readerMode : ReaderMode.longStrip;
  const effectiveSizing = isManga ? readerSettings.imageSizing : ImageSizing.original;
  return (
    <div className="menuWrapper">
      <div className="menu-toggle-wrap" style={{ transform: readerSettings.menuOpen ? 'translateX(min(20rem, 85vw))' : 'translateX(0)' }}>
        <button type="button" aria-label={readerSettings.menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={readerSettings.menuOpen}
          onClick={() => updateReaderSettings({ menuOpen: !readerSettings.menuOpen })}
          className="menu-toggle p-2 rounded-full icon-btn">
          {readerSettings.menuOpen ? <LeftArrowIcon /> : <RightArrowIcon />}
        </button>
      </div>
      <div className={`menu glass ${readerSettings.menuOpen ? '' : 'menu-closed'}`} aria-hidden={!readerSettings.menuOpen}>
        <div>
          <p className="menu-label">Now reading</p>
          <h2 className="pt-1 text-xl font-bold leading-snug"><Link className="link-underline" to={`/manga/${props.mangafile}`}>{props.mangaName}</Link></h2>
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
            <button type="button" aria-label="Previous page" className="icon-btn" onClick={props.previousPage}><ChevronLeftIcon /></button>
            <Select id="page-select" wrapClassName="flex-1" value={page} onChange={(e) => updatePage(Number(e.currentTarget.value))}>
              {pages.map((p, i) => <option value={i} key={p.name}>{i + 1}</option>)}
            </Select>
            <button type="button" aria-label="Next page" className="icon-btn" onClick={props.nextPage}><ChevronRightIcon /></button>
          </div>
          <div aria-live="polite" className="text-sm opacity-70">Page {pages.length ? page + 1 : 0} of {pages.length}</div>
        </div>
        <div className="control">
          <label htmlFor="mode-select" className="menu-label">Reading Mode</label>
          <Select id="mode-select" wrapClassName="w-full" value={effectiveMode} disabled={!isManga}
            onChange={(e) => updateReaderSettings({ readerMode: e.currentTarget.value as ReaderMode })}>
            {Object.values(ReaderMode).filter((m) => isManga || m === ReaderMode.longStrip)
              .map((m) => <option value={m} key={m}>{m}</option>)}
          </Select>
          {!isManga && <span className="text-sm opacity-70">Long Strip is used for this type.</span>}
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
          <label htmlFor="theme-select" className="menu-label">Colour Theme</label>
          <ThemePicker id="theme-select" fullWidth value={readerSettings.colourTheme} onChange={(name) => updateReaderSettings({ colourTheme: name })} />
        </div>
        <div className="coarse-hide">
          <button type="button" onClick={() => setIsOpenHotKeys(true)} className="btn w-full">Keyboard shortcuts</button>
          <Modal title="HotKeys" isOpen={isOpenHotKeys} setIsOpen={setIsOpenHotKeys} buttonMsg="Close">
            <HotKeys settings={keyBindings} setSettings={setKeyBindings} />
          </Modal>
        </div>
        <div className="flex min-h-11 items-center text-[15px]">
          <input type="checkbox" className="switch" id="autoLoadChapter" checked={readerSettings.autoLoadChapter}
            onChange={() => updateReaderSettings({ autoLoadChapter: !readerSettings.autoLoadChapter })} />
          <label htmlFor="autoLoadChapter" className="flex min-h-11 cursor-pointer items-center px-2">Autoload next/previous chapters</label>
        </div>
        <div>
          <button type="button" className="btn w-full" onClick={() => setIsOpenShare(true)}><ShareIcon /> Share this page</button>
          <Modal title="Share" isOpen={isOpenShare} setIsOpen={setIsOpenShare} buttonMsg="Close"><Share /></Modal>
        </div>
      </div>
    </div>
  );
}
