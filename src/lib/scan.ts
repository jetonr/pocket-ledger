import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Item } from './data';

export type ScanResult = {
  merchant: string;
  date: string;
  total: number;
  vat: number;
  currency: string;
  category: string;
  items: Item[];
  check?: { itemsSum: number; total: number; vat: number; vatIncluded: boolean; matches: boolean };
};

export type PickedPhoto = { uri: string; base64: string };

/** Receipts are long and narrow: keep up to 1400 px of width so small digits stay sharp, and cap the length at 3200 px. */
async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const w = asset.width || 1400;
  const h = asset.height || 1400;
  const scale = Math.min(1, 1400 / Math.min(w, h), 3200 / Math.max(w, h));
  if (scale < 1) ctx.resize({ width: Math.round(w * scale) });
  const image = await ctx.renderAsync();
  const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!out.base64) throw new Error('Could not read that photo. Try another one.');
  return { uri: out.uri, base64: out.base64 };
}

/** Opens the camera or photo library and returns a resized JPEG, or null if cancelled. */
export async function pickReceipt(from: 'camera' | 'library'): Promise<PickedPhoto | null> {
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Allow camera access in your phone settings to scan receipts.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const res = from === 'camera'
    ? await ImagePicker.launchCameraAsync(opts)
    : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  return prepare(res.assets[0]);
}

export const MAX_BATCH = 20;

/** Lets the person choose several receipt photos at once. Returns [] if cancelled. */
export async function pickReceipts(): Promise<PickedPhoto[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: MAX_BATCH, orderedSelection: true,
  });
  if (res.canceled || !res.assets?.length) return [];
  const photos: PickedPhoto[] = [];
  for (const a of res.assets.slice(0, MAX_BATCH)) photos.push(await prepare(a));
  return photos;
}

/** Sends the photo to the scan-receipt function, which asks Gemini to read it. */
export async function scanReceipt(photo: PickedPhoto): Promise<ScanResult> {
  const { data, error } = await supabase.functions.invoke('scan-receipt', {
    body: { image: photo.base64, mimeType: 'image/jpeg' },
  });
  if (error) {
    let message = 'Could not read the receipt. Try again, or enter it by hand.';
    if (error instanceof FunctionsHttpError) {
      try {
        const body = await error.context.json();
        if (body?.error) message = body.error;
      } catch { /* keep the default message */ }
    }
    throw new Error(message);
  }
  return data as ScanResult;
}

/** Stores the receipt photo privately under the user's folder. Returns its storage path. */
export async function uploadReceipt(userId: string, expenseId: string, base64: string) {
  const path = `${userId}/${expenseId}.jpg`;
  const { error } = await supabase.storage.from('receipts')
    .upload(path, base64ToBytes(base64), { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
  return path;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12)
      | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    out[o++] = (n >> 16) & 255;
    if (clean[i + 2] !== undefined) out[o++] = (n >> 8) & 255;
    if (clean[i + 3] !== undefined) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}
