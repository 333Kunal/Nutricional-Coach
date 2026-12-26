import { Routes } from '@angular/router';

import { PacientesListComponent } from './pages/pacientes-list/pacientes-list.component';
import { PacientesNuevoComponent } from './pages/pacientes-nuevo/pacientes-nuevo.component';
import { PacientesDetalleComponent } from './pages/pacientes-detalle/pacientes-detalle.component';
import { PacientesEditarComponent } from './pages/pacientes-editar/pacientes-editar.component';
import { MedicionesListComponent } from './pages/mediciones-list/mediciones-list.component';
import { MedicionNuevoComponent } from './pages/medicion-nuevo/medicion-nuevo.component';
import { RevisionesListComponent } from './pages/revisiones-list/revisiones-list.component';
import { RevisionesNuevoComponent } from './pages/revisiones-nuevo/revisiones-nuevo.component';
import { RevisionesDetalleComponent } from './pages/revisiones-detalle/revisiones-detalle.component';
import { RecordatoriosListComponent } from './pages/recordatorios-list/recordatorios-list.component';
import { SmartPlanComponent } from './pages/smart-plan/smart-plan.component';

export const routes: Routes = [
  { path: '', redirectTo: '/pacientes', pathMatch: 'full' },
  { path: 'pacientes', title: 'Patients | Nutricional Coach', component: PacientesListComponent },
  { path: 'pacientes/nuevo', title: 'Add patient | Nutricional Coach', component: PacientesNuevoComponent },
  { path: 'pacientes/:id/editar', title: 'Edit patient | Nutricional Coach', component: PacientesEditarComponent },
  { path: 'pacientes/:id', title: 'Patient | Nutricional Coach', component: PacientesDetalleComponent },
  { path: 'pacientes/:id/mediciones', title: 'Measurements | Nutricional Coach', component: MedicionesListComponent },
  { path: 'pacientes/:id/mediciones/nueva', title: 'Add measurement | Nutricional Coach', component: MedicionNuevoComponent },
  { path: 'pacientes/:id/revisiones/nueva', title: 'Write review | Nutricional Coach', component: RevisionesNuevoComponent },
  { path: 'revisiones', title: 'Reviews | Nutricional Coach', component: RevisionesListComponent },
  { path: 'revisiones/nueva', title: 'Write review | Nutricional Coach', component: RevisionesNuevoComponent },
  { path: 'revisiones/:id', title: 'Review | Nutricional Coach', component: RevisionesDetalleComponent },
  { path: 'recordatorios', title: 'Reminders | Nutricional Coach', component: RecordatoriosListComponent },
  { path: 'smart-plan', title: 'Smart Plan | Nutricional Coach', component: SmartPlanComponent },
  // An old or mistyped address opens the patients list instead of an empty page.
  { path: '**', redirectTo: '/pacientes' }
];