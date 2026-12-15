import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, firstValueFrom, of } from 'rxjs';
import { take } from 'rxjs/operators';
import { CompanyControllerService } from '../../api/api/companyController.service';
import { AuthService } from './auth.service';
import { NgbModalImproved } from './ngb-modal-improved/ngb-modal-improved.service';
import { SelectedUserCompanyService } from './selected-user-company.service';

describe('SelectedUserCompanyService', () => {
  let service: SelectedUserCompanyService;
  let userProfile$: BehaviorSubject<any>;
  let companyControllerSpy: jasmine.SpyObj<CompanyControllerService>;
  let modalServiceSpy: jasmine.SpyObj<NgbModalImproved>;

  beforeEach(() => {
    localStorage.clear();
    userProfile$ = new BehaviorSubject<any>(null);
    companyControllerSpy = jasmine.createSpyObj('CompanyControllerService', [
      'getCompany',
    ]);
    modalServiceSpy = jasmine.createSpyObj('NgbModalImproved', [
      'hasOpenModals',
      'open',
    ]);

    TestBed.configureTestingModule({
      providers: [
        SelectedUserCompanyService,
        { provide: AuthService, useValue: { userProfile$ } },
        { provide: CompanyControllerService, useValue: companyControllerSpy },
        { provide: NgbModalImproved, useValue: modalServiceSpy },
      ],
    });

    service = TestBed.inject(SelectedUserCompanyService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('refreshes selectedCompanyProfile$ when saved company matches active company', async () => {
    service.setSelectedCompany({
      id: 1,
      name: 'UNOCACE',
      configuration: { allowPastDeliveryDates: true } as any,
    });

    companyControllerSpy.getCompany.and.returnValue(
      of({
        status: 'OK',
        data: {
          id: 1,
          name: 'UNOCACE',
          configuration: { allowPastDeliveryDates: false },
        },
      } as any),
    );

    await service.refreshSelectedCompanyIfMatches(1);

    expect(companyControllerSpy.getCompany).toHaveBeenCalledWith(1);
    const updated = await firstValueFrom(
      service.selectedCompanyProfile$.pipe(take(1)),
    );
    expect(updated?.configuration?.allowPastDeliveryDates).toBe(false);
  });

  it('does not fetch or overwrite selectedCompanyProfile$ for a different company', async () => {
    service.setSelectedCompany({
      id: 1,
      name: 'UNOCACE',
      configuration: { allowPastDeliveryDates: true } as any,
    });

    await service.refreshSelectedCompanyIfMatches(2);

    expect(companyControllerSpy.getCompany).not.toHaveBeenCalled();
    const current = await firstValueFrom(
      service.selectedCompanyProfile$.pipe(take(1)),
    );
    expect(current?.id).toBe(1);
    expect(current?.configuration?.allowPastDeliveryDates).toBe(true);
  });
});
