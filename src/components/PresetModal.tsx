import React, { useEffect, useState } from 'react';
import { Bookmark, X } from 'lucide-react';
import type { PresetFolder, SavedPreset } from '../types/market';

interface PresetModalProps {
  open: boolean;
  folders: PresetFolder[];
  editingPreset?: SavedPreset | null;
  onSave: (data: {
    id?: string;
    name: string;
    folderId: string;
    note?: string;
  }) => void;
  onClose: () => void;
}

export const PresetModal: React.FC<PresetModalProps> = ({
  open,
  folders,
  editingPreset,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(editingPreset?.name ?? '');
    setFolderId(editingPreset?.folderId ?? folders[0]?.id ?? '');
    setNote(editingPreset?.note ?? '');
    setError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingPreset, folders, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Preset name is required.');
      return;
    }
    onSave({
      id: editingPreset?.id,
      name: trimmed,
      folderId: folderId || folders[0]?.id || 'folder_default',
      note: note.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingPreset ? 'Edit Saved Preset' : 'Save Current Setup'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#d99a38]" />
            <h2 className="text-sm font-bold text-[#f3f4f6]">
              {editingPreset ? 'Edit Preset' : 'Save Current Setup'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preset modal"
            className="p-1 rounded border border-[#232836] text-[#8b95a8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="space-y-1">
            <label
              htmlFor="preset-name-input"
              className="block text-xs font-medium text-[#cbd5e1]"
            >
              Preset Name
            </label>
            <input
              id="preset-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Fast Hybrid 300 Ex"
              maxLength={48}
              autoFocus
              className="w-full rounded border border-[#2b3142] bg-[#0b0d11] px-2.5 py-1.5 text-xs text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none"
            />
            {error && <p className="text-[11px] text-[#f87171]">{error}</p>}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#cbd5e1]">
              Folder
            </label>
            <div className="flex flex-wrap gap-1.5">
              {folders.map((folder) => {
                const active = folderId === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setFolderId(folder.id)}
                    className={`px-2.5 py-1 rounded border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                        : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb]'
                    }`}
                  >
                    {folder.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="preset-note-input"
              className="block text-xs font-medium text-[#cbd5e1]"
            >
              Short Note{' '}
              <span className="text-[#647084] font-normal">
                (shown in hover tooltip)
              </span>
            </label>
            <textarea
              id="preset-note-input"
              rows={2}
              maxLength={180}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional reminder on target budget or league timing..."
              className="w-full rounded border border-[#2b3142] bg-[#0b0d11] px-2.5 py-1.5 text-xs text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#1f2430]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[#232836] bg-[#161a23] text-xs text-[#cbd5e1] hover:bg-[#1e2431] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded bg-[#d99a38] hover:bg-[#e5a846] text-[#0b0d11] text-xs font-bold cursor-pointer"
            >
              {editingPreset ? 'Update Preset' : 'Save Preset'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
