import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LayoutModule } from 'src/app/layout/layout.module';
import { ExtApiService, ExtWhispAnalysis } from '../api/ext-api.service';

@Component({
  selector: 'app-ext-plot-whisp',
  standalone: true,
  imports: [CommonModule, LayoutModule],
  template: `
    <app-authorised-layout>
      <div class="container py-4">
        <h3 class="mb-3" i18n="@@ext.whisp.title">Análisis Satelital EUDR (Whisp / Corte 31-12-2020)</h3>
        <button class="btn btn-outline-primary mb-3" type="button" (click)="runAnalysis()">
          Ejecutar verificación geoespacial Whisp
        </button>
        @if (errorMessage) {
          <div class="alert alert-danger">{{ errorMessage }}</div>
        }
        @if (analysis) {
          <div class="card card-body">
            <div><strong>Parcela:</strong> {{ analysis.plotName }} (#{{ analysis.plotId }})</div>
            <div><strong>Área:</strong> {{ analysis.areaHectares }} ha ({{ analysis.geometryType }})</div>
            <div><strong>Estado EUDR:</strong> {{ analysis.status }} — Riesgo: <strong>{{ analysis.riskLevel }}</strong></div>
            <div><strong>Fecha de corte:</strong> {{ analysis.cutoffDate }}</div>
            <div><strong>Analizado:</strong> {{ analysis.analyzedAt }}</div>
          </div>
        }
      </div>
    </app-authorised-layout>
  `
})
export class ExtPlotWhispComponent implements OnInit {

  plotId = 0;
  analysis: ExtWhispAnalysis | null = null;
  errorMessage: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private extApi: ExtApiService
  ) {}

  ngOnInit(): void {
    this.plotId = Number(this.route.snapshot.paramMap.get('plotId'));
    if (this.plotId) {
      this.extApi.getPlotWhispAnalysis(this.plotId).subscribe({
        next: res => { this.analysis = res.data; },
        error: () => {}
      });
    }
  }

  runAnalysis(): void {
    if (!this.plotId) return;
    this.errorMessage = null;
    this.extApi.runPlotWhispAnalysis(this.plotId).subscribe({
      next: res => { this.analysis = res.data; },
      error: err => {
        this.errorMessage = err?.error?.errorMessage || 'Error al validar geometría WGS84 de la parcela.';
      }
    });
  }
}
