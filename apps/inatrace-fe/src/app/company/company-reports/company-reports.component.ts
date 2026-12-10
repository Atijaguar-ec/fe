import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { EmbeddedDashboard } from '@superset-ui/embedded-sdk';
import { Subscription, firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SelectedUserCompanyService } from '../../core/selected-user-company.service';
import {
  BiDashboardDto,
  BiReportsApiService,
  SupersetEmbedSdkService,
  extractBiErrorMessage,
} from './bi-reports-api.service';

const FORTALEZA_EXCLUSIVE_SLUG_TOKENS: ReadonlyArray<string> = [
  'arqueo-bascula',
  'fermentacion',
  'almacenamiento',
  'secado',
  'existencia',
  'salidas',
  'cuarentena-calificacion',
];

const UNOCACE_EXCLUSIVE_SLUG_TOKENS: ReadonlyArray<string> = [
  'compras-certificadas',
  'agrocalidad-guia',
  'acopio-calidad',
  'procesos-rendimientos',
  'productores-parcelas',
  'pagos-conciliacion',
];

const UNOCACE_OFFICIAL_TABS: ReadonlyArray<{
  slugSuffix: string;
  label: string;
  description: string;
  sortOrder: number;
}> = [
  {
    slugSuffix: 'cacao-agrocalidad-guia',
    label: 'Agrocalidad (Sistema GUIA)',
    description: 'Reporte regulatorio oficial para exportación al Sistema GUIA.',
    sortOrder: 10,
  },
  {
    slugSuffix: 'cacao-compras-certificadas',
    label: 'Compras Certificadas',
    description: 'Desglose por certificación (Orgánico, Transición, Convencional Fairtrade).',
    sortOrder: 20,
  },
  {
    slugSuffix: 'cacao-acopio-calidad',
    label: 'Acopio Semanal & Calidad',
    description: 'Evolución semanal de compras por variedad (Nacional vs CCN-51).',
    sortOrder: 30,
  },
  {
    slugSuffix: 'cacao-procesos-rendimientos',
    label: 'Rendimientos & Procesamiento',
    description: 'Rendimientos de transformación y trazabilidad de lotes procesados.',
    sortOrder: 40,
  },
  {
    slugSuffix: 'cacao-productores-parcelas',
    label: 'Productores & Parcelas',
    description: 'Georreferenciación y distribución de parcelas de productores.',
    sortOrder: 50,
  },
  {
    slugSuffix: 'cacao-pagos-conciliacion',
    label: 'Liquidación & Pagos',
    description: 'Conciliación de pagos frente a costos de compra registrados.',
    sortOrder: 60,
  },
];

/**
 * Reports & BI — Renders Superset dashboards authorized for the active company.
 * Fortaleza del Valle uses @superset-ui/embedded-sdk + backend guest tokens;
 * UNOCACE stays strictly isolated on its 6 official dashboards until it adopts Embedded SDK.
 */
@Component({
  selector: 'app-company-reports',
  templateUrl: './company-reports.component.html',
  styleUrls: ['./company-reports.component.scss'],
  standalone: false,
})
export class CompanyReportsComponent implements OnInit, OnDestroy {
  @ViewChild('supersetMountPoint', { static: false })
  supersetMountPoint?: ElementRef<HTMLDivElement>;

  companyId: number | null = null;
  reportTabs: BiDashboardDto[] = [];
  activeSlug = '';
  renderMode: 'embedded' | 'unocace-iframe' = 'embedded';
  legacyIframeSrc: SafeResourceUrl | null = null;
  studioEnabled = false;
  loadingCatalog = false;
  loadingDashboard = false;
  isFullscreen = false;
  errorMessage: string | null = null;

  private mountedDashboard: EmbeddedDashboard | null = null;
  private companySub: Subscription | null = null;
  private activeMountGeneration = 0;

  constructor(
    private selectedCompanyService: SelectedUserCompanyService,
    private biReportsApi: BiReportsApiService,
    private embedSdk: SupersetEmbedSdkService,
    private sanitizer: DomSanitizer,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  get activeDashboard(): BiDashboardDto | null {
    if (!this.activeSlug) {
      return null;
    }
    return this.reportTabs.find((tab) => tab.slug === this.activeSlug) ?? null;
  }

  ngOnInit(): void {
    this.companySub = this.selectedCompanyService.selectedCompanyProfile$
      .pipe(filter((company) => !!company && typeof company.id === 'number'))
      .subscribe((company) => {
        if (this.companyId !== company.id) {
          this.companyId = company.id;
          void this.loadCatalog(company.id);
        }
      });
  }

  ngOnDestroy(): void {
    this.companySub?.unsubscribe();
    this.unmountCurrentDashboard();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isFullscreen) {
      this.isFullscreen = false;
    }
  }

  async loadCatalog(companyId: number): Promise<void> {
    this.companyId = companyId;
    this.loadingCatalog = true;
    this.errorMessage = null;
    this.unmountCurrentDashboard();

    try {
      const catalog = await firstValueFrom(this.biReportsApi.getDashboards(companyId));
      const catalogOrg = String(catalog.organizationSlug || '').trim().toLowerCase();
      const supersetDomain = String(catalog.supersetDomain || '').trim().replace(/\/+$/, '');
      const useLegacyUnocace =
        !supersetDomain &&
        (catalogOrg === 'unocace' || (!catalogOrg && this.isUnocaceRuntime()));

      if (useLegacyUnocace) {
        this.renderMode = 'unocace-iframe';
        this.studioEnabled = false;
        const backendUnocaceTabs = this.filterTenantDashboards('unocace', catalog.dashboards || []);
        this.reportTabs =
          backendUnocaceTabs.length > 0
            ? backendUnocaceTabs
            : this.buildLegacyUnocaceDashboards();
      } else {
        this.renderMode = 'embedded';
        this.legacyIframeSrc = null;
        this.studioEnabled = Boolean(catalog.studioEnabled && supersetDomain);
        this.reportTabs = this.filterTenantDashboards(catalogOrg, catalog.dashboards || []);
      }

      if (this.reportTabs.length === 0) {
        this.activeSlug = '';
        this.legacyIframeSrc = null;
        this.errorMessage = 'No existen tableros habilitados para su rol en esta empresa.';
        return;
      }

      const requestedSlug = String(this.route.snapshot?.queryParamMap?.get('report') || '')
        .trim()
        .toLowerCase();
      const targetTab =
        this.reportTabs.find((tab) => tab.slug === requestedSlug) ||
        this.reportTabs.find((tab) => tab.slug === this.activeSlug) ||
        this.reportTabs[0];

      await this.selectTab(targetTab.slug, requestedSlug !== targetTab.slug);
    } catch (err) {
      this.reportTabs = [];
      this.activeSlug = '';
      this.legacyIframeSrc = null;
      this.errorMessage = extractBiErrorMessage(
        err,
        'No se pudo cargar el catálogo de reportes BI.',
      );
    } finally {
      this.loadingCatalog = false;
    }
  }

  async selectTab(slug: string, syncQueryParam = true): Promise<void> {
    if (!this.companyId || !slug) {
      return;
    }
    this.activeSlug = slug;
    this.errorMessage = null;
    this.loadingDashboard = true;
    const generation = ++this.activeMountGeneration;
    this.unmountCurrentDashboard();

    if (syncQueryParam) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { report: slug },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }

    if (this.renderMode === 'unocace-iframe') {
      const baseUrl = this.resolveLegacyUnocaceSupersetBaseUrl();
      const targetUrl = `${baseUrl}/superset/dashboard/${encodeURIComponent(slug)}/?standalone=2`;
      this.legacyIframeSrc = this.sanitizer.bypassSecurityTrustResourceUrl(targetUrl);
      this.loadingDashboard = false;
      return;
    }

    this.legacyIframeSrc = null;

    try {
      const tokenResp = await firstValueFrom(
        this.biReportsApi.createGuestToken({
          companyId: this.companyId,
          slug,
        }),
      );
      if (generation !== this.activeMountGeneration) {
        return;
      }
      const mountPoint = this.supersetMountPoint?.nativeElement;
      if (!mountPoint) {
        this.errorMessage = 'No se encontró el contenedor para montar el tablero.';
        return;
      }
      const companyId = this.companyId;
      let initialTokenUsed = false;
      this.mountedDashboard = await this.embedSdk.embed({
        id: tokenResp.embeddedUuid,
        supersetDomain: tokenResp.supersetDomain,
        mountPoint,
        referrerPolicy: 'strict-origin-when-cross-origin',
        fetchGuestToken: async () => {
          if (!initialTokenUsed) {
            initialTokenUsed = true;
            return tokenResp.guestToken;
          }
          const refreshed = await firstValueFrom(
            this.biReportsApi.createGuestToken({ companyId, slug }),
          );
          return refreshed.guestToken;
        },
        dashboardUiConfig: {
          hideTitle: true,
          filters: {
            visible: true,
            expanded: false,
          },
        },
      });
    } catch (err) {
      if (generation === this.activeMountGeneration) {
        this.unmountCurrentDashboard();
        this.errorMessage = extractBiErrorMessage(
          err,
          'No se pudo cargar el tablero seleccionado.',
        );
      }
    } finally {
      if (generation === this.activeMountGeneration) {
        this.loadingDashboard = false;
      }
    }
  }

  async refreshActiveDashboard(): Promise<void> {
    if (this.loadingCatalog || this.loadingDashboard) {
      return;
    }
    if (this.activeSlug) {
      await this.selectTab(this.activeSlug, false);
    } else if (this.companyId != null) {
      await this.loadCatalog(this.companyId);
    }
  }

  async retryCurrent(): Promise<void> {
    if (this.companyId == null) {
      return;
    }
    if (this.reportTabs.length === 0) {
      await this.loadCatalog(this.companyId);
      return;
    }
    if (this.activeSlug) {
      await this.selectTab(this.activeSlug, false);
    } else {
      await this.loadCatalog(this.companyId);
    }
  }

  toggleFullscreen(): void {
    this.isFullscreen = !this.isFullscreen;
  }

  onLegacyIframeLoad(): void {
    this.loadingDashboard = false;
  }

  private filterTenantDashboards(
    organizationSlug: string,
    dashboards: BiDashboardDto[],
  ): BiDashboardDto[] {
    const org = (organizationSlug || '').trim().toLowerCase();
    if (!org) {
      return [];
    }
    if (org !== 'fortaleza' && org !== 'unocace') {
      return [];
    }
    return dashboards.filter((tab) => {
      const slug = String(tab?.slug || '').trim().toLowerCase();
      if (!slug) {
        return false;
      }
      if (org === 'fortaleza') {
        if (slug.startsWith('unocace-')) {
          return false;
        }
        return !UNOCACE_EXCLUSIVE_SLUG_TOKENS.some((token) => slug.includes(token));
      }
      if (slug.startsWith('fortaleza-') || slug.includes('fortaleza')) {
        return false;
      }
      return !FORTALEZA_EXCLUSIVE_SLUG_TOKENS.some((token) => slug.includes(token));
    });
  }

  private isUnocaceRuntime(): boolean {
    const globalEnv = (typeof window !== 'undefined' ? (window as any)['env'] : null) || {};
    const realm = String(globalEnv['keycloakRealm'] || environment.keycloakRealm || '')
      .trim()
      .toLowerCase();
    if (realm.includes('unocace')) {
      return true;
    }
    const host =
      typeof window !== 'undefined' && window.location
        ? window.location.hostname.toLowerCase()
        : '';
    return host.includes('unocace');
  }

  private buildLegacyUnocaceDashboards(): BiDashboardDto[] {
    const biEnv = this.resolveLegacyBiEnvironment();
    return UNOCACE_OFFICIAL_TABS.map((item) => ({
      slug: `unocace-${item.slugSuffix}-${biEnv}`,
      label: item.label,
      description: item.description,
      isOfficial: true,
      sortOrder: item.sortOrder,
      allowedRoles: ['USER', 'COMPANY_ADMIN', 'REGIONAL_ADMIN', 'SYSTEM_ADMIN'],
    }));
  }

  private resolveLegacyBiEnvironment(): string {
    if (typeof window !== 'undefined' && window.location) {
      const host = window.location.hostname.toLowerCase();
      if (host.includes('test') || host.includes('staging') || host.includes('localhost')) {
        return 'staging';
      }
    }
    const globalEnv = (typeof window !== 'undefined' ? (window as any)['env'] : null) || {};
    const envBi = globalEnv['biEnvironment'] || (environment as any).biEnvironment;
    if (envBi && typeof envBi === 'string' && envBi.trim().length > 0) {
      return envBi.trim().toLowerCase();
    }
    return environment.production ? 'prod' : 'staging';
  }

  private resolveLegacyUnocaceSupersetBaseUrl(): string {
    const configured = (environment as any).supersetBaseUrl;
    if (configured && typeof configured === 'string' && configured.trim().length > 0) {
      return configured.trim().replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.origin}/bi`;
    }
    return '/bi';
  }

  private unmountCurrentDashboard(): void {
    if (this.mountedDashboard) {
      try {
        this.mountedDashboard.unmount();
      } catch {
        // Ignore teardown errors when switching views rapidly
      }
      this.mountedDashboard = null;
    }
    const mountPoint = this.supersetMountPoint?.nativeElement;
    if (mountPoint) {
      mountPoint.innerHTML = '';
    }
  }
}
