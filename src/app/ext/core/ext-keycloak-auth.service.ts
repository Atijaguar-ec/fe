import { Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import Keycloak from 'keycloak-js';
import { EMPTY, Observable, ReplaySubject, firstValueFrom, from, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { UserControllerService } from 'src/api/api/userController.service';
import { ApiUserGet } from 'src/api/model/apiUserGet';
import { AuthService } from 'src/app/core/auth.service';
import { LanguageCodeHelper } from 'src/app/language-code-helper';
import { ExtHostContextService } from './ext-host-context.service';

export function isKeycloakAuthMode(): boolean {
  const win = typeof window !== 'undefined' ? (window as unknown as Record<string, Record<string, unknown>>) : {};
  return String(win['env']?.['AUTH_MODE'] || 'native').toLowerCase() === 'keycloak';
}

export function isPublicExtPath(pathname: string): boolean {
  return /\/(public\/ext|public\/delivery-receipt|p-cd|q-cd|q\/|p\/)/.test(pathname);
}

export function isLoginOrRootPath(pathname: string): boolean {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  return normalized === '/' || /^\/(?:[a-z]{2}\/)?login$/.test(normalized);
}

export function resolveKeycloakRedirectUri(
  origin: string,
  pathname: string,
  search: string,
  locale: string
): string {
  const safeLocale = locale || 'es';
  if (isLoginOrRootPath(pathname)) {
    return `${origin}/${safeLocale}/home`;
  }
  return `${origin}${pathname}${search || ''}`;
}

@Injectable()
export class ExtAuthService extends AuthService {

  private keycloak: Keycloak | null = null;
  private initPromise: Promise<void> | null = null;
  private allowProfileFetch = !isKeycloakAuthMode();
  private readonly extUserProfileSubject = new ReplaySubject<ApiUserGet | null>(1);

  override userProfile$: Observable<ApiUserGet | null> = this.extUserProfileSubject.asObservable();

  private readonly routerRef: Router;
  private readonly userControllerRef: UserControllerService;

  constructor(
    route: ActivatedRoute,
    router: Router,
    userController: UserControllerService,
    hostContext: ExtHostContextService
  ) {
    super(route, router, userController);
    this.routerRef = router;
    this.userControllerRef = userController;

    hostContext.registerTokenProvider(() => this.getActiveBearerToken());
  }

  /**
   * Controls whether `/api/user/profile` is allowed to hit the network in Keycloak mode.
   * Blocks the parent `AuthService` constructor's premature `setTimeout(refreshUserProfile)`
   * before `keycloak.init()` resolves, and permanently blocks it on public QR routes.
   */
  isProfileFetchAllowed(): boolean {
    return this.allowProfileFetch;
  }

  /**
   * Deterministic auth bootstrap invoked and awaited by APP_INITIALIZER (`initExtRuntime`)
   * so route guards never observe a race-condition `null` profile before Keycloak resolves.
   */
  initializeAuth(): Promise<void> {
    if (typeof window === 'undefined') {
      return Promise.resolve();
    }
    if (!this.initPromise) {
      this.initPromise = isKeycloakAuthMode()
        ? this.runKeycloakBootstrap()
        : this.runNativeBootstrap();
    }
    return this.initPromise;
  }

  private async runNativeBootstrap(): Promise<void> {
    const pathname = window.location.pathname;
    if (isPublicExtPath(pathname) || isLoginOrRootPath(pathname)) {
      this.extUserProfileSubject.next(null);
      return;
    }
    await this.loadUserProfile();
  }

  private async runKeycloakBootstrap(): Promise<void> {
    const pathname = window.location.pathname;
    if (isPublicExtPath(pathname)) {
      this.allowProfileFetch = false;
      this.extUserProfileSubject.next(null);
      return;
    }

    const win = window as unknown as Record<string, Record<string, string>>;
    const url = win['env']?.['KEYCLOAK_URL'];
    const realm = win['env']?.['KEYCLOAK_REALM'] || 'inatrace';
    const clientId = win['env']?.['KEYCLOAK_CLIENT_ID'] || 'inatrace-frontend';
    if (!url) {
      this.extUserProfileSubject.next(null);
      return;
    }

    this.keycloak = new Keycloak({ url, realm, clientId });
    let authenticated = false;
    try {
      authenticated = await this.keycloak.init({
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        checkLoginIframe: false
      });
    } catch {
      this.extUserProfileSubject.next(null);
      return;
    }

    if (authenticated) {
      await this.loadUserProfile();
      if (isLoginOrRootPath(pathname)) {
        this.routerRef.navigate(['/home']).catch(() => undefined);
      }
      return;
    }

    // Redirect unauthenticated users on login, root, or protected SPA routes to Keycloak.
    const locale = LanguageCodeHelper.getCurrentLocale() || 'es';
    const redirectUri = resolveKeycloakRedirectUri(
      window.location.origin,
      pathname,
      window.location.search,
      locale
    );
    const shouldRedirect =
      isLoginOrRootPath(pathname) ||
      /\/(home|my-stock|orders|farmers|dashboard|company|ext|mfe)(\/|$)/.test(pathname);
    if (shouldRedirect) {
      await this.keycloak.login({ redirectUri });
      return;
    }

    this.extUserProfileSubject.next(null);
  }

  private async loadUserProfile(): Promise<void> {
    this.allowProfileFetch = true;
    try {
      const resp = await firstValueFrom(this.userControllerRef.getProfileForUser());
      if (resp?.data) {
        if (resp.data.language) {
          const lang = resp.data.language.toLowerCase();
          LanguageCodeHelper.setCurrentLocale(lang);
          localStorage.setItem('inatraceLocale', lang);
        }
        this.extUserProfileSubject.next(resp.data);
      } else {
        this.extUserProfileSubject.next(null);
      }
    } catch {
      this.extUserProfileSubject.next(null);
    }
  }

  async getActiveBearerToken(): Promise<string | null> {
    if (!this.keycloak || !this.keycloak.authenticated) {
      return null;
    }
    try {
      await this.keycloak.updateToken(30);
      return this.keycloak.token || null;
    } catch {
      return null;
    }
  }

  override login(username: string, password: string, redirect: unknown = null): void {
    if (isKeycloakAuthMode() && this.keycloak) {
      const locale = LanguageCodeHelper.getCurrentLocale() || 'es';
      let targetPath = `/${locale}/home`;
      if (typeof redirect === 'string' && redirect.trim().length > 0) {
        targetPath = redirect.startsWith('/') ? redirect : `/${locale}/${redirect}`;
      } else if (Array.isArray(redirect) && redirect.length > 0) {
        const joined = redirect.map(seg => String(seg).replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
        if (joined) {
          targetPath = `/${locale}/${joined}`;
        }
      }
      this.keycloak.login({ redirectUri: window.location.origin + targetPath });
      return;
    }

    this.allowProfileFetch = true;
    this.userControllerRef.login({ username, password }).pipe(
      catchError(() => of(null))
    ).subscribe(() => {
      this.loadUserProfile().then(() => {
        if (redirect !== null) {
          if (typeof redirect === 'string') {
            this.routerRef.navigate([redirect]).then();
          } else if (Array.isArray(redirect)) {
            this.routerRef.navigate(redirect).then();
          }
        }
      });
    });
  }

  override async logout(): Promise<void> {
    if (isKeycloakAuthMode()) {
      sessionStorage.clear();
      if (this.keycloak && this.keycloak.authenticated) {
        await this.keycloak.logout({ redirectUri: window.location.origin });
      } else {
        this.extUserProfileSubject.next(null);
      }
      return;
    }
    sessionStorage.clear();
    await firstValueFrom(this.userControllerRef.logout());
    this.routerRef.navigate(['login']).then(() => this.extUserProfileSubject.next(null));
  }
}

@Injectable()
export class ExtBearerTokenInterceptor implements HttpInterceptor {

  constructor(private authService: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (!isKeycloakAuthMode() || !(this.authService instanceof ExtAuthService)) {
      return next.handle(req);
    }

    // Short-circuit premature constructor /user/profile calls and public-route profile checks
    if (req.url.includes('/user/profile')) {
      const onPublicPath = typeof window !== 'undefined' && isPublicExtPath(window.location.pathname);
      if (onPublicPath || !this.authService.isProfileFetchAllowed()) {
        return EMPTY;
      }
    }

    if (isPublicExtPath(req.url)) {
      return next.handle(req);
    }

    return from(this.authService.getActiveBearerToken()).pipe(
      switchMap(token => {
        if (!token) {
          return next.handle(req);
        }
        return next.handle(req.clone({
          setHeaders: { Authorization: `Bearer ${token}` }
        }));
      })
    );
  }
}
