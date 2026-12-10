import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { ReplaySubject, of, throwError } from 'rxjs';
import { SelectedUserCompanyService } from '../../core/selected-user-company.service';
import {
  BiDashboardCatalogResponse,
  BiReportsApiService,
  SupersetEmbedSdkService,
} from './bi-reports-api.service';
import { CompanyReportsComponent } from './company-reports.component';

describe('CompanyReportsComponent', () => {
  let fixture: ComponentFixture<CompanyReportsComponent>;
  let component: CompanyReportsComponent;
  let companySubject: ReplaySubject<any>;
  let apiSpy: jasmine.SpyObj<BiReportsApiService>;
  let sdkSpy: jasmine.SpyObj<SupersetEmbedSdkService>;
  let mountedMock: { unmount: jasmine.Spy };
  let router: Router;

  const sampleCatalog: BiDashboardCatalogResponse = {
    supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
    organizationSlug: 'fortaleza',
    studioEnabled: false,
    allowedDatasets: ['bi.rpt_cacao_arqueo_bascula_fortaleza'],
    dashboards: [
      {
        slug: 'fortaleza-cacao-arqueo-bascula-staging',
        label: 'REGISTRO DE PESO POR PRODUCTOR',
        description: 'Arqueo',
        isOfficial: true,
        sortOrder: 10,
        allowedRoles: ['USER', 'REGIONAL_ADMIN'],
      },
      {
        slug: 'fv-custom',
        label: 'Personalizado',
        description: 'Custom',
        isOfficial: false,
        sortOrder: 100,
        allowedRoles: ['USER'],
      },
    ],
  };

  beforeEach(async () => {
    companySubject = new ReplaySubject<any>(1);
    mountedMock = { unmount: jasmine.createSpy('unmount') };
    apiSpy = jasmine.createSpyObj('BiReportsApiService', [
      'getDashboards',
      'createGuestToken',
    ]);
    sdkSpy = jasmine.createSpyObj('SupersetEmbedSdkService', ['embed']);
    sdkSpy.embed.and.returnValue(Promise.resolve(mountedMock as any));

    await TestBed.configureTestingModule({
      declarations: [CompanyReportsComponent],
      imports: [RouterTestingModule.withRoutes([])],
      providers: [
        {
          provide: SelectedUserCompanyService,
          useValue: { selectedCompanyProfile$: companySubject.asObservable() },
        },
        { provide: BiReportsApiService, useValue: apiSpy },
        { provide: SupersetEmbedSdkService, useValue: sdkSpy },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(CompanyReportsComponent);
    component = fixture.componentInstance;
  });

  it('mounts authorized dashboard using @superset-ui/embedded-sdk', async () => {
    apiSpy.getDashboards.and.returnValue(of(sampleCatalog));
    apiSpy.createGuestToken.and.returnValue(
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        embeddedUuid: 'uuid-fv-1',
        guestToken: 'guest.jwt.token',
        expiresInSeconds: 300,
      }),
    );

    fixture.detectChanges();
    companySubject.next({ id: 5, name: 'Fortaleza del Valle' });
    await component.loadCatalog(5);
    fixture.detectChanges();

    expect(apiSpy.getDashboards).toHaveBeenCalledWith(5);
    expect(sdkSpy.embed).toHaveBeenCalled();
    const embedCall = sdkSpy.embed.calls.mostRecent().args[0];
    expect(embedCall.id).toBe('uuid-fv-1');
    expect(embedCall.supersetDomain).toBe('https://testinatrace.espam.edu.ec/bi');
    expect(component.errorMessage).toBeNull();
  });

  it('shows error banner and skips embedDashboard when backend returns 422', async () => {
    apiSpy.getDashboards.and.returnValue(of(sampleCatalog));
    apiSpy.createGuestToken.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: {
              status: 'VALIDATION_ERROR',
              errorMessage: 'El tablero no autoriza el dominio del portal.',
            },
          }),
      ),
    );

    fixture.detectChanges();
    await component.loadCatalog(5);
    fixture.detectChanges();

    expect(sdkSpy.embed).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('El tablero no autoriza el dominio del portal.');
  });

  it('unmounts previous dashboard on tab change and destroy', async () => {
    apiSpy.getDashboards.and.returnValue(of(sampleCatalog));
    apiSpy.createGuestToken.and.returnValue(
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        embeddedUuid: 'uuid-fv-1',
        guestToken: 'guest.jwt.token',
        expiresInSeconds: 300,
      }),
    );

    fixture.detectChanges();
    await component.loadCatalog(5);
    await component.selectTab('fv-custom');
    component.ngOnDestroy();

    expect(mountedMock.unmount).toHaveBeenCalledTimes(2);
  });

  it('selects tab requested by ?report query parameter when authorized', async () => {
    apiSpy.getDashboards.and.returnValue(of(sampleCatalog));
    apiSpy.createGuestToken.and.returnValue(
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        embeddedUuid: 'uuid-custom-2',
        guestToken: 'guest.jwt.custom',
        expiresInSeconds: 300,
      }),
    );

    await router.navigate([], { queryParams: { report: 'fv-custom' } });
    fixture.detectChanges();
    await component.loadCatalog(5);

    expect(component.activeSlug).toBe('fv-custom');
    expect(component.activeDashboard?.isOfficial).toBe(false);
    expect(apiSpy.createGuestToken).toHaveBeenCalledWith({
      companyId: 5,
      slug: 'fv-custom',
    });
  });

  it('retries failed dashboard mount and toggles fullscreen cleanly with Escape', async () => {
    apiSpy.getDashboards.and.returnValue(of(sampleCatalog));
    apiSpy.createGuestToken.and.returnValues(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 503,
            error: { status: 'UPSTREAM_HTTP_ERROR', errorMessage: 'Superset temporalmente no disponible.' },
          }),
      ),
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        embeddedUuid: 'uuid-fv-1',
        guestToken: 'guest.jwt.recovered',
        expiresInSeconds: 300,
      }),
    );

    fixture.detectChanges();
    await component.loadCatalog(5);
    expect(component.errorMessage).toContain('Superset temporalmente no disponible.');

    await component.retryCurrent();
    expect(component.errorMessage).toBeNull();
    expect(sdkSpy.embed).toHaveBeenCalledTimes(1);

    component.toggleFullscreen();
    expect(component.isFullscreen).toBe(true);
    component.onEscapeKey();
    expect(component.isFullscreen).toBe(false);
  });

  it('isolates UNOCACE in legacy iframe mode without calling guest-token or exposing Fortaleza tabs', async () => {
    const unocaceCatalog: BiDashboardCatalogResponse = {
      supersetDomain: '',
      organizationSlug: 'unocace',
      studioEnabled: false,
      allowedDatasets: ['bi.rpt_cacao_compras_certificadas'],
      dashboards: [
        {
          slug: 'unocace-cacao-compras-certificadas-staging',
          label: 'Compras Certificadas',
          description: 'Compras',
          isOfficial: true,
          sortOrder: 20,
          allowedRoles: ['USER'],
        },
        {
          slug: 'fortaleza-cacao-arqueo-bascula-staging',
          label: 'Fuga Fortaleza',
          description: 'No debe verse en UNOCACE',
          isOfficial: true,
          sortOrder: 10,
          allowedRoles: ['USER'],
        },
      ],
    };
    apiSpy.getDashboards.and.returnValue(of(unocaceCatalog));

    fixture.detectChanges();
    await component.loadCatalog(1);
    fixture.detectChanges();

    expect(component.renderMode).toBe('unocace-iframe');
    expect(component.studioEnabled).toBe(false);
    expect(component.reportTabs.length).toBe(1);
    expect(component.reportTabs[0].slug).toBe('unocace-cacao-compras-certificadas-staging');
    expect(component.legacyIframeSrc).toBeTruthy();
    expect(apiSpy.createGuestToken).not.toHaveBeenCalled();
    expect(sdkSpy.embed).not.toHaveBeenCalled();
    expect(component.errorMessage).toBeNull();
  });

  it('fails closed with empty tabs when organizationSlug is unconfigured', async () => {
    apiSpy.getDashboards.and.returnValue(
      of({
        supersetDomain: '',
        organizationSlug: '',
        studioEnabled: false,
        allowedDatasets: [],
        dashboards: [],
      }),
    );

    fixture.detectChanges();
    await component.loadCatalog(99);
    fixture.detectChanges();

    expect(component.renderMode).toBe('embedded');
    expect(component.reportTabs.length).toBe(0);
    expect(component.studioEnabled).toBe(false);
    expect(component.errorMessage).toContain('No existen tableros habilitados');
    expect(apiSpy.createGuestToken).not.toHaveBeenCalled();
  });

  it('filters out FV exclusive tokens (e.g. x-arqueo-bascula, fortaleza-cacao-secado) in UNOCACE', async () => {
    apiSpy.getDashboards.and.returnValue(
      of({
        supersetDomain: '',
        organizationSlug: 'unocace',
        studioEnabled: false,
        allowedDatasets: ['bi.rpt_cacao_compras_certificadas'],
        dashboards: [
          {
            slug: 'unocace-cacao-compras-certificadas-staging',
            label: 'Compras Certificadas',
            description: 'Compras',
            isOfficial: true,
            sortOrder: 20,
            allowedRoles: ['USER'],
          },
          {
            slug: 'fortaleza-cacao-secado-staging',
            label: 'Secado FV',
            description: 'No UNOCACE',
            isOfficial: true,
            sortOrder: 30,
            allowedRoles: ['USER'],
          },
          {
            slug: 'x-arqueo-bascula',
            label: 'Custom Arqueo',
            description: 'Token FV',
            isOfficial: false,
            sortOrder: 40,
            allowedRoles: ['USER'],
          },
        ],
      }),
    );

    fixture.detectChanges();
    await component.loadCatalog(1);
    fixture.detectChanges();

    expect(component.reportTabs.map((t) => t.slug)).toEqual([
      'unocace-cacao-compras-certificadas-staging',
    ]);
  });

  it('filters out UNOCACE exclusive tokens in Fortaleza and fails closed on unknown organization (dufer)', async () => {
    apiSpy.getDashboards.and.returnValue(
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        organizationSlug: 'fortaleza',
        studioEnabled: false,
        allowedDatasets: ['bi.rpt_cacao_arqueo_bascula_fortaleza'],
        dashboards: [
          {
            slug: 'fortaleza-cacao-arqueo-bascula-staging',
            label: 'Arqueo FV',
            description: 'FV',
            isOfficial: true,
            sortOrder: 10,
            allowedRoles: ['USER'],
          },
          {
            slug: 'unocace-cacao-compras-certificadas-staging',
            label: 'Compras UNOCACE',
            description: 'Prohibido en FV',
            isOfficial: true,
            sortOrder: 20,
            allowedRoles: ['USER'],
          },
          {
            slug: 'custom-agrocalidad-guia',
            label: 'Token UNOCACE',
            description: 'Prohibido en FV',
            isOfficial: false,
            sortOrder: 30,
            allowedRoles: ['USER'],
          },
        ],
      }),
    );
    apiSpy.createGuestToken.and.returnValue(
      of({
        supersetDomain: 'https://testinatrace.espam.edu.ec/bi',
        embeddedUuid: 'uuid-fv',
        guestToken: 'tok',
        expiresInSeconds: 300,
      }),
    );

    fixture.detectChanges();
    await component.loadCatalog(5);
    fixture.detectChanges();

    expect(component.reportTabs.map((t) => t.slug)).toEqual([
      'fortaleza-cacao-arqueo-bascula-staging',
    ]);

    apiSpy.getDashboards.and.returnValue(
      of({
        supersetDomain: 'https://example.test/bi',
        organizationSlug: 'dufer',
        studioEnabled: false,
        allowedDatasets: [],
        dashboards: [
          {
            slug: 'custom-tab',
            label: 'Tab',
            description: 'Should be filtered out',
            isOfficial: false,
            sortOrder: 10,
            allowedRoles: ['USER'],
          },
        ],
      }),
    );

    await component.loadCatalog(9);
    fixture.detectChanges();
    expect(component.reportTabs.length).toBe(0);
    expect(component.errorMessage).toContain('No existen tableros habilitados');
  });
});
