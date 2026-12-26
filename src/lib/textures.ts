import JSZip from 'jszip';
import type { TextureAsset } from '../types';

const cleanPath = (value: string) => value.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '').toLowerCase();

export interface LoadedPack {
  textures: Map<string, TextureAsset>;
  aliases: Map<string, string>;
  urls: string[];
  packName: string;
}

function readTextureAliasMap(value: unknown, aliases: Map<string, string>) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  const root = value as Record<string, unknown>;
  const textureData = root.texture_data;
  if (typeof textureData !== 'object' || textureData === null || Array.isArray(textureData)) return;
  for (const [alias, raw] of Object.entries(textureData as Record<string, unknown>)) {
    const candidate = typeof raw === 'string'
      ? raw
      : typeof raw === 'object' && raw !== null && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).textures
        : undefined;
    const path = Array.isArray(candidate) ? candidate[0] : candidate;
    if (typeof path === 'string') aliases.set(alias.toLowerCase(), cleanPath(path));
  }
}

export async function loadResourcePack(file: File): Promise<LoadedPack> {
  const zip = await JSZip.loadAsync(file);
  const textures = new Map<string, TextureAsset>();
  const aliases = new Map<string, string>();
  const urls: string[] = [];
  let packName = file.name.replace(/\.zip$/i, '');

  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  const manifestEntry = entries.find((entry) => /(^|\/)manifest\.json$/i.test(entry.name));
  if (manifestEntry) {
    try {
      const manifest = JSON.parse(await manifestEntry.async('text')) as { header?: { name?: string } };
      if (manifest.header?.name) packName = manifest.header.name;
    } catch {
      // A broken optional manifest must not prevent loading available textures.
    }
  }

  for (const entry of entries) {
    const path = cleanPath(entry.name);
    if (!path.endsWith('.png')) continue;
    const blob = await entry.async('blob');
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const asset: TextureAsset = {
      path,
      displayName: path.split('/').pop() ?? path,
      url,
    };
    textures.set(path, asset);
    textures.set(path.replace(/\.png$/, ''), asset);
  }

  const atlasFiles = entries.filter((entry) => /(^|\/)ui_texture_map\.json$/i.test(entry.name));
  for (const entry of atlasFiles) {
    try {
      const parsed = JSON.parse(await entry.async('text')) as unknown;
      readTextureAliasMap(parsed, aliases);
    } catch {
      // Ignore malformed optional atlas metadata; direct texture paths still work.
    }
  }

  return { textures, aliases, urls, packName };
}

export function findTexture(pathValue: unknown, textures: Map<string, TextureAsset>, aliases: Map<string, string>): TextureAsset | undefined {
  if (typeof pathValue !== 'string' || !pathValue.trim()) return undefined;
  let path = cleanPath(pathValue.trim());
  const alias = aliases.get(path);
  if (alias) path = alias;
  const candidates = [path, `${path}.png`];
  if (!path.includes('/')) {
    candidates.push(`textures/ui/${path}`, `textures/ui/${path}.png`);
    candidates.push(`textures/${path}`, `textures/${path}.png`);
  }
  for (const candidate of candidates) {
    const exact = textures.get(candidate);
    if (exact) return exact;
  }
  // Packs sometimes have a root folder above the resource-pack directory.
  const suffix = `/${path.replace(/\.png$/, '')}.png`;
  for (const [key, value] of textures.entries()) {
    if (key.endsWith(suffix)) return value;
  }
  return undefined;
}

export function releaseTextureUrls(urls: string[]) {
  urls.forEach((url) => URL.revokeObjectURL(url));
}
