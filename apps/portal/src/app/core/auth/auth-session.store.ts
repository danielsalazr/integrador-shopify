import { inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface SessionUser {
  id: string;
  displayName: string;
  role: 'seller' | 'operations';
  sellerId: string | null;
  sellerName: string | null;
}
interface SessionResponse {
  user: SessionUser;
  csrfToken: string;
}
@Injectable({ providedIn: 'root' })
export class AuthSessionStore {
  private readonly http = inject(HttpClient);
  private restored = false;
  private pending: Promise<SessionUser | null> | null = null;
  readonly user = signal<SessionUser | null>(null);
  readonly csrfToken = signal('');
  readonly error = signal('');
  readonly busy = signal(false);

  async restore(): Promise<SessionUser | null> {
    if (this.restored) return this.user();
    if (this.pending) return this.pending;
    this.pending = this.loadSession();
    try {
      return await this.pending;
    } finally {
      this.pending = null;
    }
  }
  private async loadSession(): Promise<SessionUser | null> {
    try {
      const session = await firstValueFrom(this.http.get<SessionResponse>('/api/auth/session'));
      this.user.set(session.user);
      this.csrfToken.set(session.csrfToken);
      this.restored = true;
      return session.user;
    } catch (error) {
      this.clear();
      if (!(error instanceof HttpErrorResponse && error.status === 401))
        this.error.set('No pudimos consultar la sesión. Comprueba la conexión con el servidor.');
      return null;
    }
  }
  async login(email: string, password: string): Promise<boolean> {
    this.busy.set(true);
    this.error.set('');
    try {
      const session = await firstValueFrom(
        this.http.post<SessionResponse>('/api/auth/login', { email, password }),
      );
      this.user.set(session.user);
      this.csrfToken.set(session.csrfToken);
      this.restored = true;
      return true;
    } catch (error) {
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 401
          ? 'Correo o contraseña incorrectos.'
          : error instanceof HttpErrorResponse && error.status === 429
            ? 'Demasiados intentos. Intenta de nuevo en 15 minutos.'
            : 'No pudimos iniciar sesión. Intenta de nuevo.',
      );
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  async logout(): Promise<boolean> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', {}));
      this.clear();
      return true;
    } catch {
      this.error.set('No pudimos cerrar la sesión en el servidor. Intenta de nuevo.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  clear(): void {
    this.user.set(null);
    this.csrfToken.set('');
    this.restored = true;
  }
  home(): string {
    return this.user()?.role === 'operations' ? '/operations/orders' : '/seller/opportunities';
  }
}
