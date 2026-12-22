import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthSessionStore, SessionUser } from './auth-session.store';
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthSessionStore);
  const router = inject(Router);
  return (await auth.restore()) ? router.parseUrl(auth.home()) : true;
};
export const homeGuard: CanActivateFn = async () => {
  const auth = inject(AuthSessionStore);
  const router = inject(Router);
  return router.parseUrl((await auth.restore()) ? auth.home() : '/login');
};
export function roleGuard(role: SessionUser['role']): CanActivateFn {
  return async () => {
    const auth = inject(AuthSessionStore);
    const router = inject(Router);
    const user = await auth.restore();
    return !user
      ? router.parseUrl('/login')
      : user.role === role
        ? true
        : router.parseUrl(auth.home());
  };
}
