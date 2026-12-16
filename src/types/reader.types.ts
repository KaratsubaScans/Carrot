export enum ReaderMode { longStrip = 'Long Strip', singlePage = 'Single Page' }
export enum ImageSizing { original = 'Original', fitWidth = 'Fit Width', fitHeight = 'Fit Height' }
export interface ReaderSettings {
  readerMode: ReaderMode; imageSizing: ImageSizing; colourTheme: string;
  menuOpen: boolean; autoLoadChapter: boolean;
  /** Persisted-settings schema version; drives one-time migrations in
   *  loadSettings. Absent in pre-versioning storage (= version 1). */
  settingsVersion: number;
}
export interface KeyBindings { previousPage: string; nextPage: string; previousChapter: string; nextChapter: string; }
export enum StorageKey { carrotSettings = 'carrotSettings', carrotTheme = 'carrotTheme', carrotKeyBindings = 'carrotKeyBindings', carrotProgress = 'carrotProgress' }
export interface Page { name: string }
export interface Chapter { name: string; label: string }
export interface Metadata { title: string; group?: string; author?: string; description?: string; cover_image?: string; url?: string; type?: string; original?: boolean; }
export interface Progress {
  chapter: number; page: number; updatedAt: number;
  /** Chapter directory name at save time: re-anchors the index if
   *  chapters are inserted/renumbered later. */
  chapterName?: string;
  /** Pages in that chapter at save time (for accurate % read). */
  pages?: number;
}
