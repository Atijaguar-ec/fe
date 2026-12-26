import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { PublicDeliveryReceipt } from '../api/ext-api.service';

/**
 * 72 mm POS Thermal Ticket component.
 * Business invariant: strictly excludes "Representante de los agricultores" (collector)
 * and is visible ONLY when `enableDeliveryReceipt === true`.
 */
@Component({
  selector: 'app-ext-thermal-ticket',
  standalone: true,
  imports: [CommonModule],
  styles: [`
    .pos-ticket-72mm {
      width: 72mm;
      max-width: 72mm;
      font-family: monospace;
      font-size: 11px;
      line-height: 1.35;
      padding: 2mm;
      color: #000;
      background: #fff;
      border: 1px dashed #999;
    }
    .pos-ticket-72mm .divider {
      border-top: 1px dashed #000;
      margin: 4px 0;
    }
    @media print {
      @page { size: 72mm auto; margin: 0; }
      .no-print { display: none !important; }
      .pos-ticket-72mm { border: none; }
    }
  `],
  template: `
    @if (isDeliveryReceiptEnabled && receipt) {
      <div class="pos-ticket-72mm" data-testid="thermal-ticket-72mm">
        <div class="text-center"><strong>{{ receipt.companyName }}</strong></div>
        <div class="text-center">{{ receipt.facilityName }}</div>
        <div class="divider"></div>
        <div>Comprobante: <strong>{{ receipt.receiptNumber }}</strong></div>
        <div>Fecha: {{ receipt.deliveryDate }}</div>
        <div>Lote: {{ receipt.lotIdentifier || '-' }}</div>
        <div>Parcela: {{ receipt.parcelLot || '-' }}</div>
        <div>Producto: {{ receipt.productLabel }}</div>
        @if (receipt.varietyCode) {
          <div>Variedad: {{ receipt.varietyCode }}</div>
        }
        <div class="divider"></div>
        <div>Bruto: {{ receipt.grossQuantity }} {{ receipt.measureUnitCode }}</div>
        <div>Tara: {{ receipt.tare || 0 }} {{ receipt.measureUnitCode }}</div>
        <div>Humedad: {{ receipt.moisturePercentage || 0 }} %</div>
        <div>Merma: {{ receipt.damagedWeightDeduction || 0 }} {{ receipt.measureUnitCode }}</div>
        <div><strong>NETO: {{ receipt.netQuantity }} {{ receipt.measureUnitCode }}</strong></div>
        <div class="divider"></div>
        <div class="text-center"><small>Verificación QR: {{ qrUrl }}</small></div>
        <div class="mt-2 text-center no-print">
          <button type="button" class="btn btn-sm btn-outline-dark" (click)="printTicket()" i18n="@@ext.receipt.printThermal">
            Imprimir Ticket (7 cm)
          </button>
        </div>
      </div>
    }
  `
})
export class ExtThermalTicketComponent {

  @Input() isDeliveryReceiptEnabled = false;
  @Input() enablePublicDeliveryReceipt = false;
  @Input() receipt: PublicDeliveryReceipt | null = null;

  get qrUrl(): string {
    if (!this.receipt) {
      return '';
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return this.enablePublicDeliveryReceipt
      ? `${origin}/es/public/ext/delivery-receipt/${this.receipt.stockOrderId}`
      : `${origin}/es/my-stock/deliveries/update/${this.receipt.stockOrderId}`;
  }

  printTicket(): void {
    if (typeof window !== 'undefined') {
      document.body.classList.add('ext-printing-thermal-72mm');
      const cleanup = () => {
        document.body.classList.remove('ext-printing-thermal-72mm');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 500);
    }
  }
}
