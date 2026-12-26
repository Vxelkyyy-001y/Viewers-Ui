import type { ImportedDocument, JsonRecord, UiControl } from '../types';

const SUPPORTED_PROPERTIES = new Set([
  'type', 'text', 'default_text', 'label', 'texture', 'image', 'texture_path', 'size', 'min_size', 'max_size',
  'offset', 'anchor_from', 'anchor_to', 'color', 'alpha', 'font_size', 'font_type', 'font_style',
  'text_alignment', 'alignment', 'text_wrapping', 'shadow', 'bindings', 'visible', 'layer', 'variables',
  'controls', 'orientation', 'spacing', 'distribution', 'clips_children', 'border', 'border_color',
  'border_width', 'border_radius', 'progress', 'value', 'progress_color', 'progress_binding_name',
  'texture_file_system', 'tiled', 'uv', 'uv_size', 'fill', 'locked', 'enabled', 'ignored',
  'sound_name', 'button_mappings', 'focus_enabled', 'hover_control', 'pressed_control', 'default_control',
  'hover_text', 'pressed_text', 'disabled_control', 'default_button', 'always_listen', 'use_anchoring',
  'size_delta', 'max_size_delta', 'min_size_delta', 'clip_direction', 'clip_ratio', 'text_scale_factor',
  'font_scale_factor', 'localize', 'force_texture_reload', 'nineslice_size', 'tiled_scale', 'grid_item',
]);

const RESERVED_ROOT_KEYS = new Set([
  'namespace', '$schema', 'ui_defs', 'variables', 'render_only', 'button_mappings',
  'global_variables', 'factory', 'modifications', 'screen', 'bindings', 'sound_effects',
]);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): JsonRecord {
  return isRecord(value) ? value : {};
}

function splitReference(key: string, namespace: string): { name: string; reference?: string } {
  const at = key.indexOf('@');
  if (at >= 0) {
    const name = key.slice(0, at);
    const reference = key.slice(at + 1);
    return { name, reference: reference.includes('.') ? reference : `${namespace}.${reference}` };
  }
  // Some packs/tooling express a qualified control reference as namespace:control_name.
  const colon = key.indexOf(':');
  if (colon > 0 && colon < key.length - 1) {
    const refNamespace = key.slice(0, colon);
    const refName = key.slice(colon + 1);
    return { name: refName, reference: `${refNamespace}.${refName}` };
  }
  return { name: key };
}

function isExpression(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  return text.startsWith('$') || text.startsWith('(') || text.startsWith('!') || text.includes('==') || text.includes('&&') || text.includes('||');
}

function containsExpression(value: unknown): boolean {
  if (isExpression(value)) return true;
  if (Array.isArray(value)) return value.some(containsExpression);
  if (isRecord(value)) return Object.values(value).some(containsExpression);
  return false;
}

function collectDynamic(props: JsonRecord): string[] {
  const dynamic = Object.entries(props).filter(([, value]) => containsExpression(value)).map(([key]) => key);
  if (Array.isArray(props.bindings) && props.bindings.length > 0) dynamic.push('bindings');
  return [...new Set(dynamic)];
}

function inferType(props: JsonRecord): string {
  const explicit = props.type;
  if (typeof explicit === 'string') return explicit;
  if (props.text !== undefined) return 'label';
  if (props.texture !== undefined || props.image !== undefined) return 'image';
  if (Array.isArray(props.controls)) return 'panel';
  return 'panel';
}

function getControlsFrom(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  return value;
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function syntaxLocation(error: unknown, source: string): { line?: number; column?: number } {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/position\s+(\d+)/i);
  if (!match) return {};
  const position = Number(match[1]);
  const preceding = source.slice(0, position);
  const line = preceding.split('\n').length;
  const column = position - preceding.lastIndexOf('\n');
  return { line, column };
}

/** Parse a JSON file into a document shell. Controls are resolved after all files are imported. */
export function parseJsonDocument(name: string, source: string): ImportedDocument {
  try {
    const parsed: unknown = JSON.parse(source);
    if (!isRecord(parsed)) throw new Error('Root JSON harus berupa object.');
    const namespace = typeof parsed.namespace === 'string' ? parsed.namespace : 'unknown';
    return {
      id: makeId(),
      name,
      namespace,
      raw: parsed,
      rootControls: [],
      variables: { ...Object.fromEntries(Object.entries(parsed).filter(([key]) => key.startsWith('$'))), ...asRecord(parsed.global_variables), ...asRecord(parsed.variables) },
      warnings: [
        ...(namespace === 'unknown' ? ['Namespace tidak ditemukan; referensi lintas file mungkin tidak dapat di-resolve.'] : []),
        ...(Object.entries({ ...Object.fromEntries(Object.entries(parsed).filter(([key]) => key.startsWith('$'))), ...asRecord(parsed.global_variables), ...asRecord(parsed.variables) }).some(([, value]) => containsExpression(value)) ? ['Sebagian variabel berisi expression/runtime value yang belum dievaluasi.'] : []),
      ],
    };
  } catch (error) {
    const location = syntaxLocation(error, source);
    return {
      id: makeId(),
      name,
      namespace: 'unknown',
      raw: {},
      rootControls: [],
      variables: {},
      error: error instanceof Error ? error.message : String(error),
      ...location,
      warnings: [],
    };
  }
}

interface Definition {
  key: string;
  name: string;
  reference?: string;
  props: JsonRecord;
  document: ImportedDocument;
}

function indexDefinitions(documents: ImportedDocument[]): Map<string, Definition> {
  const index = new Map<string, Definition>();
  for (const document of documents) {
    if (document.error) continue;
    for (const [key, value] of Object.entries(document.raw)) {
      if (RESERVED_ROOT_KEYS.has(key) || key.startsWith('$') || !isRecord(value)) continue;
      const split = splitReference(key, document.namespace);
      const def: Definition = { key, name: split.name, reference: split.reference, props: value, document };
      index.set(`${document.namespace}.${split.name}`, def);
      index.set(`${document.namespace}.${key}`, def);
    }
  }
  return index;
}

function normalizeRef(ref: string, namespace: string): string {
  if (ref.includes('.')) return ref;
  return `${namespace}.${ref}`;
}

function readChildren(
  controlsValue: unknown,
  document: ImportedDocument,
  definitions: Map<string, Definition>,
  stack: Set<string>,
): UiControl[] {
  const children: UiControl[] = [];
  for (const [index, childEntry] of getControlsFrom(controlsValue).entries()) {
    if (!isRecord(childEntry)) continue;
    const entries = Object.entries(childEntry);
    if (entries.length === 0) continue;

    // Bedrock JSON UI usually stores each child as { "name@namespace.control": { ... } }.
    // A direct control object is accepted too, which is useful for hand-authored test files.
    if (typeof childEntry.type === 'string' || childEntry.text !== undefined || childEntry.texture !== undefined || childEntry.image !== undefined) {
      children.push(buildControl(`control_${index}`, childEntry, document, definitions, stack));
      continue;
    }

    for (const [key, value] of entries) {
      if (!isRecord(value)) continue;
      const split = splitReference(key, document.namespace);
      children.push(buildControl(split.name || `control_${index}`, value, document, definitions, stack, split.reference));
    }
  }
  return children;
}

function buildControl(
  name: string,
  ownProps: JsonRecord,
  document: ImportedDocument,
  definitions: Map<string, Definition>,
  stack: Set<string>,
  explicitReference?: string,
): UiControl {
  const reference = explicitReference;
  let merged: JsonRecord = { ...ownProps };
  let baseChildren: UiControl[] = [];
  let referenceResolved = reference === undefined;
  const refKey = reference ? normalizeRef(reference, document.namespace) : '';

  if (reference && !stack.has(refKey)) {
    const definition = definitions.get(refKey);
    if (definition) {
      const nextStack = new Set(stack);
      nextStack.add(refKey);
      const base = buildControl(definition.name, definition.props, definition.document, definitions, nextStack, definition.reference);
      merged = { ...base.props, ...ownProps };
      baseChildren = base.children;
      referenceResolved = true;
    }
  }

  const type = inferType(merged);
  const ownControls = readChildren(merged.controls, document, definitions, stack);
  const children = ownControls.length > 0 ? ownControls : baseChildren;
  const warnings: string[] = [];
  if (reference && !referenceResolved) warnings.push(`Referensi kontrol tidak ditemukan: ${reference}`);
  if (!['panel', 'stack_panel', 'label', 'image', 'button', 'progress_bar', 'bar', 'slider'].includes(type)) {
    warnings.push(`Tipe kontrol "${type}" belum memiliki renderer khusus; ditampilkan sebagai panel fallback.`);
  }
  const dynamicProperties = collectDynamic(merged);
  if (dynamicProperties.length) warnings.push(`Properti dinamis belum dievaluasi: ${dynamicProperties.join(', ')}`);
  if (typeof merged.text === 'string' && merged.text.startsWith('#')) warnings.push(`Localization key belum diterjemahkan: ${merged.text}`);
  const unsupportedProperties = Object.keys(merged).filter((key) => !SUPPORTED_PROPERTIES.has(key));
  if (unsupportedProperties.length) warnings.push(`Properti belum didukung/ditafsirkan: ${unsupportedProperties.join(', ')}`);

  return {
    id: makeId(),
    name,
    qualifiedName: `${document.namespace}.${name}`,
    type,
    props: merged,
    children,
    sourceFile: document.name,
    reference,
    referenceResolved,
    warnings,
    dynamicProperties,
  };
}

export function resolveDocuments(documents: ImportedDocument[]): ImportedDocument[] {
  const definitions = indexDefinitions(documents);
  return documents.map((document) => {
    if (document.error) return document;
    const roots: UiControl[] = [];
    for (const [key, value] of Object.entries(document.raw)) {
      if (RESERVED_ROOT_KEYS.has(key) || key.startsWith('$') || !isRecord(value)) continue;
      const split = splitReference(key, document.namespace);
      roots.push(buildControl(split.name, value, document, definitions, new Set(), split.reference));
    }
    // If there are no top-level controls, try common nested UI definition containers.
    if (roots.length === 0) {
      const nested = document.raw.ui_defs;
      if (Array.isArray(nested)) {
        for (const [index, entry] of nested.entries()) {
          if (isRecord(entry)) roots.push(buildControl(`ui_defs_${index}`, entry, document, definitions, new Set()));
        }
      }
    }
    return { ...document, rootControls: roots };
  });
}

export function getDocumentStats(document: ImportedDocument): { controls: number; warnings: number } {
  let controls = 0;
  let warnings = document.warnings.length;
  const visit = (control: UiControl) => {
    controls += 1;
    warnings += control.warnings.length;
    control.children.forEach(visit);
  };
  document.rootControls.forEach(visit);
  return { controls, warnings };
}

export function collectWarnings(documents: ImportedDocument[]): string[] {
  const result: string[] = [];
  const visit = (control: UiControl, file: string) => {
    control.warnings.forEach((warning) => result.push(`${file} · ${control.name}: ${warning}`));
    control.children.forEach((child) => visit(child, file));
  };
  documents.forEach((document) => {
    document.warnings.forEach((warning) => result.push(`${document.name}: ${warning}`));
    document.rootControls.forEach((control) => visit(control, document.name));
  });
  return [...new Set(result)];
}
