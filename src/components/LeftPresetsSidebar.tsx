import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Folder,
  FolderPlus,
  PanelLeftClose,
  Pencil,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PresetStore, SavedPreset } from '../types/market';
import { FloatingTooltip } from './FloatingTooltip';
import { HelpTooltip } from './HelpTooltip';

interface LeftPresetsSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  presetStore: PresetStore;
  activePresetId: string | null;
  onOpenSavePresetModal: (editingPreset?: SavedPreset) => void;
  onLoadPreset: (preset: SavedPreset) => void;
  onDeletePreset: (presetId: string) => void;
  onCreateFolder: (name: string) => void;
  onToggleFolder: (folderId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onExportJson: () => void;
  onImportJson: (fileText: string) => void;
}

function summarizePreset(preset: SavedPreset): string {
  const { maxSteps, budgetEx, marketStrategy } = preset.filters;
  const strat =
    marketStrategy === 'ANGE_ONLY'
      ? 'Ange'
      : marketStrategy === 'ANY'
        ? 'Any'
        : 'Hybrid';
  const budgetLabel = budgetEx >= 1000 ? `${(budgetEx / 1000).toFixed(budgetEx % 1000 === 0 ? 0 : 1)}k` : String(budgetEx);
  return `${maxSteps}-step · ${budgetLabel} Ex · ${strat}`;
}

export const LeftPresetsSidebar: React.FC<LeftPresetsSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  presetStore,
  activePresetId,
  onOpenSavePresetModal,
  onLoadPreset,
  onDeletePreset,
  onCreateFolder,
  onToggleFolder,
  onDeleteFolder,
  onExportJson,
  onImportJson,
}) => {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [hoveredPreset, setHoveredPreset] = useState<{
    preset: SavedPreset;
    rect: DOMRect;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (collapsed) return null;

  const handleFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <aside
      aria-label="Saved Presets Sidebar"
      className="w-[220px] shrink-0 sticky top-0 h-screen bg-[#0d1015] border-r border-[#1f2430] flex flex-col select-none"
    >
      {/* Top Brand Header */}
      <div className="h-[46px] px-3.5 border-b border-[#1f2430] flex items-center justify-between shrink-0">
        <span className="text-[15px] font-bold tracking-[0.07em] text-[#f3f4f6] uppercase whitespace-nowrap">
          EXILEFLIP
        </span>
        <HelpTooltip tooltipKey="left_collapse_sidebar" placement="right">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="p-1 rounded border border-[#232836] bg-[#12151c] text-[#8b95a8] hover:text-[#e5e7eb] hover:border-[#374156] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </HelpTooltip>
      </div>

      {/* Saved Presets Header + CTA */}
      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-[0.08em] text-[#d99a38] uppercase">
            SAVED PRESETS
          </span>
          <HelpTooltip tooltipKey="left_new_folder" placement="right">
            <button
              type="button"
              onClick={() => setCreatingFolder((v) => !v)}
              aria-label="Create preset folder"
              className="p-1 rounded text-[#8b95a8] hover:text-[#e5e7eb] hover:bg-[#161a23] transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </HelpTooltip>
        </div>

        {creatingFolder && (
          <form onSubmit={handleFolderSubmit} className="mt-2 flex items-center gap-1">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name..."
              autoFocus
              maxLength={32}
              aria-label="New folder name"
              className="flex-1 min-w-0 bg-[#0b0d11] border border-[#343c52] rounded px-2 py-1 text-xs text-[#e5e7eb] placeholder:text-[#647084] focus:border-[#d99a38] focus:outline-none"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded bg-[#241c0e] border border-[#6e4e1c] text-[11px] font-medium text-[#e8b04b] hover:bg-[#2f2412] cursor-pointer"
            >
              Add
            </button>
          </form>
        )}

        <HelpTooltip
          tooltipKey="left_save_current"
          placement="right"
          className="block mt-2.5 w-full"
        >
          <button
            type="button"
            onClick={() => onOpenSavePresetModal()}
            className="w-full py-1.5 px-2.5 rounded border border-[#6e4e1c] bg-[#1a160e] text-[#e8b04b] text-xs font-medium hover:bg-[#241d11] hover:border-[#9e7028] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Current Setup</span>
          </button>
        </HelpTooltip>
      </div>

      {/* Folders & Presets List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2.5">
        {presetStore.folders.map((folder) => {
          const folderPresets = presetStore.presets.filter(
            (p) => p.folderId === folder.id
          );
          return (
            <div key={folder.id} className="space-y-1.5">
              <div className="flex items-center justify-between group px-1">
                <button
                  type="button"
                  onClick={() => onToggleFolder(folder.id)}
                  aria-expanded={!folder.collapsed}
                  className="flex items-center gap-1.5 min-w-0 text-left text-xs font-medium text-[#cbd5e1] hover:text-white cursor-pointer"
                >
                  {folder.collapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                  )}
                  <Folder className="w-3.5 h-3.5 text-[#d99a38] shrink-0" />
                  <span className="truncate">{folder.name}</span>
                  <span className="num text-[11px] text-[#647084] shrink-0">
                    ({folderPresets.length})
                  </span>
                </button>
                {presetStore.folders.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteFolder(folder.id)}
                    aria-label={`Delete folder ${folder.name}`}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-[#647084] hover:text-[#f87171] transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {!folder.collapsed && (
                <div className="space-y-1.5 pl-1">
                  {folderPresets.length === 0 ? (
                    <p className="text-[11px] text-[#647084] italic px-2 py-1">
                      Empty folder
                    </p>
                  ) : (
                    folderPresets.map((preset) => {
                      const isActive = activePresetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          onMouseEnter={(e) => {
                            if (preset.note) {
                              setHoveredPreset({
                                preset,
                                rect: e.currentTarget.getBoundingClientRect(),
                              });
                            }
                          }}
                          onMouseLeave={() => setHoveredPreset(null)}
                          className={`rounded border p-2 transition-colors ${
                            isActive
                              ? 'bg-[#1a160e] border-[#6e4e1c]'
                              : 'bg-[#12151c] border-[#232836] hover:border-[#343c52]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-xs font-medium text-[#e5e7eb] leading-tight truncate">
                              {preset.name}
                            </span>
                            {preset.note && (
                              <span
                                className="text-[10px] text-[#8b95a8] shrink-0"
                                title="Hover for note"
                              >
                                •
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8b95a8] num truncate">
                            {summarizePreset(preset)}
                          </div>
                          <div className="mt-2 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onLoadPreset(preset)}
                              className="flex-1 py-1 px-2 rounded border border-[#2b3142] bg-[#161a23] hover:bg-[#1e2431] hover:border-[#3d465e] text-[11px] font-medium text-[#e5e7eb] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3 text-[#8b95a8]" />
                              <span>Load</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenSavePresetModal(preset)}
                              aria-label={`Edit preset ${preset.name}`}
                              title="Edit preset"
                              className="p-1 rounded border border-[#232836] bg-[#12151c] hover:bg-[#1c212d] text-[#8b95a8] hover:text-[#e5e7eb] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePreset(preset.id)}
                              aria-label={`Delete preset ${preset.name}`}
                              title="Delete preset"
                              className="p-1 rounded border border-[#232836] bg-[#12151c] hover:bg-[#271116] hover:border-[#6b2131] text-[#8b95a8] hover:text-[#f87171] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pinned Footer: Export / Import JSON */}
      <div className="border-t border-[#1f2430] p-2.5 grid grid-cols-2 gap-1.5 shrink-0 bg-[#0d1015]">
        <HelpTooltip
          tooltipKey="left_export_json"
          placement="right"
          className="block w-full"
        >
          <button
            type="button"
            onClick={onExportJson}
            className="w-full py-1.5 px-2 rounded border border-[#232836] bg-[#12151c] hover:bg-[#1a1f2b] hover:border-[#343c52] text-[11px] font-medium text-[#cbd5e1] flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-[#8b95a8]" />
            <span>Export .json</span>
          </button>
        </HelpTooltip>
        <HelpTooltip
          tooltipKey="left_import_json"
          placement="right"
          className="block w-full"
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-1.5 px-2 rounded border border-[#232836] bg-[#12151c] hover:bg-[#1a1f2b] hover:border-[#343c52] text-[11px] font-medium text-[#cbd5e1] flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Upload className="w-3 h-3 text-[#8b95a8]" />
            <span>Import .json</span>
          </button>
        </HelpTooltip>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Import presets JSON file"
        />
      </div>

      {/* Floating Preset Note Tooltip (never clipped by sidebar) */}
      <FloatingTooltip
        anchorRect={hoveredPreset?.rect ?? null}
        placement="right"
        maxWidth={260}
      >
        {hoveredPreset && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[#e8b04b]">
              {hoveredPreset.preset.name}
            </div>
            <p className="text-[11px] leading-relaxed text-[#cbd5e1]">
              {hoveredPreset.preset.note}
            </p>
            <div className="pt-1 border-t border-[#232836] text-[10px] num text-[#8b95a8]">
              {summarizePreset(hoveredPreset.preset)} · Min Liq{' '}
              {hoveredPreset.preset.filters.minHourlyVolumeEx} Ex/h
            </div>
          </div>
        )}
      </FloatingTooltip>
    </aside>
  );
};
