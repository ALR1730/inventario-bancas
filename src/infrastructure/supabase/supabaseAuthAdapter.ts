import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { AuthUser } from '../../domain/authEntities';
import { DomainError } from '../../domain/entities';
import type { AuthPort, AuthSignUpResult, SignInInput, SignUpInput } from '../../domain/ports';

function mapSupabaseUser(user: User | null): AuthUser | null {
  if (!user || !user.email) {
    return null;
  }
  const metaName =
    typeof user.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name.trim()
      : '';
  return {
    id: user.id,
    email: user.email,
    fullName: metaName || user.email.split('@')[0] || 'Usuario',
  };
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (lower.includes('user already registered')) {
    return 'Este correo ya tiene una cuenta registrada. Inicia sesión.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de iniciar sesión.';
  }
  return message;
}

export class SupabaseAuthAdapter implements AuthPort {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const { data } = await this.client.auth.getSession();
    return mapSupabaseUser(data.session?.user ?? null);
  }

  async signUp(input: SignUpInput): Promise<AuthSignUpResult> {
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}${import.meta.env.BASE_URL}`
        : undefined;

    const { data, error } = await this.client.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          full_name: input.fullName,
        },
      },
    });

    if (error) {
      throw new DomainError('VALIDATION_ERROR', translateAuthError(error.message));
    }

    const mapped = mapSupabaseUser(data.user);
    const hasActiveSession = Boolean(data.session);
    return {
      user: hasActiveSession ? mapped : null,
      requiresEmailConfirmation: !hasActiveSession,
    };
  }

  async signIn(input: SignInInput): Promise<AuthUser> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user) {
      throw new DomainError(
        'VALIDATION_ERROR',
        translateAuthError(error?.message ?? 'No se pudo iniciar sesión.')
      );
    }

    const mapped = mapSupabaseUser(data.user);
    if (!mapped) {
      throw new DomainError('VALIDATION_ERROR', 'La cuenta no posee un correo válido.');
    }
    return mapped;
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      listener(mapSupabaseUser(session?.user ?? null));
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }
}
