import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle, Box, Check, ChevronDown, ChevronRight, FileJson, FilePlus2, FolderOpen,
  Image as ImageIcon, Info, Layers3, Minus, Monitor, Plus, RefreshCw,
  ScanEye, Search, ShieldCheck, Trash2, Upload, X,
} from 'lucide-react';
import { ControlRenderer } from './components/ControlRenderer';
import { collectWarnings, getDocumentStats, parseJsonDocument, resolveDocuments } from './lib/parser';
import { loadResourcePack, releaseTextureUrls } from './lib/textures';
import type { ImportedDocument, TextureAsset, UiControl, ViewportSize } from './types';
import './styles.css';

const RESOLUTIONS: ViewportSize[] = [
  { label: 'HD · 1280 × 720', width: 1280, height: 720 },
  { label: 'Full HD · 1920 × 1080', width: 1920, height: 1080 },
  { label: 'Tablet · 800 × 1280', width: 800, height: 1280 },
  { label: 'Mobile · 720 × 1280', width: 720, height: 1280 },
  { label: 'Mobile HD · 1080 × 1920', width: 1080, height: 1920 },
];

function countAllControls(controls: UiControl[]): number {
  return controls.reduce((total, control) => total + 1 + countAllControls(control.children), 0);
}

function findControl(controls: UiControl[], id: string | null): UiControl | null {
  if (!id) return null;
  for (const control of controls) {
    if (control.id === id) return control;
    const found = findControl(control.children, id);
    if (found) return found;
  }
  return null;
}

function PropertyRow({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null || value === '') return null;
  const display = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return (
    <div className="property-row">
      <span>{label}</span>
      <code title={display}>{display}</code>
    </div>
  );
}

function App() {
  const [rawDocuments, setRawDocuments] = useState<ImportedDocument[]>([]);
  const documents = useMemo(() => resolveDocuments(rawDocuments), [rawDocuments]);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [selectedControlId, setSelectedControlId] = useState<string | null>(null);
  const [textures, setTextures] = useState<Map<string, TextureAsset>>(new Map());
  const [textureAliases, setTextureAliases] = useState<Map<string, string>>(new Map());
  const [textureUrls, setTextureUrls] = useState<string[]>([]);
  const [packName, setPackName] = useState<string | null>(null);
  const [packCount, setPackCount] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [resolutionIndex, setResolutionIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [stageSize, setStageSize] = useState({ width: 900, height: 620 });
  const [inspectorTab, setInspectorTab] = useState<'properties' | 'warnings'>('properties');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const activeDocument = documents.find((document) => document.id === activeDocumentId) ?? documents[0] ?? null;
  const selectedControl = activeDocument ? findControl(activeDocument.rootControls, selectedControlId) : null;
  const allWarnings = useMemo(() => collectWarnings(documents), [documents]);
  const activeStats = activeDocument && !activeDocument.error ? getDocumentStats(activeDocument) : null;

  const currentResolution = RESOLUTIONS[resolutionIndex];
  const viewport = orientation === 'landscape'
    ? { width: currentResolution.width >= currentResolution.height ? currentResolution.width : currentResolution.height, height: currentResolution.width >= currentResolution.height ? currentResolution.height : currentResolution.width }
    : { width: currentResolution.width >= currentResolution.height ? currentResolution.height : currentResolution.width, height: currentResolution.width >= currentResolution.height ? currentResolution.width : currentResolution.height };
  const fitScale = Math.min((stageSize.width - 64) / viewport.width, (stageSize.height - 64) / viewport.height, 1.15);
  const displayScale = Math.max(0.08, fitScale * zoom);

  useEffect(() => {
    if (!stageRef.current) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setStageSize({ width: rect.width, height: rect.height });
    });
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => releaseTextureUrls(textureUrls), [textureUrls]);

  useEffect(() => {
    if (documents.length === 0) {
      setActiveDocumentId(null);
      setSelectedControlId(null);
      return;
    }
    if (!activeDocumentId || !documents.some((document) => document.id === activeDocumentId)) {
      setActiveDocumentId(documents[0].id);
      setSelectedControlId(null);
    }
  }, [documents, activeDocumentId]);

  useEffect(() => {
    if (selectedControlId && activeDocument && !findControl(activeDocument.rootControls, selectedControlId)) {
      setSelectedControlId(null);
    }
  }, [activeDocument, selectedControlId]);

  async function importFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (!files.length) return;
    setIsImporting(true);
    setImportMessage(null);
    const newDocuments: ImportedDocument[] = [];
    try {
      for (const file of files) {
        const extension = file.name.split('.').pop()?.toLowerCase();
        if (extension === 'json') {
          const source = await file.text();
          newDocuments.push(parseJsonDocument(file.name, source));
          continue;
        }
        if (extension === 'zip') {
          const pack = await loadResourcePack(file);
          setTextureUrls(pack.urls);
          setTextures(pack.textures);
          setTextureAliases(pack.aliases);
          setPackName(pack.packName);
          setPackCount(pack.textures.size / 2);

          // Also expose UI JSON files contained in the resource pack, if present.
          const zip = await JSZip.loadAsync(file);
          const uiEntries = Object.values(zip.files).filter((entry) => !entry.dir && /(^|\/)ui\/.*\.json$/i.test(entry.name));
          for (const entry of uiEntries) {
            try {
              const source = await entry.async('text');
              newDocuments.push(parseJsonDocument(entry.name, source));
            } catch {
              newDocuments.push(parseJsonDocument(entry.name, '{ invalid json from resource pack }'));
            }
          }
          if (pack.textures.size === 0) setImportMessage(`ZIP ${file.name} berhasil dibuka, tetapi tidak ditemukan file PNG.`);
        } else {
          setImportMessage(`Format ${file.name} tidak didukung. Pilih file .json atau .zip.`);
        }
      }
      if (newDocuments.length) {
        setRawDocuments((current) => [...current, ...newDocuments]);
        setActiveDocumentId(newDocuments[newDocuments.length - 1].id);
        setSelectedControlId(null);
      }
      if (!newDocuments.length && !files.some((file) => file.name.toLowerCase().endsWith('.zip'))) {
        setImportMessage('Tidak ada file JSON yang berhasil dimuat.');
      }
    } catch (error) {
      setImportMessage(`Gagal membaca file: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (zipInputRef.current) zipInputRef.current.value = '';
    }
  }

  function removeDocument(id: string) {
    setRawDocuments((current) => current.filter((document) => document.id !== id));
    if (activeDocumentId === id) {
      const next = documents.find((document) => document.id !== id);
      setActiveDocumentId(next?.id ?? null);
      setSelectedControlId(null);
    }
  }

  function clearAll() {
    setRawDocuments([]);
    setActiveDocumentId(null);
    setSelectedControlId(null);
    setImportMessage(null);
  }

  function clearPack() {
    setTextureUrls([]);
    setTextures(new Map());
    setTextureAliases(new Map());
    setPackName(null);
    setPackCount(0);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    void importFiles(event.dataTransfer.files);
  }

  const documentStatus = activeDocument?.error ? 'error' : activeDocument ? (activeStats?.warnings ? 'warning' : 'ready') : 'idle';
  const activeControlCount = activeDocument && !activeDocument.error ? countAllControls(activeDocument.rootControls) : 0;

  return (
    <div className="app-shell" onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setIsDragging(false); }} onDrop={handleDrop}>
      <input ref={fileInputRef} className="hidden-input" type="file" accept=".json,.zip,application/json,application/zip" multiple onChange={(event) => event.target.files && void importFiles(event.target.files)} />
      <input ref={zipInputRef} className="hidden-input" type="file" accept=".zip,application/zip" onChange={(event) => event.target.files && void importFiles(event.target.files)} />

      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><ScanEye size={19} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-name">Vxelz <span>UI Viewer</span></div>
            <div className="brand-caption">MINECRAFT BEDROCK · JSON VISUALIZER</div>
          </div>
        </div>
        <div className="topbar-center">
          <div className={`status-dot status-${documentStatus}`} />
          <span>{activeDocument ? activeDocument.name : 'No file selected'}</span>
          {activeDocument && <span className="topbar-tag">{activeDocument.namespace}</span>}
        </div>
        <div className="topbar-actions">
          <span className="readonly-pill"><ShieldCheck size={13} /> READ ONLY</span>
          <button className="icon-button" title="Clear all loaded files" onClick={clearAll} disabled={documents.length === 0}><Trash2 size={16} /></button>
        </div>
      </header>

      <div className="workspace">
        <aside className="left-sidebar">
          <div className="sidebar-heading"><span>WORKSPACE</span><span className="subtle-count">{documents.length} FILE{documents.length === 1 ? '' : 'S'}</span></div>
          <button className="primary-import" onClick={() => fileInputRef.current?.click()} disabled={isImporting}>
            <FilePlus2 size={17} />
            <span>{isImporting ? 'Importing...' : 'Import JSON files'}</span>
            <span className="shortcut">+</span>
          </button>
          <button className="secondary-import" onClick={() => zipInputRef.current?.click()} disabled={isImporting}>
            <FolderOpen size={16} /><span>Import Resource Pack ZIP</span>
          </button>

          <div className="file-section-title"><span>LOADED FILES</span><button onClick={clearAll} disabled={!documents.length}>CLEAR</button></div>
          <div className="file-list">
            {documents.length === 0 ? (
              <div className="empty-file-list">
                <div className="empty-file-icon"><FileJson size={20} /></div>
                <p>Belum ada file</p>
                <span>Import satu atau beberapa file JSON untuk mulai melihat preview.</span>
              </div>
            ) : documents.map((document) => {
              const stats = !document.error ? getDocumentStats(document) : null;
              return (
                <div key={document.id} className={`file-item ${activeDocument?.id === document.id ? 'active' : ''}`}>
                  <button className="file-select" onClick={() => { setActiveDocumentId(document.id); setSelectedControlId(null); }}>
                    <FileJson size={16} className="file-json-icon" />
                    <span className="file-text"><strong>{document.name}</strong><small>{document.error ? 'Invalid JSON' : `${stats?.controls ?? 0} controls · ${document.namespace}`}</small></span>
                  </button>
                  <span className={`file-state ${document.error ? 'error' : stats?.warnings ? 'warning' : 'ready'}`} />
                  <button className="file-remove" aria-label={`Remove ${document.name}`} title="Remove file" onClick={() => removeDocument(document.id)}><X size={13} /></button>
                </div>
              );
            })}
          </div>

          <div className="resource-pack-card">
            <div className="resource-pack-head"><div className="pack-icon"><ImageIcon size={15} /></div><div><strong>Resource Pack</strong><span>TEXTURE LIBRARY</span></div></div>
            {packName ? (
              <div className="pack-loaded"><div className="pack-name" title={packName}>{packName}</div><span>{packCount} textures indexed</span><button onClick={clearPack} title="Remove resource pack"><X size={12} /></button></div>
            ) : (
              <><p>Hubungkan ZIP Resource Pack untuk memuat ikon dan tekstur.</p><button className="pack-upload" onClick={() => zipInputRef.current?.click()}><Upload size={13} /> Load ZIP pack</button></>
            )}
          </div>
          {importMessage && <div className="import-message"><AlertTriangle size={14} /><span>{importMessage}</span><button onClick={() => setImportMessage(null)}><X size={12} /></button></div>}

          <div className="sidebar-bottom"><div className="local-badge"><ShieldCheck size={14} /><span>Files stay in this browser</span></div><span className="version-label">VXELZ UI VIEWER · 1.0.0</span></div>
        </aside>

        <main className="main-panel">
          <div className="preview-toolbar">
            <div className="preview-title"><div className="preview-title-icon"><Monitor size={16} /></div><div><strong>Visual Preview</strong><span>Rendered UI canvas</span></div></div>
            <div className="preview-controls">
              <div className="segmented-control">
                <button className={orientation === 'landscape' ? 'selected' : ''} onClick={() => setOrientation('landscape')}><Monitor size={14} /> Landscape</button>
                <button className={orientation === 'portrait' ? 'selected' : ''} onClick={() => setOrientation('portrait')}><Monitor size={14} className="portrait-icon" /> Portrait</button>
              </div>
              <div className="resolution-select-wrap">
                <select aria-label="Preview resolution" value={resolutionIndex} onChange={(event) => { setResolutionIndex(Number(event.target.value)); setZoom(1); }}>
                  {RESOLUTIONS.map((resolution, index) => <option key={resolution.label} value={index}>{resolution.label}</option>)}
                </select><ChevronDown size={13} />
              </div>
              <div className="zoom-controls">
                <button title="Zoom out" onClick={() => setZoom((value) => Math.max(0.25, Number((value - 0.1).toFixed(2))))}><Minus size={14} /></button>
                <span>{Math.round(zoom * 100)}%</span>
                <button title="Zoom in" onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.1).toFixed(2))))}><Plus size={14} /></button>
                <button title="Reset zoom" onClick={() => setZoom(1)}><RefreshCw size={13} /></button>
              </div>
            </div>
          </div>

          <div className={`preview-stage ${isDragging ? 'drag-active' : ''}`} ref={stageRef} onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false); }} onDrop={handleDrop}>
            <div className="stage-grid" />
            {isDragging && <div className="drop-overlay"><div className="drop-overlay-card"><Upload size={28} /><strong>Drop files to import</strong><span>JSON files or Resource Pack ZIP</span></div></div>}
            {activeDocument && activeDocument.error ? (
              <div className="stage-error-card">
                <div className="error-icon"><AlertTriangle size={22} /></div>
                <h3>JSON tidak valid</h3>
                <p>{activeDocument.error}</p>
                {activeDocument.line && <span className="error-location">Line {activeDocument.line}, column {activeDocument.column}</span>}
                <button onClick={() => removeDocument(activeDocument.id)}>Remove file</button>
              </div>
            ) : activeDocument ? (
              <div className="screen-holder" style={{ width: viewport.width * displayScale, height: viewport.height * displayScale }}>
                <div
                  className="screen-canvas"
                  style={{ width: viewport.width, height: viewport.height, transform: `scale(${displayScale})`, transformOrigin: 'top left' }}
                  onClick={() => setSelectedControlId(null)}
                >
                  {activeDocument.rootControls.map((control) => (
                    <ControlRenderer
                      key={control.id}
                      control={control}
                      context={viewport}
                      selectedId={selectedControlId}
                      onSelect={(selected) => setSelectedControlId(selected.id)}
                      textures={textures}
                      aliases={textureAliases}
                    />
                  ))}
                  {activeDocument.rootControls.length === 0 && <div className="empty-render">File berhasil dibaca, tetapi tidak ada kontrol UI yang dikenali.</div>}
                </div>
              </div>
            ) : (
              <div className="stage-empty">
                <div className="stage-empty-art"><div className="art-window"><div className="art-window-top"><i /><i /><i /></div><div className="art-ui-line wide" /><div className="art-ui-line" /><div className="art-ui-blocks"><i /><i /><i /></div><div className="art-ui-bar"><i /></div></div><div className="art-sparkle">✦</div></div>
                <h2>Preview starts here</h2>
                <p>Import Minecraft Bedrock JSON UI untuk melihat hasil render visualnya.</p>
                <button onClick={() => fileInputRef.current?.click()}><Upload size={15} /> Choose JSON files</button>
                <span className="drop-hint">or drag & drop files anywhere in this window</span>
              </div>
            )}
            <div className="stage-dimensions"><span>{viewport.width} × {viewport.height}</span><span>·</span><span>Zoom {Math.round(zoom * 100)}%</span></div>
          </div>

          <div className="preview-footer">
            <div className="footer-stats"><span><Layers3 size={13} /> {activeControlCount} elements</span><span><ImageIcon size={13} /> {packCount} textures</span><span><AlertTriangle size={13} /> {allWarnings.length} warnings</span></div>
            <div className="render-note"><Info size={13} /> Approximate DOM render · not the Minecraft game engine</div>
          </div>
        </main>

        <aside className="right-sidebar">
          <div className="inspector-header"><div><div className="inspector-title"><ScanEye size={16} /> JSON Inspector</div><span>READ-ONLY ELEMENT DETAILS</span></div><div className="inspector-lock"><ShieldCheck size={14} /></div></div>
          <div className="inspector-tabs"><button className={inspectorTab === 'properties' ? 'active' : ''} onClick={() => setInspectorTab('properties')}>Properties</button><button className={inspectorTab === 'warnings' ? 'active' : ''} onClick={() => setInspectorTab('warnings')}>Warnings <span>{allWarnings.length}</span></button></div>

          {inspectorTab === 'properties' ? (
            selectedControl ? (
              <div className="inspector-content">
                <div className="selected-element-card">
                  <div className="selected-element-icon"><Box size={18} /></div>
                  <div><strong>{selectedControl.name}</strong><span>{selectedControl.qualifiedName}</span></div>
                  <span className="type-chip">{selectedControl.type}</span>
                </div>
                <div className="inspector-section"><div className="section-label">LAYOUT</div>
                  <PropertyRow label="Size" value={selectedControl.props.size} />
                  <PropertyRow label="Anchor from" value={selectedControl.props.anchor_from} />
                  <PropertyRow label="Anchor to" value={selectedControl.props.anchor_to} />
                  <PropertyRow label="Offset" value={selectedControl.props.offset} />
                  <PropertyRow label="Layer" value={selectedControl.props.layer} />
                  <PropertyRow label="Visible" value={selectedControl.props.visible} />
                </div>
                <div className="inspector-section"><div className="section-label">APPEARANCE</div>
                  <PropertyRow label="Color" value={selectedControl.props.color} />
                  <PropertyRow label="Alpha" value={selectedControl.props.alpha} />
                  <PropertyRow label="Font size" value={selectedControl.props.font_size} />
                  <PropertyRow label="Font type" value={selectedControl.props.font_type} />
                  <PropertyRow label="Font style" value={selectedControl.props.font_style} />
                  <PropertyRow label="Alignment" value={selectedControl.props.text_alignment ?? selectedControl.props.alignment} />
                </div>
                <div className="inspector-section"><div className="section-label">CONTENT</div>
                  <PropertyRow label="Text" value={selectedControl.props.text} />
                  <PropertyRow label="Texture" value={selectedControl.props.texture ?? selectedControl.props.image} />
                  <PropertyRow label="Controls" value={selectedControl.children.length} />
                  <PropertyRow label="Reference" value={selectedControl.reference} />
                  <PropertyRow label="Source file" value={selectedControl.sourceFile} />
                </div>
                <div className="inspector-section"><div className="section-label">OTHER PROPERTIES</div>
                  {Object.entries(selectedControl.props).filter(([key]) => !['size', 'anchor_from', 'anchor_to', 'offset', 'layer', 'visible', 'color', 'alpha', 'font_size', 'font_type', 'font_style', 'text_alignment', 'alignment', 'text', 'texture', 'image', 'controls'].includes(key)).map(([key, value]) => <PropertyRow key={key} label={key} value={value} />)}
                </div>
                {selectedControl.warnings.length > 0 && <div className="inspector-warning"><AlertTriangle size={14} /><div>{selectedControl.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div></div>}
              </div>
            ) : (
              <div className="inspector-empty"><div className="inspector-empty-icon"><Search size={19} /></div><strong>No element selected</strong><p>Klik satu elemen pada preview untuk melihat detail propertinya. Pemilihan tidak mengubah desain.</p>
                {activeDocument && <div className="file-summary"><span>ACTIVE FILE</span><strong>{activeDocument.name}</strong><div><span>{activeDocument.namespace}</span><span>{activeControlCount} controls</span></div></div>}
              </div>
            )
          ) : (
            <div className="warnings-content">
              {allWarnings.length === 0 ? <div className="no-warnings"><Check size={22} /><strong>No warnings</strong><span>Belum ada properti unsupported yang terdeteksi.</span></div> : <>
                <div className="warning-summary"><AlertTriangle size={16} /><div><strong>{allWarnings.length} warning(s)</strong><span>Beberapa properti memerlukan evaluasi Minecraft.</span></div></div>
                {allWarnings.map((warning, index) => <div className="warning-item" key={`${warning}-${index}`}><ChevronRight size={13} /><span>{warning}</span></div>)}
              </>}
            </div>
          )}

          <div className="inspector-bottom"><div className="readonly-note"><ShieldCheck size={14} /><span>Viewer mode is active. Editing is disabled.</span></div></div>
        </aside>
      </div>
      {isDragging && <div className="global-drop-catcher" aria-hidden="true" />}
    </div>
  );
}

export default App;
