import { useEffect, useState } from 'react';
import { Progress, StorageKey } from 'types/reader.types';
import { loadProgress, mergeProgress, parseProgress } from 'utils/storage';

/** Reading progress, kept in sync across tabs: storage events merge the
 *  other tab's snapshot into ours (newer per title wins) instead of
 *  blindly replacing, and regaining focus re-reads + merges. */
export default function useProgress(): Record<string, Progress> {
  const [progress, setProgress] = useState<Record<string, Progress>>(loadProgress);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== StorageKey.carrotProgress) return;
      setProgress((prev) => mergeProgress(prev, parseProgress(e.newValue)));
    };
    const onFocus = () => setProgress((prev) => mergeProgress(prev, loadProgress()));
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  return progress;
}
