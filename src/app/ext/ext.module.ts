import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CompanyAdminGuardService } from 'src/app/core/guards/company-admin-guard.service';
import { SystemOrRegionalAdminGuardService } from 'src/app/core/guards/system-or-regional-admin-guard.service';
import { ExtCompanyReportsComponent } from './reports/ext-company-reports.component';
import { ExtReportsStudioComponent } from './reports/ext-reports-studio.component';
import { ExtCompanySettingsComponent } from './settings/ext-company-settings.component';
import { ExtPlotWhispComponent } from './whisp/ext-plot-whisp.component';

const EXT_ROUTES: Routes = [
  {
    path: 'company-reports',
    component: ExtCompanyReportsComponent,
    pathMatch: 'full'
  },
  {
    path: 'company-reports/studio',
    component: ExtReportsStudioComponent,
    canActivate: [SystemOrRegionalAdminGuardService],
    pathMatch: 'full'
  },
  {
    path: 'company/:id/settings',
    component: ExtCompanySettingsComponent,
    canActivate: [CompanyAdminGuardService],
    pathMatch: 'full'
  },
  {
    path: 'whisp/plots/:plotId',
    component: ExtPlotWhispComponent,
    pathMatch: 'full'
  }
];

@NgModule({
  imports: [RouterModule.forChild(EXT_ROUTES)],
  exports: [RouterModule]
})
export class ExtModule {}
