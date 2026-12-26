import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LayoutModule } from 'src/app/layout/layout.module';
import { ExtApiService, ExtCompanySettings } from '../api/ext-api.service';

@Component({
  selector: 'app-ext-company-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, LayoutModule],
  template: `
    <app-authorised-layout>
      <div class="container py-4">
        <h3 class="mb-3" i18n="@@ext.nav.settings">Configuración Operativa</h3>
        @if (model) {
          <form (ngSubmit)="save()" class="card card-body">
            <div class="form-check mb-2">
              <input class="form-check-input" type="checkbox" id="chkReceipt"
                [(ngModel)]="model.enableDeliveryReceipt" name="enableDeliveryReceipt"
                (ngModelChange)="onReceiptToggle($event)" />
              <label class="form-check-label" for="chkReceipt">
                Generación automática de comprobante de entrega secuencial e impresión de ticket (7 cm)
              </label>
            </div>

            @if (model.enableDeliveryReceipt) {
              <div class="form-check mb-3 ms-4">
                <input class="form-check-input" type="checkbox" id="chkPublicQr"
                  [(ngModel)]="model.enablePublicDeliveryReceipt" name="enablePublicDeliveryReceipt" />
                <label class="form-check-label" for="chkPublicQr">
                  Permitir consulta pública por código QR sin login (con sanitización de datos personales)
                </label>
              </div>
            }

            <div class="form-check mb-2">
              <input class="form-check-input" type="checkbox" id="chkQuota"
                [(ngModel)]="model.enableQuotaBalance" name="enableQuotaBalance" />
              <label class="form-check-label" for="chkQuota">
                Control de cupo anual por parcela y bloqueo estricto al 100 %
              </label>
            </div>

            <div class="form-check mb-2">
              <input class="form-check-input" type="checkbox" id="chkParcelFree"
                [(ngModel)]="model.parcelLotFreeText" name="parcelLotFreeText" />
              <label class="form-check-label" for="chkParcelFree">
                Permitir texto libre en parcela (desmarcar para exigir parcela registrada del socio)
              </label>
            </div>

            <div class="form-check mb-3">
              <input class="form-check-input" type="checkbox" id="chkLockDate"
                [(ngModel)]="model.lockDeliveryDateToToday" name="lockDeliveryDateToToday" />
              <label class="form-check-label" for="chkLockDate">
                Bloquear fecha de recepción al día actual
              </label>
            </div>

            <div class="row g-3 mb-3">
              <div class="col-md-4">
                <label class="form-label">Umbral de alerta de cupo (%)</label>
                <input type="number" class="form-control" min="1" max="100"
                  [(ngModel)]="model.quotaAlertThresholdPercent" name="quotaAlertThresholdPercent" />
              </div>
              <div class="col-md-4">
                <label class="form-label">Factor unidad estimación → recepción</label>
                <input type="number" class="form-control" step="0.01"
                  [(ngModel)]="model.estimateToOrderUnitFactor" name="estimateToOrderUnitFactor" />
              </div>
              <div class="col-md-4">
                <label class="form-label">Estrategia de calidad</label>
                <select class="form-select" [(ngModel)]="model.qualityDeductionStrategy" name="qualityDeductionStrategy">
                  <option value="WET_BEAN">Grano en baba / cereza fresca (WET_BEAN)</option>
                  <option value="DRY_GRAIN">Grano seco (DRY_GRAIN)</option>
                  <option value="NONE">Sin descuento automático (NONE)</option>
                </select>
              </div>
            </div>

            <div>
              <button class="btn btn-primary" type="submit">Guardar configuración</button>
              @if (saved) {
                <span class="text-success ms-3">Configuración guardada correctamente.</span>
              }
            </div>
          </form>
        }
      </div>
    </app-authorised-layout>
  `
})
export class ExtCompanySettingsComponent implements OnInit {

  companyId = 0;
  model: ExtCompanySettings | null = null;
  saved = false;

  constructor(
    private route: ActivatedRoute,
    private extApi: ExtApiService
  ) {}

  ngOnInit(): void {
    this.companyId = Number(this.route.snapshot.paramMap.get('id'));
    if (this.companyId) {
      this.extApi.getCompanySettings(this.companyId).subscribe(res => {
        this.model = res.data;
      });
    }
  }

  onReceiptToggle(enabled: boolean): void {
    if (!enabled && this.model) {
      this.model.enablePublicDeliveryReceipt = false;
    }
  }

  save(): void {
    if (!this.companyId || !this.model) return;
    this.extApi.updateCompanySettings(this.companyId, this.model).subscribe(res => {
      this.model = res.data;
      this.saved = true;
    });
  }
}
