import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectedUserCompanyService } from 'src/app/core/selected-user-company.service';
import { LayoutModule } from 'src/app/layout/layout.module';
import { ExtApiService, ExtCompanySettings } from '../api/ext-api.service';

@Component({
  selector: 'app-ext-reports-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, LayoutModule],
  template: `
    <app-authorised-layout>
      <div class="container py-4">
        <h3 i18n="@@ext.nav.reportsStudio">Estudio BI</h3>
        <p class="text-muted">Gestión de tableros analíticos personalizados por organización (100 % tablas interactivas de ancho completo, sin KPI numéricos).</p>
        @if (settings) {
          <div class="card">
            <div class="card-body">
              <label class="form-label">Slugs de tableros habilitados (separados por coma)</label>
              <input class="form-control mb-3" [(ngModel)]="slugsInput" />
              <button class="btn btn-primary" type="button" (click)="save()">Guardar catálogo BI</button>
              @if (saved) {
                <span class="text-success ms-3">Catálogo actualizado.</span>
              }
            </div>
          </div>
        }
      </div>
    </app-authorised-layout>
  `
})
export class ExtReportsStudioComponent implements OnInit {

  companyId: number | null = null;
  settings: ExtCompanySettings | null = null;
  slugsInput = '';
  saved = false;

  constructor(
    private selectedCompany: SelectedUserCompanyService,
    private extApi: ExtApiService
  ) {}

  ngOnInit(): void {
    this.selectedCompany.selectedCompanyProfile$.subscribe(c => {
      if (!c?.id) return;
      this.companyId = c.id;
      this.extApi.getCompanySettings(c.id).subscribe(res => {
        this.settings = res.data;
        this.slugsInput = (res.data.enabledReportSlugs || []).join(', ');
      });
    });
  }

  save(): void {
    if (!this.companyId || !this.settings) return;
    this.settings.enabledReportSlugs = this.slugsInput.split(',').map(s => s.trim()).filter(Boolean);
    this.extApi.updateCompanySettings(this.companyId, this.settings).subscribe(res => {
      this.settings = res.data;
      this.saved = true;
    });
  }
}
