import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface ExtCompanySettings {
  enableDeliveryReceipt: boolean;
  enablePublicDeliveryReceipt: boolean;
  enableQuotaBalance: boolean;
  quotaAlertThresholdPercent: number;
  estimateToOrderUnitFactor: number;
  qualityDeductionStrategy: 'WET_BEAN' | 'DRY_GRAIN' | 'NONE';
  parcelLotFreeText: boolean;
  lockDeliveryDateToToday: boolean;
  receiptPrefix: string;
  customBiDashboards: boolean;
  enabledReportSlugs: string[];
  additionalProperties?: Record<string, unknown>;
}

export interface ExtQuotaBalance {
  plotId: number;
  parcelLot: string;
  year: number;
  quotaEnabled: boolean;
  maxAllowedQuantity: number;
  deliveredQuantity: number;
  requestedQuantity: number;
  remainingBalance: number;
  projectedUsedPercent: number;
  alertThresholdPercent: number;
  nearLimit: boolean;
  exceeded: boolean;
}

export interface ExtStockOrderRequest {
  stockOrder: Record<string, unknown>;
  plotId?: number | null;
  parcelLot?: string | null;
  moisturePercentage?: number | null;
  varietyCode?: string | null;
}

export interface ExtStockOrderResponse {
  id: number;
  stockOrder: Record<string, unknown>;
  plotId?: number;
  parcelLot?: string;
  moisturePercentage?: number;
  varietyCode?: string;
  receiptNumber?: string;
  quotaYear?: number;
  canceled: boolean;
  canceledAt?: string;
  cancellationReason?: string;
  quotaStatus?: ExtQuotaBalance;
}

export interface PublicDeliveryReceipt {
  stockOrderId: number;
  receiptNumber: string;
  companyName: string;
  facilityName: string;
  lotIdentifier: string;
  productLabel: string;
  measureUnitCode: string;
  parcelLot: string;
  producerInitials: string;
  varietyCode: string;
  deliveryDate: string;
  grossQuantity: number;
  tare: number;
  moisturePercentage: number;
  damagedWeightDeduction: number;
  netQuantity: number;
  organic: boolean;
}

export interface ExtWhispAnalysis {
  id?: number;
  plotId: number;
  plotName?: string;
  areaHectares?: number;
  geometryType?: string;
  ringCoordinates?: number[][];
  status: string;
  riskLevel: string;
  cutoffDate?: string;
  rawPayload?: string;
  analyzedAt?: string;
}

export interface BiDashboardItem {
  slug: string;
  title: string;
  supersetDashboardId: string;
}

export interface BiGuestTokenResponse {
  token: string;
  supersetDomain: string;
  dashboardId: string;
}

interface ApiEnvelope<T> {
  status: string;
  data: T;
  errorMessage?: string;
}

@Injectable({ providedIn: 'root' })
export class ExtApiService {

  private readonly base = environment.basePath || '';

  constructor(private http: HttpClient) {}

  getCompanySettings(companyId: number): Observable<ApiEnvelope<ExtCompanySettings>> {
    return this.http.get<ApiEnvelope<ExtCompanySettings>>(`${this.base}/api/ext/company/${companyId}/settings`);
  }

  updateCompanySettings(companyId: number, payload: ExtCompanySettings): Observable<ApiEnvelope<ExtCompanySettings>> {
    return this.http.put<ApiEnvelope<ExtCompanySettings>>(`${this.base}/api/ext/company/${companyId}/settings`, payload);
  }

  getQuotaBalance(companyId: number, plotId: number, year: number, requestedQuantity = 0, excludeStockOrderId?: number): Observable<ApiEnvelope<ExtQuotaBalance>> {
    let params = new HttpParams()
      .set('companyId', String(companyId))
      .set('plotId', String(plotId))
      .set('year', String(year))
      .set('requestedQuantity', String(requestedQuantity));
    if (excludeStockOrderId != null) {
      params = params.set('excludeStockOrderId', String(excludeStockOrderId));
    }
    return this.http.get<ApiEnvelope<ExtQuotaBalance>>(`${this.base}/api/ext/stock-order/quota-balance`, { params });
  }

  saveExtStockOrder(payload: ExtStockOrderRequest): Observable<ApiEnvelope<ExtStockOrderResponse>> {
    return this.http.put<ApiEnvelope<ExtStockOrderResponse>>(`${this.base}/api/ext/stock-order`, payload);
  }

  getExtStockOrder(id: number): Observable<ApiEnvelope<ExtStockOrderResponse>> {
    return this.http.get<ApiEnvelope<ExtStockOrderResponse>>(`${this.base}/api/ext/stock-order/${id}`);
  }

  cancelStockOrder(id: number, reason: string): Observable<ApiEnvelope<ExtStockOrderResponse>> {
    return this.http.post<ApiEnvelope<ExtStockOrderResponse>>(`${this.base}/api/ext/stock-order/${id}/cancel`, { reason });
  }

  getPublicDeliveryReceipt(id: number): Observable<ApiEnvelope<PublicDeliveryReceipt>> {
    return this.http.get<ApiEnvelope<PublicDeliveryReceipt>>(`${this.base}/api/public/ext/delivery-receipt/${id}`);
  }

  getPlotWhispAnalysis(plotId: number): Observable<ApiEnvelope<ExtWhispAnalysis>> {
    return this.http.get<ApiEnvelope<ExtWhispAnalysis>>(`${this.base}/api/ext/whisp/plots/${plotId}/analysis`);
  }

  runPlotWhispAnalysis(plotId: number): Observable<ApiEnvelope<ExtWhispAnalysis>> {
    return this.http.post<ApiEnvelope<ExtWhispAnalysis>>(`${this.base}/api/ext/whisp/plots/${plotId}/analysis`, {});
  }

  listBiDashboards(companyId: number): Observable<{ dashboards: BiDashboardItem[] }> {
    const params = new HttpParams().set('companyId', String(companyId));
    return this.http.get<{ dashboards: BiDashboardItem[] }>(`${this.base}/api/bi/dashboards`, { params });
  }

  fetchBiGuestToken(companyId: number, slug: string): Observable<BiGuestTokenResponse> {
    const headers = new HttpHeaders({ 'Cache-Control': 'no-store' });
    return this.http.post<BiGuestTokenResponse>(`${this.base}/api/bi/guest-token`, { companyId, slug }, { headers });
  }
}
