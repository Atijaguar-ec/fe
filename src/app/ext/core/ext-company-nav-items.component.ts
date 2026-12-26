import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Subscription, combineLatest, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ApiUserGet } from 'src/api/model/apiUserGet';
import { AuthService } from 'src/app/core/auth.service';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { ExtApiService } from '../api/ext-api.service';
import { MfeManifestEntry, isMfeRuntimeEnabled } from './ext-host-context.service';

@Component({
  selector: 'app-ext-company-nav-items',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    @if (companyId) {
      <li class="ext-nav-item">
        <a class="link-normal" routerLinkActive="active" routerLink="/ext/company-reports" i18n="@@ext.nav.reports">
          Reportes & BI
        </a>
      </li>
      @if (canOpenStudio) {
        <li class="ext-nav-item">
          <a class="link-normal" routerLinkActive="active" routerLink="/ext/company-reports/studio" i18n="@@ext.nav.reportsStudio">
            Estudio BI
          </a>
        </li>
      }
      @if (isAdmin) {
        <li class="ext-nav-item">
          <a class="link-normal" routerLinkActive="active" [routerLink]="['/ext/company', companyId, 'settings']" i18n="@@ext.nav.settings">
            Configuración Operativa
          </a>
        </li>
      }
      @for (mfe of mfeEntries; track mfe.slug) {
        <li class="ext-nav-item">
          <a class="link-normal" routerLinkActive="active" [routerLink]="['/mfe', mfe.slug]">
            {{ mfe.label }}
          </a>
        </li>
      }
    }
  `
})
export class ExtCompanyNavItemsComponent implements OnInit, OnDestroy {

  companyId: number | null = null;
  isAdmin = false;
  canOpenStudio = false;
  mfeEntries: MfeManifestEntry[] = [];

  private sub?: Subscription;

  constructor(
    private authService: AuthService,
    private selectedCompany: SelectedUserCompanyService,
    private extApi: ExtApiService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    this.sub = combineLatest([
      this.authService.userProfile$,
      this.selectedCompany.selectedCompanyProfile$
    ]).subscribe(([user, company]) => {
      this.ngZone.run(() => {
        if (!user || !company?.id) {
          this.companyId = null;
          this.cdr.detectChanges();
          return;
        }
        this.companyId = company.id;
        const isSysOrRegional = user.role === ApiUserGet.RoleEnum.SYSTEMADMIN || user.role === ApiUserGet.RoleEnum.REGIONALADMIN;
        this.isAdmin = isSysOrRegional || Boolean(user.companyIdsAdmin?.includes(company.id));
        this.cdr.detectChanges();

        this.extApi.getCompanySettings(company.id).pipe(
          catchError(() => of(null))
        ).subscribe(res => {
          this.canOpenStudio = isSysOrRegional && Boolean(res?.data?.customBiDashboards);
          this.cdr.detectChanges();
        });
      });
    });

    // Strict G7 / ADR-016 guard: in Cacao deployments MFE_ENABLED is false, so /mfe/manifest.json is never fetched.
    if (isMfeRuntimeEnabled()) {
      this.http.get<{ remotes?: MfeManifestEntry[] }>('/mfe/manifest.json').pipe(
        catchError(() => of({ remotes: [] }))
      ).subscribe(manifest => {
        this.ngZone.run(() => {
          this.mfeEntries = manifest?.remotes || [];
          this.cdr.detectChanges();
        });
      });
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
