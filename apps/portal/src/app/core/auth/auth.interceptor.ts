import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthSessionStore } from './auth-session.store';
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/')) return next(request);
  const auth = inject(AuthSessionStore);
  const router = inject(Router);
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  const csrf = auth.csrfToken();
  const forwarded = request.clone({
    withCredentials: true,
    ...(unsafe && csrf ? { setHeaders: { 'X-CSRF-Token': csrf } } : {}),
  });
  return next(forwarded).pipe(
    catchError((error) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !['/api/auth/login', '/api/auth/session'].includes(request.url)
      ) {
        auth.clear();
        void router.navigateByUrl('/login');
      }
      return throwError(() => error);
    }),
  );
};
