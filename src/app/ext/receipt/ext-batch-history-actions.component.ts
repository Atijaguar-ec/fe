import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { GlobalEventManagerService } from 'src/app/core/global-event-manager.service';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import {
  ExtApiService,
  ExtCompanySettings,
  ExtStockOrderResponse,
  PublicDeliveryReceipt
} from '../api/ext-api.service';
import { ExtThermalTicketComponent } from './ext-thermal-ticket.component';

export function extractBatchHistoryOrderId(pathname: string): number | null {
  const match = /\/stock-order\/(\d+)\/view(?:\b|\/|$)/.exec(pathname || '');
  if (!match) {
    return null;
  }
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function buildReceiptFromExtOrder(data: ExtStockOrderResponse): PublicDeliveryReceipt | null {
  const so = (data.stockOrder || {}) as Record<string, unknown>;
  const receiptNumber = data.receiptNumber || String(so['identifier'] || so['internalLotNumber'] || `#${data.id}`);
  const companyObj = (so['company'] || (so['facility'] as Record<string, unknown>)?.['company'] || {}) as Record<string, unknown>;
  const facilityObj = (so['facility'] || {}) as Record<string, unknown>;
  const semiProdObj = (so['semiProduct'] || so['finalProduct'] || {}) as Record<string, unknown>;
  const unitObj = (so['measureUnitType'] || {}) as Record<string, unknown>;
  const locObj = (so['productionLocation'] || {}) as Record<string, unknown>;

  return {
    stockOrderId: data.id,
    receiptNumber,
    companyName: String(companyObj['name'] || ''),
    facilityName: String(facilityObj['name'] || ''),
    lotIdentifier: String(so['identifier'] || so['internalLotNumber'] || ''),
    productLabel: String(semiProdObj['name'] || ''),
    measureUnitCode: String(unitObj['code'] || unitObj['label'] || ''),
    parcelLot: String(data.parcelLot || locObj['pinName'] || ''),
    producerInitials: '',
    varietyCode: String(data.varietyCode || ''),
    deliveryDate: String(so['deliveryTime'] || so['productionDate'] || ''),
    grossQuantity: Number(so['totalGrossQuantity'] ?? so['totalQuantity'] ?? 0),
    tare: Number(so['tare'] ?? 0),
    moisturePercentage: Number(data.moisturePercentage ?? 0),
    damagedWeightDeduction: Number(so['damagedWeightDeduction'] ?? 0),
    netQuantity: Number(so['totalQuantity'] ?? 0),
    organic: Boolean(so['organic'])
  };
}

@Component({
  selector: 'app-ext-batch-history-actions',
  standalone: true,
  imports: [CommonModule, FormsModule, ExtThermalTicketComponent],
  template: `
    @if (extOrder) {
      <div class="card mb-3 border-secondary" data-testid="ext-batch-history-actions">
        <div class="card-body py-2">
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div class="d-flex align-items-center flex-wrap gap-2">
              @if (extOrder.canceled) {
                <span class="badge bg-danger" data-testid="ext-canceled-badge">ANULADO</span>
                <small class="text-danger">
                  Motivo: {{ extOrder.cancellationReason || '-' }}
                  @if (extOrder.canceledAt) {
                    ({{ extOrder.canceledAt | date: 'yyyy-MM-dd HH:mm' }})
                  }
                </small>
              } @else {
                <span class="badge bg-success">ACTIVO</span>
                @if (extOrder.receiptNumber) {
                  <span class="badge bg-light text-dark border">Comprobante: {{ extOrder.receiptNumber }}</span>
                }
                @if (extOrder.parcelLot) {
                  <span class="badge bg-light text-dark border">Parcela: {{ extOrder.parcelLot }}</span>
                }
                @if (extOrder.varietyCode) {
                  <span class="badge bg-light text-dark border">Variedad: {{ extOrder.varietyCode }}</span>
                }
              }
            </div>

            <div class="d-flex align-items-center flex-wrap gap-2 no-print">
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="printStandardPdf()" i18n="@@ext.receipt.printPdf">
                Imprimir PDF
              </button>

              @if (isTicketPrintVisible) {
                <button
                  type="button"
                  class="btn btn-sm btn-outline-dark"
                  data-testid="btn-toggle-thermal-ticket"
                  (click)="showThermalTicket = !showThermalTicket"
                  i18n="@@ext.receipt.printThermal">
                  Imprimir Ticket (7 cm)
                </button>
              }

              @if (!extOrder.canceled) {
                @if (canCancelOrder) {
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-danger"
                    data-testid="btn-open-cancel-order"
                    (click)="showCancelPrompt = !showCancelPrompt">
                    Anular Lote / Compra
                  </button>
                } @else {
                  <span class="badge bg-secondary" title="Solo se permite anular si el lote no ha sido consumido en transformación">
                    No anulable (ya procesado)
                  </span>
                }
              }
            </div>
          </div>

          @if (showCancelPrompt && !extOrder.canceled) {
            <div class="mt-2 pt-2 border-top d-flex align-items-center flex-wrap gap-2 no-print">
              <input
                type="text"
                class="form-control form-control-sm"
                style="max-width: 420px;"
                [(ngModel)]="cancelReason"
                placeholder="Motivo obligatorio de anulación (mín. 5 caracteres)" />
              <button
                type="button"
                class="btn btn-sm btn-danger"
                [disabled]="canceling || cancelReason.trim().length < 5"
                (click)="confirmCancel()">
                Confirmar anulación
              </button>
              <button type="button" class="btn btn-sm btn-light" (click)="showCancelPrompt = false">
                Cerrar
              </button>
            </div>
          }

          @if (showThermalTicket && isTicketPrintVisible && receipt) {
            <div class="mt-3 pt-2 border-top d-flex justify-content-start">
              <app-ext-thermal-ticket
                [isDeliveryReceiptEnabled]="true"
                [enablePublicDeliveryReceipt]="Boolean(extSettings?.enablePublicDeliveryReceipt)"
                [receipt]="receipt">
              </app-ext-thermal-ticket>
            </div>
          }
        </div>
      </div>
    }
  `
})
export class ExtBatchHistoryActionsComponent implements OnInit, OnDestroy {

  readonly Boolean = Boolean;
  stockOrderId: number | null = null;
  companyId: number | null = null;
  extSettings: ExtCompanySettings | null = null;
  extOrder: ExtStockOrderResponse | null = null;
  receipt: PublicDeliveryReceipt | null = null;

  showThermalTicket = false;
  showCancelPrompt = false;
  cancelReason = '';
  canceling = false;

  private subs = new Subscription();

  constructor(
    private router: Router,
    private selectedCompany: SelectedUserCompanyService,
    private extApi: ExtApiService,
    private globalEvents: GlobalEventManagerService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  get isTicketPrintVisible(): boolean {
    return Boolean(this.extSettings?.enableDeliveryReceipt && this.receipt && !this.extOrder?.canceled);
  }

  get canCancelOrder(): boolean {
    if (!this.extOrder || this.extOrder.canceled) {
      return false;
    }
    const so = (this.extOrder.stockOrder || {}) as Record<string, unknown>;
    const available = Number(so['availableQuantity'] ?? 0);
    const fulfilled = Number(so['fulfilledQuantity'] ?? so['totalQuantity'] ?? 0);
    return fulfilled > 0 && Math.abs(available - fulfilled) < 0.0001;
  }

  ngOnInit(): void {
    this.subs.add(
      this.selectedCompany.selectedCompanyProfile$.subscribe(company => {
        if (!company?.id) {
          return;
        }
        this.companyId = company.id;
        this.extApi.getCompanySettings(company.id).subscribe({
          next: res => {
            this.ngZone.run(() => {
              this.extSettings = res.data;
              this.cdr.detectChanges();
            });
          },
          error: () => {}
        });
      })
    );

    this.subs.add(
      this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
        this.refreshFromUrl();
      })
    );

    this.refreshFromUrl();
  }

  refreshFromUrl(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const id = extractBatchHistoryOrderId(window.location.pathname);
    if (!id || id === this.stockOrderId) {
      return;
    }
    this.stockOrderId = id;
    this.showCancelPrompt = false;
    this.cancelReason = '';
    this.loadExtOrder(id);
  }

  private loadExtOrder(id: number): void {
    this.extApi.getExtStockOrder(id).subscribe({
      next: res => {
        this.ngZone.run(() => {
          this.extOrder = res.data;
          this.receipt = buildReceiptFromExtOrder(res.data);
          this.cdr.detectChanges();
        });
      },
      error: () => {}
    });
  }

  printStandardPdf(): void {
    if (typeof window !== 'undefined') {
      document.body.classList.remove('ext-printing-thermal-72mm');
      window.print();
    }
  }

  confirmCancel(): void {
    if (!this.stockOrderId || this.cancelReason.trim().length < 5 || this.canceling) {
      return;
    }
    this.canceling = true;
    this.extApi.cancelStockOrder(this.stockOrderId, this.cancelReason.trim()).subscribe({
      next: res => {
        this.ngZone.run(() => {
          this.canceling = false;
          this.showCancelPrompt = false;
          this.extOrder = res.data;
          this.receipt = buildReceiptFromExtOrder(res.data);
          this.globalEvents.push({
            notificationType: 'success',
            title: 'Orden anulada',
            message: 'El registro fue anulado y el saldo de cupo anual de la parcela fue restituido.'
          });
          this.cdr.detectChanges();
        });
      },
      error: err => {
        this.ngZone.run(() => {
          this.canceling = false;
          this.globalEvents.push({
            notificationType: 'error',
            title: 'No se pudo anular la orden',
            message: err?.error?.errorMessage || 'Verifique que el lote no haya sido procesado en transformación.'
          });
          this.cdr.detectChanges();
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }
}
