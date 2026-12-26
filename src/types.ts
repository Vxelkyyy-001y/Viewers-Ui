export type JsonRecord = Record<string, unknown>;

export interface ImportedDocument {
  id: string;
  name: string;
  namespace: string;
  raw: JsonRecord;
  rootControls: UiControl[];
  variables: JsonRecord;
  error?: string;
  line?: number;
  column?: number;
  warnings: string[];
}

export interface UiControl {
  id: string;
  name: string;
  qualifiedName: string;
  type: string;
  props: JsonRecord;
  children: UiControl[];
  sourceFile: string;
  reference?: string;
  referenceResolved?: boolean;
  warnings: string[];
  dynamicProperties: string[];
}

export interface TextureAsset {
  path: string;
  displayName: string;
  url: string;
}

export interface TexturePackInfo {
  name: string;
  textureCount: number;
  missingPaths: string[];
}

export interface ViewportSize {
  label: string;
  width: number;
  height: number;
}
