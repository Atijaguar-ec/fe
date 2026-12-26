import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { StockCoreModule } from 'src/app/company/company-stock/stock-core/stock-core.module';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { LayoutModule } from 'src/app/layout/layout.module';
import {
  ExtApiService,
  ExtCompanySettings,
  ExtQuotaBalance,
  ExtStockOrderResponse,
  PublicDeliveryReceipt
} from '../api/ext-api.service';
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
              @if (quotaBalance && quotaBalance.quotaEnabled) {
                @if (cannotSaveByQuota) {
                  <span class="badge bg-danger" i18n="@@ext.intake.quotaExceeded">
                    Cupo anual agotado o superado (100 %): recepción bloqueada
                  </span>
                } @else if (quotaBalance.nearLimit) {
                  <span class="badge bg-warning text-dark" i18n="@@ext.intake.quotaNearLimit">
                    Alerta preventiva: entrega cercana al límite anual de cupo de la parcela
                  </span>
                } @else {
                  <span class="badge bg-success">
                    Saldo cupo disponible: {{ quotaBalance.remainingBalance }} ({{ quotaBalance.projectedUsedPercent }}%)
                  </span>
                }
              }
            </div>

            <div class="row g-2 mt-1">
              <div class="col-md-4">
                <label class="form-label mb-1" i18n="@@ext.intake.parcelLot">Parcela registrada del socio</label>
                <input type="text" class="form-control form-control-sm"
                  [(ngModel)]="parcelLot"
                  [required]="!extSettings.parcelLotFreeText"
                  placeholder="Nombre exacto de parcela registrada" />
              </div>
              <div class="col-md-2">
                <label class="form-label mb-1">ID Parcela</label>
                <input type="number" class="form-control form-control-sm"
                  [(ngModel)]="plotId"
                  (ngModelChange)="refreshQuotaPreview()" />
              </div>
              <div class="col-md-2">
                <label class="form-label mb-1" i18n="@@ext.intake.moisture">Porcentaje de humedad (%)</label>
                <input type="number" step="0.01" min="0" max="99.99" class="form-control form-control-sm"
                  [(ngModel)]="moisturePercentage"
                  (ngModelChange)="refreshQuotaPreview()" />
              </div>
              <div class="col-md-2">
                <label class="form-label mb-1" i18n="@@ext.intake.variety">Variedad</label>
                <input type="text" class="form-control form-control-sm" [(ngModel)]="varietyCode" />
              </div>
              <div class="col-md-2">
                <label class="form-label mb-1">Neto estimado</label>
                <input type="text" class="form-control form-control-sm" [value]="previewNetWeight" readonly />
              </div>
            </div>

            @if (lastSavedReceipt) {
              <div class="mt-3">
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
export class ExtStockDeliveryDetailsComponent implements OnInit, OnDestroy {

  companyId: number | null = null;
  extSettings: ExtCompanySettings | null = null;
  quotaBalance: ExtQuotaBalance | null = null;

  plotId: number | null = null;
  parcelLot = '';
  moisturePercentage = 0;
  varietyCode = '';
  grossPreview = 0;
  tarePreview = 0;
  damagedPreview = 0;

  lastSavedReceipt: PublicDeliveryReceipt | null = null;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private selectedCompany: SelectedUserCompanyService,
    private extApi: ExtApiService
  ) {}

  get previewNetWeight(): number {
    return computeWetBeanPreview(this.grossPreview, this.tarePreview, this.moisturePercentage, this.damagedPreview);
  }

  get cannotSaveByQuota(): boolean {
    if (!this.extSettings?.enableQuotaBalance || !this.quotaBalance) {
      return false;
    }
    return this.quotaBalance.exceeded || this.quotaBalance.remainingBalance <= 0;
  }

  ngOnInit(): void {
    this.sub = this.selectedCompany.selectedCompanyProfile$.subscribe(company => {
      if (!company?.id) {
        return;
      }
      this.companyId = company.id;
      this.extApi.getCompanySettings(company.id).subscribe({
        next: res => {
          this.extSettings = res.data;
        },
        error: () => {
          this.extSettings = null;
        }
      });
    });

    const poId = Number(this.route.snapshot.paramMap.get('purchaseOrderId'));
    if (poId) {
      this.extApi.getExtStockOrder(poId).subscribe({
        next: res => this.hydrateFromExtOrder(res.data),
        error: () => {}
      });
    }
  }

  private hydrateFromExtOrder(data: ExtStockOrderResponse): void {
    this.plotId = data.plotId ?? null;
    this.parcelLot = data.parcelLot ?? '';
    this.moisturePercentage = data.moisturePercentage ?? 0;
    this.varietyCode = data.varietyCode ?? '';
    if (data.receiptNumber) {
      const so = data.stockOrder || {};
      this.lastSavedReceipt = {
        stockOrderId: data.id,
        receiptNumber: data.receiptNumber,
        companyName: String((so['company'] as Record<string, unknown>)?.['name'] || ''),
        facilityName: String((so['facility'] as Record<string, unknown>)?.['name'] || ''),
        lotIdentifier: String(so['identifier'] || so['internalLotNumber'] || ''),
        productLabel: String((so['semiProduct'] as Record<string, unknown>)?.['name'] || ''),
        measureUnitCode: String((so['measureUnitType'] as Record<string, unknown>)?.['code'] || ''),
        parcelLot: data.parcelLot || '',
        producerInitials: '',
        varietyCode: data.varietyCode || '',
        deliveryDate: String(so['deliveryTime'] || so['productionDate'] || ''),
        grossQuantity: Number(so['totalGrossQuantity'] || 0),
        tare: Number(so['tare'] || 0),
        moisturePercentage: Number(data.moisturePercentage || 0),
        damagedWeightDeduction: Number(so['damagedWeightDeduction'] || 0),
        netQuantity: Number(so['totalQuantity'] || 0),
        organic: Boolean(so['organic'])
      };
    }
  }

  refreshQuotaPreview(): void {
    if (!this.companyId || !this.plotId || !this.extSettings?.enableQuotaBalance) {
      return;
    }
    const year = new Date().getFullYear();
    this.extApi.getQuotaBalance(this.companyId, this.plotId, year, this.previewNetWeight).subscribe({
      next: res => {
        this.quotaBalance = res.data;
      },
      error: () => {
        this.quotaBalance = null;
      }
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
