import { HTTP_INTERCEPTORS } from '@angular/common/http';
import {
  APP_INITIALIZER,
  ApplicationRef,
  ComponentRef,
  EnvironmentInjector,
  NgModule,
  NgZone,
  createComponent
} from '@angular/core';
import { loadTranslations } from '@angular/localize';
import { NavigationEnd, Route, Router, RouterModule, Routes, UrlSegment } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from 'src/app/core/auth.service';
import { ActivatedUserGuardService } from 'src/app/core/guards/activated-user-guard.service';
import { LanguageCodeHelper } from 'src/app/language-code-helper';
import { ExtPublicDeliveryReceiptComponent } from '../receipt/ext-public-delivery-receipt.component';
import { ExtBatchHistoryActionsComponent } from '../receipt/ext-batch-history-actions.component';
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
  envInjector: EnvironmentInjector,
  authService: AuthService,
  ngZone: NgZone
): () => Promise<void> {
  return async () => {
    // 0) Await deterministic Keycloak SSO bootstrap before route guards run
    if (authService instanceof ExtAuthService) {
      await authService.initializeAuth();
    }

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

    // 3) Mount ExtCompanyNavItemsComponent and ExtBatchHistoryActionsComponent dynamically without editing core templates
    let mountedRef: ComponentRef<ExtCompanyNavItemsComponent> | null = null;
    let mountedBatchActionsRef: ComponentRef<ExtBatchHistoryActionsComponent> | null = null;

    const syncExtSlots = () => {
      if (typeof document === 'undefined') {
        return;
      }
      const hostEl = document.getElementById('ext-company-nav-slot');
      if (hostEl && !hostEl.hasAttribute('data-ext-mounted')) {
        ngZone.run(() => {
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
          mountedRef.changeDetectorRef.detectChanges();
        });
      }

      const batchWrapper = document.querySelector('app-batch-history .af-form-wrapper');
      if (batchWrapper && !batchWrapper.querySelector('[data-ext-batch-mounted]')) {
        ngZone.run(() => {
          if (mountedBatchActionsRef) {
            appRef.detachView(mountedBatchActionsRef.hostView);
            mountedBatchActionsRef.destroy();
          }
          const slotDiv = document.createElement('div');
          slotDiv.setAttribute('data-ext-batch-mounted', 'true');
          const firstRow = batchWrapper.querySelector('.af-form-row');
          if (firstRow && firstRow.nextSibling) {
            batchWrapper.insertBefore(slotDiv, firstRow.nextSibling);
          } else {
            batchWrapper.prepend(slotDiv);
          }
          mountedBatchActionsRef = createComponent(ExtBatchHistoryActionsComponent, {
            environmentInjector: envInjector,
            hostElement: slotDiv
          });
          appRef.attachView(mountedBatchActionsRef.hostView);
          mountedBatchActionsRef.changeDetectorRef.detectChanges();
        });
      }
    };

    router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      setTimeout(syncExtSlots, 0);
    });
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      const observer = new MutationObserver(() => syncExtSlots());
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
      deps: [Router, ApplicationRef, EnvironmentInjector, AuthService, NgZone],
      multi: true
    }
  ]
})
export class ExtCoreModule {}
