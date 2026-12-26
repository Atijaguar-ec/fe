import { HTTP_INTERCEPTORS } from '@angular/common/http';
import {
  APP_INITIALIZER,
  ApplicationRef,
  ComponentRef,
  EnvironmentInjector,
  NgModule,
  createComponent
} from '@angular/core';
import { loadTranslations } from '@angular/localize';
import { NavigationEnd, Route, Router, RouterModule, Routes, UrlSegment } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from 'src/app/core/auth.service';
import { ActivatedUserGuardService } from 'src/app/core/guards/activated-user-guard.service';
import { LanguageCodeHelper } from 'src/app/language-code-helper';
import { ExtPublicDeliveryReceiptComponent } from '../receipt/ext-public-delivery-receipt.component';
import { ExtCompanyNavItemsComponent } from './ext-company-nav-items.component';
import { isMfeRuntimeEnabled } from './ext-host-context.service';
import { ExtAuthService, ExtBearerTokenInterceptor } from './ext-keycloak-auth.service';

export function mfePrefixMatcher(segments: UrlSegment[]) {
  if (segments.length >= 2 && segments[0].path === 'mfe') {
    return {
      consumed: segments,
      posParams: { slug: segments[1] }
    };
  }
  return null;
}

const STATIC_EXT_ROUTES: Routes = [
  {
    path: 'public/ext/delivery-receipt/:id',
    component: ExtPublicDeliveryReceiptComponent,
    pathMatch: 'full'
  },
  {
    path: 'public/delivery-receipt/:id',
    component: ExtPublicDeliveryReceiptComponent,
    pathMatch: 'full'
  },
  {
    path: 'ext',
    canActivate: [ActivatedUserGuardService],
    loadChildren: () => import('../ext.module').then(m => m.ExtModule)
  }
];

export function initExtRuntime(
  router: Router,
  appRef: ApplicationRef,
  envInjector: EnvironmentInjector
): () => Promise<void> {
  return async () => {
    // 1) Load runtime extension translations without mutating tracked core locale files
    const locale = LanguageCodeHelper.getCurrentLocale() || 'es';
    const supported = locale === 'en' ? 'en' : 'es';
    try {
      const resp = await fetch(`./assets/locale/ext/${supported}.json`);
      if (resp.ok) {
        const payload = await resp.json();
        if (payload?.translations) {
          loadTranslations(payload.translations);
        }
      }
    } catch {
      // Fallback inline defaults remain active
    }

    // 2) Register /mfe/:slug/** ONLY when MFE_ENABLED=true (Camarón); Cacao has 0 /mfe routes
    if (isMfeRuntimeEnabled()) {
      const mfeRoute: Route = {
        matcher: mfePrefixMatcher,
        canActivate: [ActivatedUserGuardService],
        loadChildren: () => import('../mfe-host/ext-mfe-host.routes').then(m => m.EXT_MFE_HOST_ROUTES)
      };
      router.resetConfig([mfeRoute, ...router.config]);
    }

    // 3) Mount ExtCompanyNavItemsComponent dynamically into #ext-company-nav-slot when left panel renders
    let mountedRef: ComponentRef<ExtCompanyNavItemsComponent> | null = null;
    const syncNavSlot = () => {
      if (typeof document === 'undefined') {
        return;
      }
      const hostEl = document.getElementById('ext-company-nav-slot');
      if (hostEl && !hostEl.hasAttribute('data-ext-mounted')) {
        if (mountedRef) {
          appRef.detachView(mountedRef.hostView);
          mountedRef.destroy();
        }
        hostEl.setAttribute('data-ext-mounted', 'true');
        mountedRef = createComponent(ExtCompanyNavItemsComponent, {
          environmentInjector: envInjector,
          hostElement: hostEl
        });
        appRef.attachView(mountedRef.hostView);
      }
    };

    router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      setTimeout(syncNavSlot, 0);
    });
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      const observer = new MutationObserver(() => syncNavSlot());
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  };
}

@NgModule({
  imports: [
    RouterModule.forChild(STATIC_EXT_ROUTES)
  ],
  exports: [RouterModule],
  providers: [
    { provide: AuthService, useClass: ExtAuthService },
    { provide: HTTP_INTERCEPTORS, useClass: ExtBearerTokenInterceptor, multi: true },
    {
      provide: APP_INITIALIZER,
      useFactory: initExtRuntime,
      deps: [Router, ApplicationRef, EnvironmentInjector],
      multi: true
    }
  ]
})
export class ExtCoreModule {}
