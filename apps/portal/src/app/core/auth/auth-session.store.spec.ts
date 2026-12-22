import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthSessionStore } from './auth-session.store';
import { authInterceptor } from './auth.interceptor';
describe('Sesión propia y CSRF del portal', () => {
  let auth: AuthSessionStore, http: HttpTestingController;
  const user = {
    id: 'test-user',
    displayName: 'Usuario ficticio',
    role: 'seller',
    sellerId: 'seller-demo',
    sellerName: 'Seller ficticio',
  };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthSessionStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });
  it('restaura la sesión una vez sin guardar un token de acceso en JavaScript', async () => {
    const result = auth.restore();
    const same = auth.restore();
    http.expectOne('/api/auth/session').flush({ user, csrfToken: 'csrf-test' });
    expect(await result).toEqual(user);
    expect(await same).toEqual(user);
    expect(auth.user()).toEqual(user);
    expect(await auth.restore()).toEqual(user);
  });
  it('envía CSRF al cerrar sesión y borra identidad y datos de sesión', async () => {
    const login = auth.login('user@example.test', 'password-de-prueba');
    const request = http.expectOne('/api/auth/login');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ user, csrfToken: 'csrf-test' });
    expect(await login).toBe(true);
    const logout = auth.logout();
    const close = http.expectOne('/api/auth/logout');
    expect(close.request.headers.get('X-CSRF-Token')).toBe('csrf-test');
    expect(close.request.headers.has('X-Demo-Actor')).toBe(false);
    close.flush(null, { status: 204, statusText: 'No Content' });
    expect(await logout).toBe(true);
    expect(auth.user()).toBeNull();
    expect(auth.csrfToken()).toBe('');
  });
  it('mantiene la sesión si el servidor no confirma el cierre', async () => {
    const login = auth.login('user@example.test', 'password-de-prueba');
    http.expectOne('/api/auth/login').flush({ user, csrfToken: 'csrf-test' });
    await login;
    const logout = auth.logout();
    http.expectOne('/api/auth/logout').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(await logout).toBe(false);
    expect(auth.user()).toEqual(user);
    expect(auth.error()).toContain('No pudimos cerrar');
  });
  it('muestra un error genérico de credenciales y no deja sesión tras login fallido', async () => {
    const login = auth.login('user@example.test', 'password-de-prueba');
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await login).toBe(false);
    expect(auth.user()).toBeNull();
    expect(auth.error()).toBe('Correo o contraseña incorrectos.');
  });
});
