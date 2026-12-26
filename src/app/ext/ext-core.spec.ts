import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UrlSegment } from '@angular/router';
import { isMfeRuntimeEnabled } from './core/ext-host-context.service';
import { isKeycloakAuthMode, isPublicExtPath, resolveKeycloakRedirectUri } from './core/ext-keycloak-auth.service';
import { mfePrefixMatcher } from './core/ext-core.module';
import { ExtThermalTicketComponent } from './receipt/ext-thermal-ticket.component';
import {
  buildReceiptFromExtOrder,
  extractBatchHistoryOrderId
} from './receipt/ext-batch-history-actions.component';
import {
  CERTIFIED_PURCHASES_SLUG,
  filterAllowedDashboardsForCompany
} from './reports/ext-company-reports.component';
import { computeWetBeanPreview } from './stock-delivery/ext-stock-delivery-details.component';

describe('INATrace v3 Ext Module Invariants', () => {

  afterEach(() => {
    const win = window as unknown as Record<string, Record<string, unknown>>;
    if (win['env']) {
      delete win['env']['MFE_ENABLED'];
      delete win['env']['AUTH_MODE'];
    }
  });

  it('resolves Keycloak redirect URIs preserving deep-links and mapping login/root to locale home', () => {
    expect(resolveKeycloakRedirectUri('http://localhost:4200', '/', '', 'es'))
      .toBe('http://localhost:4200/es/home');
    expect(resolveKeycloakRedirectUri('http://localhost:4200', '/es/login', '', 'es'))
      .toBe('http://localhost:4200/es/home');
    expect(resolveKeycloakRedirectUri('http://localhost:4200', '/en/login', '', 'en'))
      .toBe('http://localhost:4200/en/home');
    expect(resolveKeycloakRedirectUri('http://localhost:4200', '/es/mfe/shrimp/liquidacion', '?tab=1', 'es'))
      .toBe('http://localhost:4200/es/mfe/shrimp/liquidacion?tab=1');
  });

  it('detects AUTH_MODE=keycloak at runtime without mutating core auth service', () => {
    const win = window as unknown as Record<string, Record<string, unknown>>;
    win['env'] = win['env'] || {};
    expect(isKeycloakAuthMode()).toBeFalse();
    win['env']['AUTH_MODE'] = 'keycloak';
    expect(isKeycloakAuthMode()).toBeTrue();
  });

  it('recognizes public delivery receipt routes without triggering authenticated session flows', () => {
    expect(isPublicExtPath('/es/public/ext/delivery-receipt/1')).toBeTrue();
    expect(isPublicExtPath('/public/delivery-receipt/42')).toBeTrue();
    expect(isPublicExtPath('/es/mfe/shrimp/recepcion')).toBeFalse();
  });

  it('keeps MFE runtime disabled by default for standard Cacao deployments (G7 / ADR-016)', () => {
    expect(isMfeRuntimeEnabled()).toBeFalse();
  });

  it('matches /mfe/:slug/** segments cleanly without unmounting host when MFE_ENABLED=true', () => {
    const segments = [new UrlSegment('mfe', {}), new UrlSegment('shrimp', {}), new UrlSegment('liquidacion', {})];
    const match = mfePrefixMatcher(segments);
    expect(match).not.toBeNull();
    expect(match?.consumed.length).toBe(3);
    expect(match?.posParams?.['slug'].path).toBe('shrimp');
  });

  it('strictly hides Compras Certificadas from Fortaleza del Valle while keeping it for UNOCACE', () => {
    const catalog = [
      { slug: 'cacao-recepcion-baba', title: 'Recepción en Baba', supersetDashboardId: 'd1' },
      { slug: CERTIFIED_PURCHASES_SLUG, title: 'Compras Certificadas', supersetDashboardId: 'd2' }
    ];
    const fv = filterAllowedDashboardsForCompany(catalog, 'Corporación Fortaleza del Valle');
    expect(fv.map(d => d.slug)).toEqual(['cacao-recepcion-baba']);

    const unocace = filterAllowedDashboardsForCompany(catalog, 'UNOCACE');
    expect(unocace.map(d => d.slug)).toEqual(['cacao-recepcion-baba', CERTIFIED_PURCHASES_SLUG]);
  });

  it('computes wet bean quality deduction over (gross - tare)', () => {
    // gross 105, tare 5 -> delivered 100; 10% moisture -> -10.00; damaged 2 -> net 88.00
    expect(computeWetBeanPreview(105, 5, 10, 2)).toBe(88);
  });

  it('renders 72 mm thermal ticket only when enableDeliveryReceipt=true and never includes collector/representative', () => {
    TestBed.configureTestingModule({
      imports: [ExtThermalTicketComponent]
    });
    const fixture: ComponentFixture<ExtThermalTicketComponent> = TestBed.createComponent(ExtThermalTicketComponent);
    fixture.componentRef.setInput('receipt', {
      stockOrderId: 42,
      receiptNumber: 'REC-2026-000042',
      companyName: 'UNOCACE',
      facilityName: 'Centro Milagro',
      lotIdentifier: 'LOT-42',
      productLabel: 'Cacao en Baba',
      measureUnitCode: 'LB',
      parcelLot: 'Finca San Antonio',
      producerInitials: 'J. P.',
      varietyCode: 'NACIONAL',
      deliveryDate: '2026-12-24',
      grossQuantity: 200,
      tare: 0,
      moisturePercentage: 10,
      damagedWeightDeduction: 0,
      netQuantity: 180,
      organic: true
    });
    fixture.componentRef.setInput('isDeliveryReceiptEnabled', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="thermal-ticket-72mm"]')).toBeNull();

    fixture.componentRef.setInput('isDeliveryReceiptEnabled', true);
    fixture.componentRef.setInput('enablePublicDeliveryReceipt', true);
    fixture.detectChanges();
    const ticketEl: HTMLElement = fixture.nativeElement.querySelector('[data-testid="thermal-ticket-72mm"]');
    expect(ticketEl).not.toBeNull();
    expect(ticketEl.textContent).not.toContain('Representante de los agricultores');
    expect(ticketEl.textContent).toContain('/public/ext/delivery-receipt/42');
  });

  it('extracts stockOrderId from Batch History routes and builds thermal receipt metadata cleanly', () => {
    expect(extractBatchHistoryOrderId('/es/my-stock/all-stock/stock-order/785/view')).toBe(785);
    expect(extractBatchHistoryOrderId('/my-stock/deliveries/tab')).toBeNull();

    const receipt = buildReceiptFromExtOrder({
      id: 785,
      receiptNumber: 'REC-2026-000785',
      parcelLot: 'Finca San Antonio',
      moisturePercentage: 8.5,
      varietyCode: 'NACIONAL',
      canceled: false,
      stockOrder: {
        identifier: 'PT-ZAMBRANO-2026-10-08',
        facility: { name: 'Matriz Calceta', company: { name: 'Fortaleza del Valle' } },
        semiProduct: { name: 'Cacao en Baba' },
        measureUnitType: { code: 'PESOLIBRA' },
        deliveryTime: '2026-10-08',
        totalGrossQuantity: 250,
        tare: 15,
        damagedWeightDeduction: 5,
        totalQuantity: 230,
        organic: true
      }
    });
    expect(receipt).not.toBeNull();
    expect(receipt?.companyName).toBe('Fortaleza del Valle');
    expect(receipt?.parcelLot).toBe('Finca San Antonio');
    expect(receipt?.netQuantity).toBe(230);
  });
});
