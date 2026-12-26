import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ExtApiService, PublicDeliveryReceipt } from '../api/ext-api.service';

@Component({
  selector: 'app-ext-public-delivery-receipt',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="container py-4" style="max-width: 680px;">
      <div class="card shadow-sm">
        <div class="card-header bg-dark text-white">
          <h4 class="mb-0" i18n="@@ext.receipt.publicTitle">Comprobante Público de Entrega y Trazabilidad</h4>
        </div>
        <div class="card-body">
          @if (loading) {
            <p class="text-muted">Consultando comprobante verificado…</p>
          } @else if (errorMessage) {
            <div class="alert alert-warning mb-0">{{ errorMessage }}</div>
          } @else if (receipt) {
            <dl class="row mb-0">
              <dt class="col-sm-5">Comprobante</dt>
              <dd class="col-sm-7"><strong>{{ receipt.receiptNumber || ('#' + receipt.stockOrderId) }}</strong></dd>

              <dt class="col-sm-5">Organización</dt>
              <dd class="col-sm-7">{{ receipt.companyName }}</dd>

              <dt class="col-sm-5">Centro de acopio</dt>
              <dd class="col-sm-7">{{ receipt.facilityName }}</dd>

              <dt class="col-sm-5">Fecha de entrega</dt>
              <dd class="col-sm-7">{{ receipt.deliveryDate }}</dd>

              <dt class="col-sm-5">Productor (anonimizado)</dt>
              <dd class="col-sm-7">{{ receipt.producerInitials || 'Verificado' }}</dd>

              <dt class="col-sm-5">Parcela registrada</dt>
              <dd class="col-sm-7">{{ receipt.parcelLot || '-' }}</dd>

              <dt class="col-sm-5">Producto / Variedad</dt>
              <dd class="col-sm-7">{{ receipt.productLabel }} {{ receipt.varietyCode ? ('(' + receipt.varietyCode + ')') : '' }}</dd>

              <dt class="col-sm-5">Peso bruto</dt>
              <dd class="col-sm-7">{{ receipt.grossQuantity }} {{ receipt.measureUnitCode }}</dd>

              <dt class="col-sm-5">Tara / Humedad / Merma</dt>
              <dd class="col-sm-7">
                {{ receipt.tare || 0 }} / {{ receipt.moisturePercentage || 0 }}% / {{ receipt.damagedWeightDeduction || 0 }}
              </dd>

              <dt class="col-sm-5">Peso neto liquidado</dt>
              <dd class="col-sm-7"><strong>{{ receipt.netQuantity }} {{ receipt.measureUnitCode }}</strong></dd>
            </dl>
          }
        </div>
      </div>
    </div>
  `
})
export class ExtPublicDeliveryReceiptComponent implements OnInit {

  loading = true;
  errorMessage: string | null = null;
  receipt: PublicDeliveryReceipt | null = null;

  constructor(
    private route: ActivatedRoute,
    private extApi: ExtApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) {
      this.loading = false;
      this.errorMessage = 'Identificador de comprobante inválido.';
      this.cdr.detectChanges();
      return;
    }
    this.extApi.getPublicDeliveryReceipt(id).subscribe({
      next: res => {
        this.receipt = res.data;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.errorMessage = err?.status === 403
          ? 'La consulta pública por código QR no está habilitada para esta organización.'
          : 'Comprobante no encontrado o anulado.';
        this.cdr.detectChanges();
      }
    });
  }
}
