import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { NgbTooltipModule } from '@ng-bootstrap/ng-bootstrap';
import { BehaviorSubject } from 'rxjs';
import { ApiCompanyGet } from '../../../../api/model/apiCompanyGet';
import { ApiUserGet } from '../../../../api/model/apiUserGet';
import { AuthService } from '../../../core/auth.service';
import { SelectedUserCompanyService } from '../../../core/selected-user-company.service';
import { SelfOnboardingService } from '../../../shared-services/self-onboarding.service';
import { CompanyLeftPanelComponent } from './company-left-panel.component';

describe('CompanyLeftPanelComponent', () => {
  let fixture: ComponentFixture<CompanyLeftPanelComponent>;
  let component: CompanyLeftPanelComponent;
  let userProfile$: BehaviorSubject<any>;
  let selectedCompanyProfile$: BehaviorSubject<any>;
  let addFacilityCurrentStep$: BehaviorSubject<number>;
  let addProcessingActionCurrentStep$: BehaviorSubject<number>;

  beforeEach(async () => {
    userProfile$ = new BehaviorSubject<any>({
      role: ApiUserGet.RoleEnum.SYSTEMADMIN,
      companyIdsAdmin: [1],
    });
    selectedCompanyProfile$ = new BehaviorSubject<any>({
      id: 1,
      name: 'UNOCACE',
      supportsCollectors: false,
      companyRoles: [ApiCompanyGet.CompanyRolesEnum.EXPORTER],
    });
    addFacilityCurrentStep$ = new BehaviorSubject<number>(0);
    addProcessingActionCurrentStep$ = new BehaviorSubject<number>(0);

    await TestBed.configureTestingModule({
      declarations: [CompanyLeftPanelComponent],
      imports: [RouterTestingModule, NgbTooltipModule],
      providers: [
        { provide: AuthService, useValue: { userProfile$ } },
        {
          provide: SelectedUserCompanyService,
          useValue: { selectedCompanyProfile$ },
        },
        {
          provide: SelfOnboardingService,
          useValue: {
            addFacilityCurrentStep$,
            addProcessingActionCurrentStep$,
            setAddFacilityCurrentStep: jasmine.createSpy('setAddFacilityCurrentStep'),
            setAddProcessingActionCurrentStep: jasmine.createSpy(
              'setAddProcessingActionCurrentStep',
            ),
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(CompanyLeftPanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows Estudio de Reportes link agnostically for SYSTEM_ADMIN and REGIONAL_ADMIN', () => {
    expect(component.showReportsStudioLink).toBe(true);
    const studioLink = fixture.nativeElement.querySelector(
      'a[routerLink="/company-reports/studio"]',
    );
    expect(studioLink).not.toBeNull();

    userProfile$.next({
      role: ApiUserGet.RoleEnum.REGIONALADMIN,
      companyIdsAdmin: [],
    });
    fixture.detectChanges();
    expect(component.showReportsStudioLink).toBe(true);
    expect(
      fixture.nativeElement.querySelector(
        'a[routerLink="/company-reports/studio"]',
      ),
    ).not.toBeNull();
  });

  it('hides Estudio de Reportes link for non-admin USER role', () => {
    userProfile$.next({
      role: ApiUserGet.RoleEnum.USER,
      companyIdsAdmin: [],
    });
    fixture.detectChanges();

    expect(component.showReportsStudioLink).toBe(false);
    expect(
      fixture.nativeElement.querySelector(
        'a[routerLink="/company-reports/studio"]',
      ),
    ).toBeNull();
  });

  it('resets BUYER customers link when switching away from a BUYER company', () => {
    selectedCompanyProfile$.next({
      id: 5,
      name: 'Corporación Fortaleza del Valle',
      supportsCollectors: false,
      companyRoles: [ApiCompanyGet.CompanyRolesEnum.BUYER],
    });
    fixture.detectChanges();
    expect(component.showMyCustomersLink).toBe(true);

    selectedCompanyProfile$.next({
      id: 1,
      name: 'UNOCACE',
      supportsCollectors: false,
      companyRoles: [ApiCompanyGet.CompanyRolesEnum.EXPORTER],
    });
    fixture.detectChanges();
    expect(component.showMyCustomersLink).toBe(false);
  });
});
