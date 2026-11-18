import { useSyncExternalStore } from 'react';
import { scanReceipt, type PickedPhoto, type ScanResult } from './scan';

/** A receipt photo waiting to be read, reviewed and saved. Lives only while the app is open. */
export type Draft = {
  key: string;
  photo: PickedPhoto;
  status: 'waiting' | 'reading' | 'done' | 'error' | 'saved';
  result?: ScanResult;
  error?: string;
};

let drafts: Draft[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Draft[]) => { drafts = next; emit(); };

export const getDraft = (key: string) => drafts.find((d) => d.key === key);
export const updateDraft = (key: string, patch: Partial<Draft>) =>
  set(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)));
export const removeDraft = (key: string) => set(drafts.filter((d) => d.key !== key));
export const clearSaved = () => set(drafts.filter((d) => d.status !== 'saved'));

export function useDrafts() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => drafts,
    () => drafts,
  );
}

let running = false;

/** Reads waiting drafts one at a time, so the free Gemini limit (15 a minute) isn't hit all at once. */
async function runQueue() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = drafts.find((d) => d.status === 'waiting');
      if (!next) break;
      updateDraft(next.key, { status: 'reading', error: undefined });
      try {
        const result = await scanReceipt(next.photo);
        updateDraft(next.key, { status: 'done', result });
      } catch (e) {
        updateDraft(next.key, { status: 'error', error: (e as Error).message });
      }
    }
  } finally {
    running = false;
  }
}

export function addPhotos(photos: PickedPhoto[]) {
  let n = 0;
  set([...drafts, ...photos.map((photo) => ({ key: `d${Date.now()}-${n++}`, photo, status: 'waiting' as const }))]);
  runQueue();
}

export function retryDraft(key: string) {
  updateDraft(key, { status: 'waiting', error: undefined });
  runQueue();
}
