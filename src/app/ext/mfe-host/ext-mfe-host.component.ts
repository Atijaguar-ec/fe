import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, firstValueFrom } from 'rxjs';
import { distinctUntilChanged, filter, map } from 'rxjs/operators';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { LayoutModule } from 'src/app/layout/layout.module';
import { ExtHostContextService, MfeManifestEntry } from '../core/ext-host-context.service';

const loadedRemotes = new Set<string>();
const loadedStyles = new Set<string>();

/**
 * SPA Microfrontend Host (0 iframes, 0 page reloads).
 * Loaded lazily ONLY when MFE_ENABLED === 'true' (e.g. Dufer Shrimp).
 * Mounts Zoneless Angular Custom Elements compiled in the separate Nx repo `inatrace-mfe-workspace`.
 */
@Component({
  selector: 'app-ext-mfe-host',
  standalone: true,
  imports: [CommonModule, LayoutModule],
  template: `
    <app-authorised-layout>
      <div class="container-fluid py-3">
        @if (errorMessage) {
          <div class="alert alert-danger" role="alert">{{ errorMessage }}</div>
        }
        @if (loading) {
          <div class="text-muted py-4">Cargando módulo externo…</div>
        }
        <div #mountPoint class="ext-mfe-mount-container"></div>
      </div>
    </app-authorised-layout>
  `
})
export class ExtMfeHostComponent implements OnInit, OnDestroy {

  @ViewChild('mountPoint', { static: true })
  mountPoint!: ElementRef<HTMLDivElement>;

  loading = true;
  errorMessage: string | null = null;

  private sub?: Subscription;
  private mountedEl: HTMLElement | null = null;
  private mountedSlug: string | null = null;
  private mountChain: Promise<void> = Promise.resolve();
  private destroyed = false;

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private selectedCompany: SelectedUserCompanyService,
    private hostContext: ExtHostContextService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    this.sub = combineLatest([
      this.route.paramMap,
      this.selectedCompany.selectedCompanyProfile$
    ]).pipe(
      map(([params, company]) => ({
        slug: params.get('slug') || '',
        companyId: company?.id ?? null,
        companyName: company?.name ?? null
      })),
      filter(target => Boolean(target.slug) && target.companyId !== null),
      distinctUntilChanged((a, b) => a.slug === b.slug && a.companyId === b.companyId && a.companyName === b.companyName)
    ).subscribe(target => {
      // Serialize mounts to prevent overlapping dynamic imports from wiping DOM and aborting HTTP requests.
      this.mountChain = this.mountChain
        .then(() => this.mountOrUpdateMicrofrontend(target.slug, target.companyId, target.companyName))
        .catch(() => undefined);
    });
  }

  private setHostState(loading: boolean, errorMessage: string | null): void {
    if (this.destroyed) {
      return;
    }
    this.ngZone.run(() => {
      this.loading = loading;
      this.errorMessage = errorMessage;
      this.cdr.detectChanges();
    });
  }

  private async mountOrUpdateMicrofrontend(
    slug: string,
    companyId: number | null,
    companyName: string | null
  ): Promise<void> {
    if (this.destroyed) {
      return;
    }

    // Reuse already-mounted Custom Element when navigating across internal MFE sub-routes
    if (this.mountedEl && this.mountedSlug === slug) {
      (this.mountedEl as unknown as Record<string, unknown>)['hostContext'] =
        this.hostContext.buildContext(slug, companyId, companyName);
      this.setHostState(false, null);
      return;
    }

    this.setHostState(true, null);
    try {
      const manifest = await firstValueFrom(this.http.get<{ remotes?: MfeManifestEntry[] }>('/mfe/manifest.json'));
      const entry = (manifest.remotes || []).find(r => r.slug === slug);
      if (!entry) {
        this.setHostState(false, `Microfrontend '${slug}' no está registrado en /mfe/manifest.json.`);
        return;
      }

      if (typeof document !== 'undefined' && Array.isArray(entry.styles)) {
        for (const href of entry.styles) {
          if (href && !loadedStyles.has(href)) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            link.setAttribute('data-mfe-style', slug);
            document.head.appendChild(link);
            loadedStyles.add(href);
          }
        }
      }

      if (!loadedRemotes.has(entry.remoteEntry)) {
        // Native browser ESM dynamic import bypassing bundler resolution
        const dynamicImport = new Function('url', 'return import(url);') as (url: string) => Promise<unknown>;
        await dynamicImport(entry.remoteEntry);
        loadedRemotes.add(entry.remoteEntry);
      }

      if (this.destroyed) {
        return;
      }

      const container = this.mountPoint.nativeElement;
      container.innerHTML = '';
      const el = document.createElement(entry.elementTag);
      (el as unknown as Record<string, unknown>)['hostContext'] =
        this.hostContext.buildContext(slug, companyId, companyName);
      container.appendChild(el);
      this.mountedEl = el;
      this.mountedSlug = slug;
      this.setHostState(false, null);
    } catch {
      this.setHostState(false, `No se pudo cargar el microfrontend '${slug}'.`);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.sub?.unsubscribe();
    if (this.mountedEl && this.mountedEl.parentElement) {
      this.mountedEl.parentElement.removeChild(this.mountedEl);
    }
    this.mountedEl = null;
    this.mountedSlug = null;
  }
}
