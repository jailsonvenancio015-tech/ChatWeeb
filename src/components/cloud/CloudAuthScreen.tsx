import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  Eye,
  EyeOff,
  FolderLock,
  HardDrive,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CloudUserAccount } from '../../types/cloud';
import { validateStrongPassword } from '../../utils/meshProtocol';
import {
  getSavedAccounts,
  loginAccount,
  registerAccount,
  removeSavedAccount,
  type SavedCloudAccountEntry,
} from './cloudApi';

interface CloudAuthScreenProps {
  onAuthenticated: (token: string, profile: CloudUserAccount) => void;
}

export const CloudAuthScreen: React.FC<CloudAuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedCloudAccountEntry[]>(() =>
    getSavedAccounts()
  );

  const pwdCheck = useMemo(() => validateStrongPassword(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUser = username.trim().toLowerCase().replace(/^@/, '');
    if (!cleanUser || !password) {
      setError('Preencha seu @usuário e senha.');
      return;
    }
    if (mode === 'register') {
      if (!name.trim()) {
        setError('Informe seu nome para criar sua nuvem.');
        return;
      }
      if (!pwdCheck.ok) {
        setError(`Senha fraca. Falta: ${pwdCheck.unmet.join(', ')}.`);
        return;
      }
    }

    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await loginAccount(cleanUser, password)
          : await registerAccount({ name: name.trim(), username: cleanUser, password });
      onAuthenticated(result.token, result.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao acessar sua conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickEnter = (entry: SavedCloudAccountEntry) => {
    onAuthenticated(entry.token, {
      id: entry.id,
      appId: entry.appId,
      name: entry.name,
      handle: entry.handle,
      bio: '',
      avatarUrl: entry.avatarUrl || '',
      accentColor: '#2563eb',
      joinedAt: Date.now(),
    });
  };

  const handleForgetAccount = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    removeSavedAccount(id);
    setSavedAccounts(getSavedAccounts());
  };

  return (
    <div className="min-h-dvh w-full overflow-y-auto bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 safe-top safe-bottom">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col lg:flex-row lg:items-center lg:gap-16 px-4 sm:px-6 py-6 sm:py-10 lg:py-16">
        {/* Left editorial intro */}
        <div className="flex-1 mb-6 lg:mb-0">
          <div className="flex items-center gap-2.5 mb-5 sm:mb-8">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-blue-600 text-white shrink-0">
              <Cloud className="h-5 w-5" strokeWidth={2.2} />
            </div>
            <span className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Pappo Nuvem
            </span>
          </div>

          <h1
            className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.14] max-w-xl"
            style={{ textWrap: 'balance' }}
          >
            Seu espaço pessoal de 2 TB para guardar tudo com segurança.
          </h1>
          <p className="mt-2.5 sm:mt-4 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
            Organize fotos, vídeos, PDFs, textos e arquivos em pastas rápidas. Cada conta recebe
            seu próprio ID único e acesso isolado em qualquer dispositivo.
          </p>

          <div className="hidden lg:grid mt-10 grid-cols-3 gap-6 border-t border-slate-200 dark:border-slate-800 pt-7 max-w-xl">
            <div>
              <HardDrive className="h-5 w-5 text-blue-600 dark:text-blue-400 mb-2" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                2,00 TB por conta
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Armazenamento separado por categoria com controle total do espaço.
              </p>
            </div>
            <div>
              <FolderLock className="h-5 w-5 text-blue-600 dark:text-blue-400 mb-2" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                ID único privado
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Compartilhe arquivos apenas com quem você autorizar por ID ou link.
              </p>
            </div>
            <div>
              <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400 mb-2" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Nada se perde
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Lixeira com restauração em um clique e verificação SHA-256.
              </p>
            </div>
          </div>

          {savedAccounts.length > 0 && (
            <div className="mt-10 max-w-lg">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                Contas salvas neste dispositivo
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
                {savedAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleQuickEnter(acc)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {acc.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {acc.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          @{acc.handle} · {acc.appId}
                        </div>
                      </div>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => handleForgetAccount(acc.id, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleForgetAccount(acc.id, e as unknown as React.MouseEvent);
                        }
                      }}
                      title="Remover atalho"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right auth card */}
        <div className="w-full max-w-md mx-auto lg:mx-0">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Criar conta
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Entrar
              </button>
            </div>

            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
              {mode === 'register' ? 'Crie sua nuvem de 2 TB' : 'Acesse sua nuvem'}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'register'
                ? 'Você receberá um ID único exclusivo (USR-...) assim que entrar.'
                : 'Entre com seu @usuário e senha para ver seus arquivos.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Nome completo
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Ana Silva"
                    autoComplete="name"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Usuário (@handle único)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                    @
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/^@/, ''))}
                    placeholder="anasilva"
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-8 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-3.5 pr-11 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === 'register' && password.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {[
                      { label: '8+ caracteres', ok: password.length >= 8 },
                      { label: 'Maiúscula', ok: /[A-Z]/.test(password) },
                      { label: 'Número', ok: /\d/.test(password) },
                      { label: 'Símbolo', ok: /[^A-Za-z0-9]/.test(password) },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={`inline-flex items-center gap-1 ${
                          rule.ok
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        {rule.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 px-4 h-12 sm:h-11 text-sm font-semibold text-white transition-all cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Acessando...'
                    : mode === 'register'
                      ? 'Criar minha nuvem'
                      : 'Entrar na nuvem'}
                </span>
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          </div>

          <div className="lg:hidden mt-6 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 px-2 py-3">
              <HardDrive className="h-4 w-4 text-blue-600 dark:text-blue-400 mx-auto mb-1" />
              <div className="text-[11px] font-semibold text-slate-900 dark:text-white tabular-nums">
                2,00 TB
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">por conta</div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 px-2 py-3">
              <FolderLock className="h-4 w-4 text-blue-600 dark:text-blue-400 mx-auto mb-1" />
              <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                ID único
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">privado</div>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 px-2 py-3">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 mx-auto mb-1" />
              <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                Lixeira
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">SHA-256</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
