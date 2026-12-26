import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { embedDashboard } from '@superset-ui/embedded-sdk';
import { Subscription, firstValueFrom } from 'rxjs';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { LayoutModule } from 'src/app/layout/layout.module';
import { BiDashboardItem, ExtApiService } from '../api/ext-api.service';

export const CERTIFIED_PURCHASES_SLUG = 'cacao-compras-certificadas';

/**
 * Business invariant (ADR-BI-005): "Compras Certificadas" (`cacao-compras-certificadas`)
 * applies strictly to UNOCACE and is STRICTLY PROHIBITED for Fortaleza del Valle.
 */
export function filterAllowedDashboardsForCompany(
  dashboards: BiDashboardItem[],
  companyName: string | null | undefined,
  enabledSlugs?: string[]
): BiDashboardItem[] {
  const normalizedName = (companyName || '').toLowerCase();
  const isFortaleza = normalizedName.includes('fortaleza');
  return (dashboards || []).filter(d => {
    if (isFortaleza && d.slug === CERTIFIED_PURCHASES_SLUG) {
      return false;
    }
    if (enabledSlugs && enabledSlugs.length > 0 && !enabledSlugs.includes(d.slug)) {
      return false;
    }
    return true;
  });
}

@Component({
  selector: 'app-ext-company-reports',
  standalone: true,
  imports: [CommonModule, LayoutModule],
  template: `
    <app-authorised-layout>
      <div class="container-fluid py-3">
        <h3 class="mb-3" i18n="@@ext.nav.reports">Reportes & BI</h3>

        @if (dashboards.length > 0) {
          <ul class="nav nav-tabs mb-3">
            @for (dash of dashboards; track dash.slug) {
              <li class="nav-item">
                <button type="button"
                  class="nav-link"
                  [class.active]="activeDashboard?.slug === dash.slug"
                  (click)="selectDashboard(dash)">
                  {{ dash.title }}
                </button>
              </li>
            }
          </ul>
        } @else if (!loading) {
          <div class="alert alert-info">No hay tableros analíticos habilitados para esta organización.</div>
        }

        <div #supersetContainer style="width: 100%; min-height: 78vh;"></div>
      </div>
    </app-authorised-layout>
  `
})
export class ExtCompanyReportsComponent implements OnInit, OnDestroy {

  @ViewChild('supersetContainer', { static: true })
  supersetContainer!: ElementRef<HTMLDivElement>;

  dashboards: BiDashboardItem[] = [];
  activeDashboard: BiDashboardItem | null = null;
  loading = true;

  private companyId: number | null = null;
  private sub?: Subscription;

  constructor(
    private selectedCompany: SelectedUserCompanyService,
    private extApi: ExtApiService
  ) {}

  ngOnInit(): void {
    this.sub = this.selectedCompany.selectedCompanyProfile$.subscribe(company => {
      if (!company?.id) {
        return;
      }
      this.companyId = company.id;
      this.loadCatalog(company.id, company.name);
    });
  }

  private loadCatalog(companyId: number, companyName?: string): void {
    this.loading = true;
    this.extApi.listBiDashboards(companyId).subscribe({
      next: res => {
        this.dashboards = filterAllowedDashboardsForCompany(res.dashboards || [], companyName);
        this.loading = false;
        if (this.dashboards.length > 0) {
          this.selectDashboard(this.dashboards[0]);
        }
      },
      error: () => {
        this.dashboards = [];
        this.loading = false;
      }
    });
  }

  async selectDashboard(dash: BiDashboardItem): Promise<void> {
    if (!this.companyId) {
      return;
    }
    this.activeDashboard = dash;
    const mountPoint = this.supersetContainer.nativeElement;
    mountPoint.innerHTML = '';

    try {
      const initial = await firstValueFrom(this.extApi.fetchBiGuestToken(this.companyId, dash.slug));
      await embedDashboard({
        id: initial.dashboardId,
        supersetDomain: initial.supersetDomain,
        mountPoint,
        fetchGuestToken: async () => {
          const refreshed = await firstValueFrom(this.extApi.fetchBiGuestToken(this.companyId!, dash.slug));
          return refreshed.token;
        },
        dashboardUiConfig: {
          hideTitle: true,
          hideChartControls: false,
          filters: { expanded: true }
        }
      });
    } catch {
      // Handled gracefully when Superset satellite is offline in unit/local mode
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
