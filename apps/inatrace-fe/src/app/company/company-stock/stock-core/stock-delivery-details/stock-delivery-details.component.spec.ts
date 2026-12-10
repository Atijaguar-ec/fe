import { FormControl, FormGroup } from '@angular/forms';
import { StockDeliveryDetailsComponent } from './stock-delivery-details.component';

/**
 * Reglas de certificación no orgánica. Se prueban sobre una instancia sin inyección:
 * solo dependen de certificationTypeMap.
 */
describe('StockDeliveryDetailsComponent: certificación no orgánica', () => {
  const NEW_CATALOG = [
    'Organico UE/NOP/Biosuisse/Naturland/Fairtrade/SPP',
    'Organico UE/NOP/Biosuisse/Fairtrade/SPP',
    'Organico UE/NOP/Fairtrade/SPP',
    'Convencional Fairtrade',
  ];

  function withCatalog(names: string[]): any {
    const c: any = Object.create(StockDeliveryDetailsComponent.prototype);
    c.certificationTypeMap = names.reduce((m, n) => ({ ...m, [n]: n }), {});
    return c;
  }

  it('reconoce convencional y transición, con o sin tilde', () => {
    const c = withCatalog([]);
    expect(c.isNonOrganicCertification('Convencional Fairtrade')).toBe(true);
    expect(c.isNonOrganicCertification('Transición / Fairtrade / SPP')).toBe(true);
    expect(c.isNonOrganicCertification('Transition / Fairtrade / SPP')).toBe(true);
    expect(c.isNonOrganicCertification('Organico UE/NOP/Fairtrade/SPP')).toBe(false);
    expect(c.isNonOrganicCertification(null)).toBe(false);
  });

  it('con el catálogo nuevo el valor por defecto es Convencional Fairtrade', () => {
    expect(withCatalog(NEW_CATALOG).getNonOrganicCertificationKey()).toBe('Convencional Fairtrade');
  });

  it('sin certificación no orgánica no inventa un valor', () => {
    expect(withCatalog(NEW_CATALOG.slice(0, 3)).getNonOrganicCertificationKey()).toBeNull();
  });
});

/**
 * reloadOrder: el indicador de carga debe apagarse siempre y un error de carga debe avisarse.
 * Se prueba sobre una instancia sin inyección, con solo las dependencias que usa.
 */
describe('StockDeliveryDetailsComponent: reloadOrder', () => {
  function build(initializeData: () => Promise<void>): any {
    const c: any = Object.create(StockDeliveryDetailsComponent.prototype);
    c.reloadSequence = 0;
    c.globalEventsManager = { showLoading: jasmine.createSpy('showLoading') };
    c.toasterService = { error: jasmine.createSpy('error') };
    c.initializeData = initializeData;
    return c;
  }

  beforeEach(() => {
    spyOn(console, 'error');
  });

  it('apaga el indicador de carga y avisa si falla la carga', async () => {
    const c = build(() => Promise.reject(new Error('sin red')));

    await c.reloadOrder();

    expect(c.globalEventsManager.showLoading).toHaveBeenCalledWith(true);
    expect(c.globalEventsManager.showLoading.calls.mostRecent().args).toEqual([false]);
    expect(c.toasterService.error).toHaveBeenCalledTimes(1);
  });

  it('en edición, si la entrega no llegó, avisa en vez de dejar la pantalla vacía', async () => {
    const c = build(() => Promise.resolve());
    c.update = true;
    c.order = undefined;

    await c.reloadOrder();

    expect(c.toasterService.error).toHaveBeenCalledTimes(1);
    expect(c.globalEventsManager.showLoading.calls.mostRecent().args).toEqual([false]);
  });

  it('una recarga antigua no apaga el indicador ni avisa si ya hay una más reciente', async () => {
    let rejectOld: (e: Error) => void;
    const old = new Promise<void>((_, reject) => (rejectOld = reject));
    const c = build(() => Promise.resolve());
    c.initializeData = jasmine
      .createSpy('initializeData')
      .and.returnValues(old, Promise.reject(new Error('reciente')));

    const first = c.reloadOrder();
    const second = c.reloadOrder();
    await second;
    const apagadoTrasLaReciente = c.globalEventsManager.showLoading.calls.allArgs().filter((a: any[]) => a[0] === false).length;
    rejectOld(new Error('antigua'));
    await first;

    expect(apagadoTrasLaReciente).toBe(1);
    expect(c.globalEventsManager.showLoading.calls.allArgs().filter((a: any[]) => a[0] === false).length).toBe(1);
    expect(c.toasterService.error).toHaveBeenCalledTimes(1);
  });
});

describe('StockDeliveryDetailsComponent: cupo sobre peso neto y fecha de entrega (#33)', () => {
  function buildComponent(opts: {
    configuration?: Record<string, any>;
    remainingBalance?: number;
    initialQuotaInUnit?: number;
    gross?: string;
    net?: string;
    isNearLimit?: boolean;
  }): any {
    const c: any = Object.create(StockDeliveryDetailsComponent.prototype);
    c.companyProfile = { configuration: opts.configuration ?? {} };
    c.facility = { displayQuotaBalance: true };
    c.measureUnit = 'Libra';
    c.stockOrderForm = new FormGroup({
      totalGrossQuantity: new FormControl(opts.gross ?? null),
    });
    c.netWeightForm = new FormControl(opts.net ?? null);
    c.currentQuotaBalance = {
      remainingBalance: opts.remainingBalance ?? 794,
      initialQuotaInUnit: opts.initialQuotaInUnit ?? 1000,
      initialQuota: (opts.initialQuotaInUnit ?? 1000) / 100,
      isExceeded: false,
      isNearLimit: !!opts.isNearLimit,
    };
    return c;
  }

  it('NET (caso captura): bruto 800, neto 319.60, saldo 794.00 NO bloquea', () => {
    const c = buildComponent({
      configuration: { enableQuotaBalance: true, quotaBalanceBasis: 'NET' },
      gross: '800',
      net: '319.60',
      remainingBalance: 794,
    });
    expect(c.quotaExceededByCurrentDeliveryCheck).toBe(false);
    expect(c.isQuotaBlocked).toBe(false);
  });

  it('NET: neto 800 > saldo 794 SÍ bloquea y muestra mensaje de peso neto', () => {
    const c = buildComponent({
      configuration: { enableQuotaBalance: true, quotaBalanceBasis: 'NET' },
      gross: '900',
      net: '800.00',
      remainingBalance: 794,
    });
    expect(c.quotaExceededByCurrentDeliveryCheck).toBe(true);
    expect(c.isQuotaBlocked).toBe(true);
    expect(c.quotaAlertMessage).toContain('peso neto');
  });

  it('NET: cruzar el umbral del 80% con la entrega actual activa quotaNearLimitCheck', () => {
    const c = buildComponent({
      configuration: {
        enableQuotaBalance: true,
        quotaBalanceBasis: 'NET',
        quotaAlertThresholdPercent: 80,
      },
      initialQuotaInUnit: 1000,
      remainingBalance: 500, // 50% restante (> 20% = no near limit todavía)
      gross: '400',
      net: '350.00', // 500 - 350 = 150 <= 200 (80% consumido)
      isNearLimit: false,
    });
    expect(c.quotaNearLimitCheck).toBe(true);
  });

  it('GROSS (FV sin quotaBalanceBasis): bruto 800 > saldo 794 SÍ bloquea aunque neto sea 319.60', () => {
    const c = buildComponent({
      configuration: { enableQuotaBalance: true },
      gross: '800',
      net: '319.60',
      remainingBalance: 794,
    });
    expect(c.quotaExceededByCurrentDeliveryCheck).toBe(true);
    expect(c.isQuotaBlocked).toBe(true);
  });

  it('isDeliveryDateLocked: false sin clave (FV default) y true cuando allowPastDeliveryDates=false', () => {
    const fv = buildComponent({ configuration: {} });
    expect(fv.isDeliveryDateLocked).toBe(false);

    const unocaceLocked = buildComponent({ configuration: { allowPastDeliveryDates: false } });
    expect(unocaceLocked.isDeliveryDateLocked).toBe(true);

    const unocaceUnlocked = buildComponent({ configuration: { allowPastDeliveryDates: true } });
    expect(unocaceUnlocked.isDeliveryDateLocked).toBe(false);
  });
});
