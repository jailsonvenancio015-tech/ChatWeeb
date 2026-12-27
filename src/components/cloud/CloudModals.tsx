import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Folder,
  Link2,
  LogOut,
  Moon,
  Sun,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFolder,
  CloudShareRecord,
  CloudStorageSummary,
  CloudUserAccount,
} from '../../types/cloud';
import { canMoveFolder, formatBytes } from '../../utils/cloudStorage';
import {
  changeAccountPassword,
  createCloudShare,
  revokeCloudShare,
  updateAccountProfile,
} from './cloudApi';

const FOLDER_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#0d9488',
  '#d97706',
  '#dc2626',
  '#475569',
];

const ModalFrame: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ title, onClose, children, maxWidth = 'max-w-md' }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 sm:p-4 backdrop-blur-[2px]"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      className={`w-full ${maxWidth} rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-sheet-up sm:animate-pop-in flex flex-col max-h-[92dvh] sm:max-h-[88dvh]`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Mobile grab indicator */}
      <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
        <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3 shrink-0">
        <h3 className="text-base sm:text-sm font-semibold text-slate-900 dark:text-white truncate pr-2">
          {title}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 cursor-pointer shrink-0"
        >
          <X className="h-5 w-5 sm:h-4 sm:w-4" />
        </button>
      </div>
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto custom-scroll">
        {children}
      </div>
    </div>
  </div>
);

export const NewFolderModal: React.FC<{
  onClose: () => void;
  onSubmit: (name: string, color: string) => Promise<void>;
}> = ({ onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('Informe um nome para a pasta.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim(), color);
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erro ao criar pasta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Nova pasta" onClose={onClose}>
      <form onSubmit={handle} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Nome da pasta
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Documentos 2026"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            Cor da pasta
          </label>
          <div className="flex items-center gap-2.5">
            {FOLDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Cor ${c}`}
                style={{ backgroundColor: c }}
                className={`h-7 w-7 rounded-full transition-transform cursor-pointer ${
                  color === c ? 'scale-110 ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-900' : ''
                }`}
              />
            ))}
          </div>
        </div>
        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {busy ? 'Criando...' : 'Criar pasta'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

export const NewNoteModal: React.FC<{
  onClose: () => void;
  onSubmit: (params: {
    name: string;
    extension: 'txt' | 'md' | 'json' | 'csv';
    content: string;
  }) => Promise<void>;
}> = ({ onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [extension, setExtension] = useState<'txt' | 'md' | 'json' | 'csv'>('md');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('Dê um nome ao documento.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), extension, content });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erro ao criar documento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Novo texto ou nota" onClose={onClose} maxWidth="max-w-lg">
      <form onSubmit={handle} className="space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome do arquivo (ex.: Lista de compras)"
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
          <select
            value={extension}
            onChange={(e) => setExtension(e.target.value as 'txt' | 'md' | 'json' | 'csv')}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-blue-500"
          >
            <option value="md">.md</option>
            <option value="txt">.txt</option>
            <option value="csv">.csv</option>
            <option value="json">.json</option>
          </select>
        </div>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={9}
          placeholder="Escreva seu texto, anotações, código ou planilha CSV..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 font-mono text-xs leading-relaxed text-slate-900 dark:text-white outline-none focus:border-blue-500"
        />
        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {busy ? 'Salvando...' : 'Salvar na nuvem'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

export const RenameModal: React.FC<{
  initialName: string;
  initialDescription?: string;
  showDescription?: boolean;
  onClose: () => void;
  onSubmit: (name: string, description?: string) => Promise<void>;
}> = ({ initialName, initialDescription = '', showDescription = false, onClose, onSubmit }) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('Informe um nome válido.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim(), showDescription ? description.trim() : undefined);
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erro ao renomear.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Renomear item" onClose={onClose}>
      <form onSubmit={handle} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Novo nome
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
        </div>
        {showDescription && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Descrição opcional
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Adicione contexto para facilitar a busca..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>
        )}
        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

export const MoveModal: React.FC<{
  folders: CloudFolder[];
  movingFolderIds: string[];
  onClose: () => void;
  onMove: (targetFolderId: string | null) => Promise<void>;
}> = ({ folders, movingFolderIds, onClose, onMove }) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const available = folders.filter(
    (f) => !f.trashedAt && movingFolderIds.every((mid) => canMoveFolder(folders, mid, f.id))
  );

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onMove(selected);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Mover para pasta" onClose={onClose}>
      <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-left transition-colors cursor-pointer ${
            selected === null
              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Folder className="h-4 w-4 text-slate-400" />
          <span>Minha nuvem (raiz)</span>
        </button>
        {available.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setSelected(f.id)}
            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-left transition-colors cursor-pointer ${
              selected === f.id
                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Folder className="h-4 w-4 shrink-0" style={{ color: f.color }} />
            <span className="truncate">{f.name}</span>
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleConfirm}
          className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          {busy ? 'Movendo...' : 'Mover aqui'}
        </button>
      </div>
    </ModalFrame>
  );
};

export const ShareModal: React.FC<{
  token: string;
  file: CloudFile;
  shares: CloudShareRecord[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}> = ({ token, file, shares, onClose, onRefresh }) => {
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fileShares = shares.filter((s) => s.fileId === file.id);

  const handleShareUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createCloudShare(token, { fileId: file.id, mode: 'user', recipient: recipient.trim() });
      setRecipient('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao compartilhar.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await createCloudShare(token, { fileId: file.id, mode: 'link' });
      if (res.shareUrl) {
        const full = `${window.location.origin}${res.shareUrl}`;
        setGeneratedLink(full);
        await onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar link.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (shareId: string) => {
    setBusy(true);
    try {
      await revokeCloudShare(token, shareId);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title={`Compartilhar "${file.name}"`} onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-5">
        <form onSubmit={handleShareUser} className="space-y-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Enviar acesso por ID único (USR-...) ou @usuário
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Ex.: @maria ou USR-4821-K"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" /> Convidar
            </button>
          </div>
        </form>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Link de compartilhamento revogável
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Qualquer pessoa com o link pode baixar até você revogar.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCreateLink}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" /> Gerar link
            </button>
          </div>

          {generatedLink && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-2.5">
              <input
                type="text"
                readOnly
                value={generatedLink}
                className="flex-1 bg-transparent font-mono text-xs text-blue-900 dark:text-blue-200 outline-none truncate"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(generatedLink);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        {fileShares.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Acessos ativos ({fileShares.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {fileShares.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {s.targetUserId
                        ? `${s.targetName || 'Usuário'} (@${s.targetHandle || 'usuario'})`
                        : `Link ativo (${s.shareTokenPreview || 'token'})`}
                    </div>
                    {s.targetAppId && (
                      <div className="text-xs font-mono text-slate-400">{s.targetAppId}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevoke(s.id)}
                    title="Revogar acesso"
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Revogar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalFrame>
  );
};

export const ConfirmDeleteModal: React.FC<{
  title: string;
  description: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}> = ({ title, description, confirmLabel = 'Excluir definitivamente', onClose, onConfirm }) => {
  const [busy, setBusy] = useState(false);
  return (
    <ModalFrame title={title} onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
      <div className="flex justify-end gap-2 mt-6">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onClose();
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          {busy ? 'Excluindo...' : confirmLabel}
        </button>
      </div>
    </ModalFrame>
  );
};

export const AccountModal: React.FC<{
  token: string;
  account: CloudUserAccount;
  summary: CloudStorageSummary;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onProfileUpdated: (profile: CloudUserAccount) => void;
  onExportBackup: () => void;
  onSignOut: () => void;
  onClose: () => void;
}> = ({
  token,
  account,
  summary,
  theme,
  onToggleTheme,
  onProfileUpdated,
  onExportBackup,
  onSignOut,
  onClose,
}) => {
  const [name, setName] = useState(account.name);
  const [bio, setBio] = useState(account.bio || '');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const updated = await updateAccountProfile(token, { name: name.trim(), bio: bio.trim() });
      onProfileUpdated(updated);
      setStatusMsg('Perfil atualizado.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPwd || !newPwd) return;
    setBusy(true);
    setStatusMsg(null);
    setErrMsg(null);
    try {
      await changeAccountPassword(token, currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setStatusMsg('Senha atualizada com sucesso.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao trocar senha.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Minha conta e ID único" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">Seu ID único da nuvem</div>
            <div className="text-base font-mono font-semibold text-slate-900 dark:text-white tracking-wide mt-0.5">
              {account.appId}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              @{account.handle} · {formatBytes(summary.usedBytes + summary.trashBytes)} de 2,00 TB
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(account.appId);
              setCopiedId(true);
              window.setTimeout(() => setCopiedId(false), 1600);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
          >
            {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedId ? 'Copiado' : 'Copiar ID'}
          </button>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">Dados da conta</div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Seu nome"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
          <input
            type="text"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Descrição curta da sua nuvem"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Salvar alterações
          </button>
        </form>

        <form onSubmit={handleSavePassword} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">Alterar senha</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder="Senha atual"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="Nova senha forte"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !currentPwd || !newPwd}
            className="rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Atualizar senha
          </button>
        </form>

        {statusMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{statusMsg}</p>}
        {errMsg && <p className="text-xs text-red-600 dark:text-red-400">{errMsg}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Índice JSON
            </button>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" /> Sair da conta
          </button>
        </div>
      </div>
    </ModalFrame>
  );
};
