import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReaderSettings, ReaderMode, KeyBindings, ImageSizing, Chapter, Page } from 'types/reader.types';
import colourThemes from 'types/theme.types';
import 'components/MangaControl.css';
import { TitleIcon, BookmarkIcon, BookOpenIcon, ColorSwatchIcon, PhotographIcon, LeftArrowIcon, RightArrowIcon, ShareIcon, ChevronLeftIcon, ChevronRightIcon } from 'components/Icons';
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
    <div className="menuWrapper no-scrollbar pr-12">
      <div className={readerSettings.menuOpen ? 'menu' : 'menu menu-closed'} aria-hidden={!readerSettings.menuOpen}>
        <div className="absolute right-0 flex justify-center items-center vertical-center mr-2 h-20 visible">
          <button type="button" aria-label={readerSettings.menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={readerSettings.menuOpen}
            onClick={() => updateReaderSettings({ menuOpen: !readerSettings.menuOpen })}
            className="bg-panelBackgroundColour p-2 shadow-lg rounded icon-btn visible">
            {readerSettings.menuOpen ? <LeftArrowIcon /> : <RightArrowIcon />}
          </button>
        </div>
        <div>
          <TitleIcon className="float-left mr-2" />
          <div className="heading"><Link to={`/manga/${props.mangafile}`}>{props.mangaName}</Link></div>
        </div>
        <div className="control">
          <div className="control-title"><BookmarkIcon /><label htmlFor="chapter-select" className="title">Chapter</label></div>
          <div className="control-title">
            <button type="button" aria-label="Previous chapter" className="icon-btn" disabled={chapter <= 0} onClick={props.previousChapter}><ChevronLeftIcon /></button>
            <select id="chapter-select" className="subtitle dropdown flex-grow" value={chapter} onChange={(e) => updateChapter(Number(e.currentTarget.value))}>
              {chapters.map((c, i) => <option className="subtitle" value={i} key={c.name}>{c.label}</option>)}
            </select>
            <button type="button" aria-label="Next chapter" className="icon-btn" disabled={chapter >= chapters.length - 1} onClick={props.nextChapter}><ChevronRightIcon /></button>
          </div>
        </div>
        <div className="control">
          <div className="control-title"><BookmarkIcon /><label htmlFor="page-select" className="title">Page</label></div>
          <div className="control-title">
            <button type="button" aria-label="Previous page" className="icon-btn" onClick={props.previousPage}><ChevronLeftIcon /></button>
            <select id="page-select" className="subtitle dropdown flex-grow" value={page} onChange={(e) => updatePage(Number(e.currentTarget.value))}>
              {pages.map((p, i) => <option className="subtitle" value={i} key={p.name}>{i + 1}</option>)}
            </select>
            <button type="button" aria-label="Next page" className="icon-btn" onClick={props.nextPage}><ChevronRightIcon /></button>
          </div>
          <div aria-live="polite" className="subtitle">Page {pages.length ? page + 1 : 0} of {pages.length}</div>
        </div>
        <div className="control">
          <div className="control-title"><BookOpenIcon /><label htmlFor="mode-select" className="title">Reading Mode</label></div>
          <select id="mode-select" className="subtitle dropdown" value={effectiveMode} disabled={!isManga}
            onChange={(e) => updateReaderSettings({ readerMode: e.currentTarget.value as ReaderMode })}>
            {Object.values(ReaderMode).filter((m) => isManga || m === ReaderMode.longStrip)
              .map((m) => <option className="subtitle" value={m} key={m}>{m}</option>)}
          </select>
          {!isManga && <span className="subtitle">Long Strip is used for this type.</span>}
        </div>
        <div className="control">
          <div className="control-title"><PhotographIcon /><label htmlFor="sizing-select" className="title">Image Size</label></div>
          <select id="sizing-select" className="subtitle dropdown" value={effectiveSizing} disabled={!isManga}
            onChange={(e) => updateReaderSettings({ imageSizing: e.currentTarget.value as ImageSizing })}>
            {Object.values(ImageSizing).filter((s) => isManga || s === ImageSizing.original)
              .map((s) => <option className="subtitle" value={s} key={s}>{s}</option>)}
          </select>
        </div>
        <div className="control">
          <div className="control-title"><ColorSwatchIcon /><label htmlFor="theme-select" className="title">Colour Theme</label></div>
          <select id="theme-select" className="subtitle dropdown w-full" value={readerSettings.colourTheme}
            onChange={(e) => updateReaderSettings({ colourTheme: e.currentTarget.value })}>
            {Object.keys(colourThemes).map((t) => <option className="subtitle" value={t} key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <button type="button" onClick={() => setIsOpenHotKeys(true)} className="bg-backgroundColour text-secondaryColour rounded py-2 px-4 min-h-11 hover:bg-primaryColour hover:text-panelBackgroundColour">HotKeys</button>
          <Modal title="HotKeys" isOpen={isOpenHotKeys} setIsOpen={setIsOpenHotKeys} buttonMsg="Close">
            <HotKeys settings={keyBindings} setSettings={setKeyBindings} />
          </Modal>
        </div>
        <div className="regular">
          <input type="checkbox" id="autoLoadChapter" checked={readerSettings.autoLoadChapter}
            onChange={() => updateReaderSettings({ autoLoadChapter: !readerSettings.autoLoadChapter })} />
          <label htmlFor="autoLoadChapter" className="px-2">Autoload next/previous chapters</label>
        </div>
        <div className="control-title">
          <button type="button" aria-label="Share this page" className="icon-btn" onClick={() => setIsOpenShare(true)}><ShareIcon /></button>
          <Modal title="Share" isOpen={isOpenShare} setIsOpen={setIsOpenShare} buttonMsg="Close"><Share /></Modal>
        </div>
      </div>
    </div>
  );
}
