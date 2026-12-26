import { CommonModule } from '@angular/common';
import { AfterViewInit, ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { take } from 'rxjs/operators';
import { CompanyControllerService } from 'src/api/api/companyController.service';
import { ApiPlot } from 'src/api/model/apiPlot';
import { StockDeliveryDetailsComponent } from 'src/app/company/company-stock/stock-core/stock-delivery-details/stock-delivery-details.component';
import { StockCoreModule } from 'src/app/company/company-stock/stock-core/stock-core.module';
import { GlobalEventManagerService } from 'src/app/core/global-event-manager.service';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { LayoutModule } from 'src/app/layout/layout.module';
import {
  ExtApiService,
  ExtCompanySettings,
  ExtQuotaBalance,
  ExtStockOrderResponse,
  PublicDeliveryReceipt
} from '../api/ext-api.service';
import { buildReceiptFromExtOrder } from '../receipt/ext-batch-history-actions.component';
import { ExtThermalTicketComponent } from '../receipt/ext-thermal-ticket.component';

export function computeWetBeanPreview(
  gross: number,
  tare: number,
  moisturePct: number,
  damagedDeduction: number
): number {
  const delivered = Math.max(0, (gross || 0) - (tare || 0));
  const moistureLoss = Math.round(delivered * ((moisturePct || 0) / 100) * 100) / 100;
  return Math.max(0, Math.round((delivered - moistureLoss - (damagedDeduction || 0)) * 100) / 100);
}

@Component({
  selector: 'app-ext-stock-delivery-details',
  standalone: true,
  imports: [CommonModule, FormsModule, LayoutModule, StockCoreModule, ExtThermalTicketComponent],
  template: `
    @if (extSettings && (extSettings.enableQuotaBalance || !extSettings.parcelLotFreeText || extSettings.enableDeliveryReceipt)) {
      <div class="container-fluid pt-3 pb-0">
        <div class="card border-primary mb-2">
          <div class="card-body py-2">
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <strong i18n="@@ext.intake.title">Recepción Extendida con Control de Calidad y Cupo</strong>
              <div class="d-flex align-items-center flex-wrap gap-2">
                @if (cannotSaveByPlot) {
                  <span class="badge bg-danger" data-testid="ext-plot-required-badge">
                    Parcela obligatoria: seleccione una parcela registrada del socio
                  </span>
                }
                @if (quotaBalance && quotaBalance.quotaEnabled) {
                  @if (cannotSaveByQuota) {
                    <span class="badge bg-danger" data-testid="ext-quota-exceeded-badge" i18n="@@ext.intake.quotaExceeded">
                      Cupo anual agotado o superado (100 %): recepción bloqueada
                    </span>
                  } @else if (quotaBalance.nearLimit) {
                    <span class="badge bg-warning text-dark" i18n="@@ext.intake.quotaNearLimit">
                      Alerta preventiva: entrega cercana al límite anual de cupo de la parcela ({{ quotaBalance.projectedUsedPercent }}%)
                    </span>
                  } @else {
                    <span class="badge bg-success">
                      Saldo cupo disponible: {{ quotaBalance.remainingBalance }} ({{ quotaBalance.projectedUsedPercent }}%)
                    </span>
                  }
                }
              </div>
            </div>

            @if (!extSettings.parcelLotFreeText && selectedFarmerId && farmerPlotsLoaded && farmerPlots.length === 0) {
              <div class="alert alert-danger py-1 px-2 mt-2 mb-1 small" data-testid="ext-no-plots-alert">
                El agricultor seleccionado no posee parcelas georreferenciadas registradas en INATrace.
                Solicite el registro previo de la parcela antes de ingresar la compra.
              </div>
            }

            <div class="row g-2 mt-1">
              <div class="col-md-5">
                <label class="form-label mb-1" i18n="@@ext.intake.parcelLot">Parcela registrada del socio</label>
                @if (!extSettings.parcelLotFreeText) {
                  <select
                    class="form-select form-select-sm"
                    data-testid="ext-plot-select"
                    [ngModel]="plotId"
                    (ngModelChange)="onPlotSelected($event)"
                    [disabled]="!selectedFarmerId || farmerPlots.length === 0"
                    required>
                    <option [ngValue]="null">
                      {{ !selectedFarmerId ? '-- Seleccione primero al agricultor --' : '-- Seleccione una parcela registrada --' }}
                    </option>
                    @for (p of farmerPlots; track p.id) {
                      <option [ngValue]="p.id">{{ p.plotName }} ({{ p.size || 0 }} {{ p.unit || 'ha' }})</option>
                    }
                  </select>
                } @else {
                  <div class="input-group input-group-sm">
                    @if (farmerPlots.length > 0) {
                      <select
                        class="form-select form-select-sm"
                        style="max-width: 55%;"
                        [ngModel]="plotId"
                        (ngModelChange)="onPlotSelected($event)">
                        <option [ngValue]="null">-- Parcelas del socio --</option>
                        @for (p of farmerPlots; track p.id) {
                          <option [ngValue]="p.id">{{ p.plotName }}</option>
                        }
                      </select>
                    }
                    <input
                      type="text"
                      class="form-control form-control-sm"
                      [(ngModel)]="parcelLot"
                      placeholder="Nombre o código de parcela" />
                  </div>
                }
              </div>

              <div class="col-md-2">
                <label class="form-label mb-1" i18n="@@ext.intake.moisture">Porcentaje de humedad (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="99.99"
                  class="form-control form-control-sm"
                  [(ngModel)]="moisturePercentage"
                  (ngModelChange)="onExtQualityChanged()" />
              </div>

              <div class="col-md-3">
                <label class="form-label mb-1" i18n="@@ext.intake.variety">Variedad</label>
                <select class="form-select form-select-sm" [(ngModel)]="varietyCode">
                  <option value="">-- Seleccione variedad --</option>
                  <option value="NACIONAL">Nacional / Fino de Aroma</option>
                  <option value="CCN51">CCN-51</option>
                </select>
              </div>

              <div class="col-md-2">
                <label class="form-label mb-1">Neto estimado</label>
                <input type="text" class="form-control form-control-sm" [value]="previewNetWeight" readonly />
              </div>
            </div>

            @if (lastSavedReceipt) {
              <div class="mt-3 pt-2 border-top">
                <app-ext-thermal-ticket
                  [isDeliveryReceiptEnabled]="extSettings.enableDeliveryReceipt"
                  [enablePublicDeliveryReceipt]="extSettings.enablePublicDeliveryReceipt"
                  [receipt]="lastSavedReceipt">
                </app-ext-thermal-ticket>
              </div>
            }
          </div>
        </div>
      </div>
    }
    <app-stock-delivery-details></app-stock-delivery-details>
  `
})
export class ExtStockDeliveryDetailsComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild(StockDeliveryDetailsComponent) coreDetails?: StockDeliveryDetailsComponent;

  companyId: number | null = null;
  purchaseOrderId: number | null = null;
  extSettings: ExtCompanySettings | null = null;
  quotaBalance: ExtQuotaBalance | null = null;

  selectedFarmerId: number | null = null;
  farmerPlots: ApiPlot[] = [];
  farmerPlotsLoaded = false;

  plotId: number | null = null;
  parcelLot = '';
  moisturePercentage = 0;
  varietyCode = '';
  grossPreview = 0;
  tarePreview = 0;
  damagedPreview = 0;
  productionYear = new Date().getFullYear();

  lastSavedReceipt: PublicDeliveryReceipt | null = null;

  private sub = new Subscription();
  private formSub?: Subscription;
  private attachedFormRef: unknown = null;
  private attachTimer?: ReturnType<typeof setInterval>;

  constructor(
    private route: ActivatedRoute,
    private selectedCompany: SelectedUserCompanyService,
    private companyController: CompanyControllerService,
    private globalEvents: GlobalEventManagerService,
    private extApi: ExtApiService,
    private cdr: ChangeDetectorRef
  ) {}

  get previewNetWeight(): number {
    return computeWetBeanPreview(this.grossPreview, this.tarePreview, this.moisturePercentage, this.damagedPreview);
  }

  get cannotSaveByPlot(): boolean {
    if (!this.extSettings || this.extSettings.parcelLotFreeText) {
      return false;
    }
    return !this.plotId || !this.parcelLot || !this.parcelLot.trim() || /^\d+$/.test(this.parcelLot.trim());
  }

  get cannotSaveByQuota(): boolean {
    if (!this.extSettings?.enableQuotaBalance || !this.quotaBalance || !this.quotaBalance.quotaEnabled) {
      return false;
    }
    return this.quotaBalance.exceeded || this.quotaBalance.remainingBalance <= 0;
  }

  ngOnInit(): void {
    this.sub.add(
      this.selectedCompany.selectedCompanyProfile$.subscribe(company => {
        if (!company?.id) {
          return;
        }
        this.companyId = company.id;
        this.extApi.getCompanySettings(company.id).subscribe({
          next: res => {
            this.extSettings = res.data;
            this.refreshQuotaPreview();
            this.cdr.detectChanges();
          },
          error: () => {
            this.extSettings = null;
          }
        });
      })
    );

    const poId = Number(this.route.snapshot.paramMap.get('purchaseOrderId'));
    if (poId) {
      this.purchaseOrderId = poId;
      this.extApi.getExtStockOrder(poId).subscribe({
        next: res => this.hydrateFromExtOrder(res.data),
        error: () => {}
      });
    }
  }

  ngAfterViewInit(): void {
    this.wireCoreSaveInterception();
    this.attachTimer = setInterval(() => this.tryBindCoreForm(), 200);
  }

  private wireCoreSaveInterception(): void {
    if (!this.coreDetails) {
      return;
    }
    const core = this.coreDetails;
    const originalSave = core.createOrUpdatePurchaseOrder.bind(core);

    core.createOrUpdatePurchaseOrder = async (close = true): Promise<void> => {
      if (!this.extSettings || core.orderType !== 'PURCHASE_ORDER') {
        return originalSave(close);
      }
      await this.saveThroughExtFacade(core, close);
    };
  }

  private tryBindCoreForm(): void {
    const form = this.coreDetails?.stockOrderForm;
    if (!form || form === this.attachedFormRef) {
      return;
    }
    this.attachedFormRef = form;
    this.formSub?.unsubscribe();

    this.syncFromCoreFormValues(form.getRawValue());
    this.formSub = form.valueChanges.subscribe(val => {
      this.syncFromCoreFormValues(val);
    });
  }

  private syncFromCoreFormValues(val: Record<string, unknown>): void {
    if (!val) {
      return;
    }
    const gross = Number(val['totalGrossQuantity'] || 0);
    const tare = Number(val['tare'] || 0);
    const damaged = Number(val['damagedWeightDeduction'] || 0);
    const prodDate = String(val['productionDate'] || '');
    const parsedYear = prodDate.length >= 4 ? Number(prodDate.slice(0, 4)) : NaN;
    const nextYear = Number.isFinite(parsedYear) && parsedYear > 2000 ? parsedYear : new Date().getFullYear();

    const weightsChanged =
      gross !== this.grossPreview ||
      tare !== this.tarePreview ||
      damaged !== this.damagedPreview ||
      nextYear !== this.productionYear;

    this.grossPreview = gross;
    this.tarePreview = tare;
    this.damagedPreview = damaged;
    this.productionYear = nextYear;

    const producer = val['producerUserCustomer'] as { id?: number } | null;
    const nextFarmerId = producer?.id ?? null;
    if (nextFarmerId !== this.selectedFarmerId) {
      this.selectedFarmerId = nextFarmerId;
      this.loadPlotsForFarmer(nextFarmerId);
    } else if (weightsChanged) {
      this.refreshQuotaPreview();
    }
  }

  private loadPlotsForFarmer(farmerId: number | null): void {
    this.farmerPlots = [];
    this.farmerPlotsLoaded = false;
    if (!farmerId) {
      this.plotId = null;
      if (!this.extSettings?.parcelLotFreeText) {
        this.parcelLot = '';
      }
      this.quotaBalance = null;
      this.cdr.detectChanges();
      return;
    }

    this.companyController.getUserCustomer(farmerId).pipe(take(1)).subscribe({
      next: res => {
        const plots = (res?.data?.plots || []).slice().sort((a, b) =>
          String(a.plotName || '').localeCompare(String(b.plotName || ''))
        );
        this.farmerPlots = plots;
        this.farmerPlotsLoaded = true;

        if (this.plotId) {
          const matchedById = plots.find(p => p.id === this.plotId);
          if (matchedById) {
            this.parcelLot = matchedById.plotName || this.parcelLot;
          } else {
            this.plotId = null;
          }
        } else if (this.parcelLot) {
          const matchedByName = plots.find(
            p => String(p.plotName || '').trim().toLowerCase() === this.parcelLot.trim().toLowerCase()
          );
          if (matchedByName?.id) {
            this.plotId = matchedByName.id;
            this.parcelLot = matchedByName.plotName || this.parcelLot;
          }
        } else if (!this.extSettings?.parcelLotFreeText && plots.length === 1 && plots[0].id) {
          this.plotId = plots[0].id;
          this.parcelLot = plots[0].plotName || '';
        }

        this.refreshQuotaPreview();
        this.cdr.detectChanges();
      },
      error: () => {
        this.farmerPlots = [];
        this.farmerPlotsLoaded = true;
        this.cdr.detectChanges();
      }
    });
  }

  onPlotSelected(selectedId: number | null): void {
    this.plotId = selectedId;
    const found = this.farmerPlots.find(p => p.id === selectedId);
    if (found) {
      this.parcelLot = found.plotName || '';
    } else if (!this.extSettings?.parcelLotFreeText) {
      this.parcelLot = '';
    }
    this.refreshQuotaPreview();
  }

  onExtQualityChanged(): void {
    this.refreshQuotaPreview();
  }

  private async saveThroughExtFacade(core: StockDeliveryDetailsComponent, close: boolean): Promise<void> {
    if (core.updatePOInProgress) {
      return;
    }

    if (this.cannotSaveByPlot) {
      this.globalEvents.push({
        notificationType: 'error',
        title: 'Parcela obligatoria',
        message: 'Debe seleccionar una parcela georreferenciada registrada del socio antes de guardar la compra.'
      });
      return;
    }

    if (this.cannotSaveByQuota) {
      this.globalEvents.push({
        notificationType: 'error',
        title: 'Cupo anual excedido (100 %)',
        message: 'La entrega supera el saldo anual disponible de la parcela. Recepción bloqueada.'
      });
      return;
    }

    core.updatePOInProgress = true;
    this.globalEvents.showLoading(true);
    core.submitted = true;

    try {
      core.stockOrderForm.get('creatorId')?.setValue(core.employeeForm.value);
      core.stockOrderForm.get('womenShare')?.setValue(core.searchWomenCoffeeForm.value === 'YES');

      const coreAny = core as unknown as {
        purchaseOrderValidationErrors: () => string[];
        showValidationErrors: (errs: string[]) => void;
        setIdentifier: () => Promise<void>;
        reloadOrder: () => void;
      };

      const validationErrors = coreAny.purchaseOrderValidationErrors();
      if (validationErrors.length > 0) {
        core.validationErrors = validationErrors;
        coreAny.showValidationErrors(validationErrors);
        return;
      }
      core.validationErrors = [];

      if (!core.update) {
        await coreAny.setIdentifier();
      }

      const rawValue = { ...(core.stockOrderForm.value as Record<string, unknown>) };
      Object.keys(rawValue).forEach(k => {
        if (rawValue[k] == null) {
          delete rawValue[k];
        }
      });

      const res = await firstValueFrom(
        this.extApi.saveExtStockOrder({
          stockOrder: rawValue,
          plotId: this.plotId,
          parcelLot: this.parcelLot ? this.parcelLot.trim() : null,
          moisturePercentage: this.moisturePercentage,
          varietyCode: this.varietyCode ? this.varietyCode.trim() : null
        })
      );

      if (res && res.status === 'OK' && res.data) {
        this.hydrateFromExtOrder(res.data);
        if (close) {
          core.dismiss();
        } else {
          core.stockOrderForm.markAsPristine();
          core.searchFarmers.markAsPristine();
          core.employeeForm.markAsPristine();
          coreAny.reloadOrder();
        }
      }
    } catch (err: unknown) {
      const apiErr = err as { error?: { errorMessage?: string; message?: string } };
      this.globalEvents.push({
        notificationType: 'error',
        title: 'No se pudo registrar la entrega',
        message: apiErr?.error?.errorMessage || apiErr?.error?.message || 'Verifique los datos de parcela y saldo de cupo.'
      });
    } finally {
      core.updatePOInProgress = false;
      this.globalEvents.showLoading(false);
      this.cdr.detectChanges();
    }
  }

  private hydrateFromExtOrder(data: ExtStockOrderResponse): void {
    this.purchaseOrderId = data.id ?? this.purchaseOrderId;
    this.plotId = data.plotId ?? null;
    this.parcelLot = data.parcelLot ?? '';
    this.moisturePercentage = data.moisturePercentage ?? 0;
    this.varietyCode = data.varietyCode ?? '';
    if (data.quotaStatus) {
      this.quotaBalance = data.quotaStatus;
    }
    if (data.receiptNumber) {
      this.lastSavedReceipt = buildReceiptFromExtOrder(data);
    }
    this.cdr.detectChanges();
  }

  refreshQuotaPreview(): void {
    if (!this.companyId || !this.plotId || !this.extSettings?.enableQuotaBalance) {
      this.quotaBalance = null;
      return;
    }
    this.extApi
      .getQuotaBalance(
        this.companyId,
        this.plotId,
        this.productionYear,
        this.previewNetWeight,
        this.purchaseOrderId ?? undefined
      )
      .subscribe({
        next: res => {
          this.quotaBalance = res.data;
          this.cdr.detectChanges();
        },
        error: () => {
          this.quotaBalance = null;
          this.cdr.detectChanges();
        }
      });
  }

  ngOnDestroy(): void {
    if (this.attachTimer) {
      clearInterval(this.attachTimer);
    }
    this.formSub?.unsubscribe();
    this.sub.unsubscribe();
  }
}
