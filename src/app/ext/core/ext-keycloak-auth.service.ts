import { Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import Keycloak from 'keycloak-js';
import { Observable, from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { UserControllerService } from 'src/api/api/userController.service';
import { AuthService } from 'src/app/core/auth.service';
import { ExtHostContextService } from './ext-host-context.service';

export function isKeycloakAuthMode(): boolean {
  const win = typeof window !== 'undefined' ? (window as unknown as Record<string, Record<string, unknown>>) : {};
  return String(win['env']?.['AUTH_MODE'] || 'native').toLowerCase() === 'keycloak';
}

export function isPublicExtPath(pathname: string): boolean {
  return /\/(public\/ext|public\/delivery-receipt|p-cd|q-cd|q\/|p\/)/.test(pathname);
}

@Injectable()
export class ExtAuthService extends AuthService {

  private keycloak: Keycloak | null = null;
  private initPromise: Promise<boolean> = Promise.resolve(false);

  constructor(
    route: ActivatedRoute,
    router: Router,
    userController: UserControllerService,
    hostContext: ExtHostContextService
  ) {
    super(route, router, userController);
    hostContext.registerTokenProvider(() => this.getActiveBearerToken());

    if (isKeycloakAuthMode() && typeof window !== 'undefined' && !isPublicExtPath(window.location.pathname)) {
      this.initPromise = this.initKeycloakSession();
    }
  }

  private async initKeycloakSession(): Promise<boolean> {
    const win = window as unknown as Record<string, Record<string, string>>;
    const url = win['env']?.['KEYCLOAK_URL'];
    const realm = win['env']?.['KEYCLOAK_REALM'] || 'inatrace';
    const clientId = win['env']?.['KEYCLOAK_CLIENT_ID'] || 'inatrace-fe';
    if (!url) {
      return false;
    }
    this.keycloak = new Keycloak({ url, realm, clientId });
    try {
      const isLoginRoute = /\/login(\/|$|\?)/.test(window.location.pathname);
      const authenticated = await this.keycloak.init({
        onLoad: isLoginRoute ? 'login-required' : 'check-sso',
        pkceMethod: 'S256',
        checkLoginIframe: false,
        redirectUri: isLoginRoute ? `${window.location.origin}/es/home` : undefined
      });
      if (authenticated && this.keycloak.token) {
        try {
          localStorage.setItem('access_token', this.keycloak.token);
        } catch {
          // Ignore storage quota errors
        }
      }
      return authenticated;
    } catch {
      return false;
    }
  }

  async getActiveBearerToken(): Promise<string | null> {
    await this.initPromise;
    if (!this.keycloak || !this.keycloak.authenticated) {
      return null;
    }
    try {
      await this.keycloak.updateToken(30);
      if (this.keycloak.token) {
        try {
          localStorage.setItem('access_token', this.keycloak.token);
        } catch {
          // Ignore storage errors
        }
      }
      return this.keycloak.token || null;
    } catch {
      return null;
    }
  }

  override login(username: string, password: string, redirect: unknown = null): void {
    if (isKeycloakAuthMode() && this.keycloak) {
      this.keycloak.login({
        redirectUri: window.location.origin + (typeof redirect === 'string' ? redirect : '/es/home')
      });
      return;
    }
    super.login(username, password, redirect as null);
  }

  override async logout(): Promise<void> {
    if (isKeycloakAuthMode() && this.keycloak && this.keycloak.authenticated) {
      sessionStorage.clear();
      localStorage.removeItem('access_token');
      await this.keycloak.logout({ redirectUri: window.location.origin });
      return;
    }
    await super.logout();
  }
}

@Injectable()
export class ExtBearerTokenInterceptor implements HttpInterceptor {

  constructor(private authService: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (!isKeycloakAuthMode() || isPublicExtPath(req.url) || !(this.authService instanceof ExtAuthService)) {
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
