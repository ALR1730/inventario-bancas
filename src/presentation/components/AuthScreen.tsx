import React, { useState } from 'react';
import { CloudOff, KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { AUTH_LIMITS } from '../../domain/authEntities';

export interface AuthScreenProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (fullName: string, email: string, password: string) => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLogin, onRegister }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await onLogin(email, password);
      } else {
        await onRegister(fullName, email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0b1f3a] text-white shadow-lg">
            <LockKeyhole className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
            Inventario Almacén &amp; Bancas
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Accede con tu cuenta para sincronizar tu inventario
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl bg-white shadow-lg">
          <div className="grid grid-cols-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-3 text-sm font-bold transition ${
                mode === 'login'
                  ? 'border-b-2 border-blue-600 text-blue-700'
                  : 'text-slate-500'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-3 text-sm font-bold transition ${
                mode === 'register'
                  ? 'border-b-2 border-blue-600 text-blue-700'
                  : 'text-slate-500'
              }`}
            >
              Crear Cuenta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
            {error && (
              <p className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-full-name" className="mb-1 block text-xs font-semibold text-slate-600">
                  Nombre completo
                </label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={AUTH_LIMITS.MAX_FULL_NAME_LENGTH}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Angel Luis Rosario"
                    className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-slate-600">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  maxLength={AUTH_LIMITS.MAX_EMAIL_LENGTH}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1 block text-xs font-semibold text-slate-600">
                Contraseña
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={AUTH_LIMITS.MIN_PASSWORD_LENGTH}
                  maxLength={AUTH_LIMITS.MAX_PASSWORD_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-blue-700 py-3 text-sm font-extrabold text-white shadow-md disabled:opacity-60"
            >
              {busy
                ? 'Procesando...'
                : mode === 'login'
                  ? 'Entrar al Inventario'
                  : 'Crear Cuenta y Entrar'}
            </button>
          </form>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-500">
          <CloudOff className="h-3.5 w-3.5" />
          Los datos se guardan en tu nube privada y funcionan offline en la calle.
        </p>
      </div>
    </div>
  );
};
