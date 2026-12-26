import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, firstValueFrom } from 'rxjs';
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

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private selectedCompany: SelectedUserCompanyService,
    private hostContext: ExtHostContextService
  ) {}

  ngOnInit(): void {
    this.sub = combineLatest([
      this.route.paramMap,
      this.selectedCompany.selectedCompanyProfile$
    ]).subscribe(([params, company]) => {
      const slug = params.get('slug');
      if (slug) {
        this.mountOrUpdateMicrofrontend(slug, company?.id ?? null, company?.name ?? null);
      }
    });
  }

  private async mountOrUpdateMicrofrontend(
    slug: string,
    companyId: number | null,
    companyName: string | null
  ): Promise<void> {
    // Reuse already-mounted Custom Element when navigating across internal MFE sub-routes
    if (this.mountedEl && this.mountedSlug === slug) {
      (this.mountedEl as unknown as Record<string, unknown>)['hostContext'] =
        this.hostContext.buildContext(slug, companyId, companyName);
      this.loading = false;
      return;
    }

    this.loading = true;
    this.errorMessage = null;
    try {
      const manifest = await firstValueFrom(this.http.get<{ remotes?: MfeManifestEntry[] }>('/mfe/manifest.json'));
      const entry = (manifest.remotes || []).find(r => r.slug === slug);
      if (!entry) {
        this.errorMessage = `Microfrontend '${slug}' no está registrado en /mfe/manifest.json.`;
        this.loading = false;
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

      const container = this.mountPoint.nativeElement;
      container.innerHTML = '';
      const el = document.createElement(entry.elementTag);
      (el as unknown as Record<string, unknown>)['hostContext'] =
        this.hostContext.buildContext(slug, companyId, companyName);
      container.appendChild(el);
      this.mountedEl = el;
      this.mountedSlug = slug;
    } catch {
      this.errorMessage = `No se pudo cargar el microfrontend '${slug}'.`;
    } finally {
      this.loading = false;
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    if (this.mountedEl && this.mountedEl.parentElement) {
      this.mountedEl.parentElement.removeChild(this.mountedEl);
    }
    this.mountedEl = null;
    this.mountedSlug = null;
  }
}
