import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  FolderHeart,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { validateStrongPassword } from '../../utils/cloudUtils';
import {
  getSavedAccounts,
  loginAccount,
  registerAccount,
  removeSavedAccountMeta,
  type SavedAccountMeta,
} from '../../services/cloudApi';
import type { CloudUserAccount } from '../../types/cloud';

interface AuthScreenProps {
  onAuthenticated: (user: CloudUserAccount) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountMeta[]>(() =>
    getSavedAccounts()
  );

  const pwdCheck = useMemo(() => validateStrongPassword(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanHandle = handle.trim().toLowerCase().replace(/^@+/, '');
    if (!cleanHandle || !password) {
      setError('Preencha seu @usuário e senha.');
      return;
    }
    if (mode === 'register') {
      if (name.trim().length < 2) {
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
      const user =
        mode === 'register'
          ? await registerAccount({ name: name.trim(), handle: cleanHandle, password })
          : await loginAccount({ handle: cleanHandle, password });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-dvh flex-1 w-full flex flex-col lg:flex-row safe-top safe-bottom"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Editorial left visual panel on desktop */}
      <div className="hidden lg:flex lg:w-[52%] relative overflow-hidden bg-slate-950 text-white p-12 flex-col justify-between">
        <img
          src="/src/assets/images/auth_hero_architecture.jpg"
          alt="Arquitetura moderna minimalista"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/35" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white text-slate-950 flex items-center justify-center">
            <Cloud size={20} strokeWidth={2.2} />
          </div>
          <span className="text-lg font-bold tracking-tight">Pappo Cloud</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <h1
            className="text-4xl xl:text-5xl font-bold leading-[1.12] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Seus arquivos preservados para sempre na sua conta privada.
          </h1>
          <p className="text-base text-slate-200 leading-relaxed max-w-md">
            Tudo que você envia é lido e guardado internamente como código íntegro. Você vê
            sempre o arquivo real, personaliza cada pasta e controla quem visualiza ou baixa.
          </p>

          <div className="pt-2 grid grid-cols-3 gap-4 text-sm text-slate-200 border-t border-white/15">
            <div className="space-y-1">
              <ShieldCheck size={18} className="text-sky-300" />
              <p className="font-semibold text-white">Cofre privado</p>
              <p className="text-xs text-slate-300">Somente o dono acessa os arquivos</p>
            </div>
            <div className="space-y-1">
              <FolderHeart size={18} className="text-emerald-300" />
              <p className="font-semibold text-white">1.500+ ícones</p>
              <p className="text-xs text-slate-300">Pastas com cores e 7 grades</p>
            </div>
            <div className="space-y-1">
              <Lock size={18} className="text-amber-300" />
              <p className="font-semibold text-white">Links auditados</p>
              <p className="text-xs text-slate-300">Veja quem abriu, data e hora</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Pappo Cloud · Preservação interna verificada · Desktop e Celular
        </div>
      </div>

      {/* Right auth form */}
      <div className="flex-1 flex flex-col justify-center items-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile brand */}
          <div className="lg:hidden flex items-center gap-2.5 justify-center">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center btn-accent"
            >
              <Cloud size={21} strokeWidth={2.2} />
            </div>
            <span className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Pappo Cloud
            </span>
          </div>

          <div className="space-y-1.5 text-center lg:text-left">
            <h2 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {mode === 'login' ? 'Acessar minha nuvem' : 'Criar conta privada'}
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {mode === 'login'
                ? 'Entre com seu @usuário e senha para ver seus arquivos preservados.'
                : 'Monte seu espaço organizado com pastas personalizadas e links com permissão.'}
            </p>
          </div>

          {/* Saved recent accounts */}
          {savedAccounts.length > 0 && mode === 'login' && (
            <div className="space-y-2">
              <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Contas recentes neste dispositivo
              </p>
              <div className="grid gap-1.5">
                {savedAccounts.map((acc) => (
                  <div
                    key={acc.handle}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setHandle(acc.handle)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 overflow-hidden"
                        style={{ backgroundColor: acc.accentColor || '#2563EB' }}
                      >
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          acc.name.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {acc.name}
                        </p>
                        <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          @{acc.handle}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover conta ${acc.handle}`}
                      onClick={() => {
                        removeSavedAccountMeta(acc.handle);
                        setSavedAccounts(getSavedAccounts());
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mode switch */}
          <div
            className="grid grid-cols-2 p-1 rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Criar conta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Seu nome
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Jailson Venâncio"
                  autoComplete="name"
                  className="w-full h-12 px-3.5 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-handle"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Usuário (@handle)
              </label>
              <input
                id="auth-handle"
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="ex: seuusuario"
                autoComplete="username"
                className="w-full h-12 px-3.5 rounded-xl text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Senha
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres com letra e número"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full h-12 pl-3.5 pr-12 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg flex items-center justify-center"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {mode === 'register' && password.length > 0 && !pwdCheck.ok && (
                <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Falta: {pwdCheck.unmet.join(', ')}.
                </p>
              )}
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl text-sm font-semibold btn-accent flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Processando...'
                  : mode === 'login'
                  ? 'Entrar na nuvem'
                  : 'Criar minha nuvem'}
              </span>
              <ArrowRight size={17} />
            </button>
          </form>

          <p className="text-center text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Cada conta recebe um <strong style={{ color: 'var(--text-secondary)' }}>ID único (USR-...)</strong> e armazenamento permanente de 2 TB protegido no banco de dados.
          </p>
        </div>
      </div>
    </div>
  );
};
