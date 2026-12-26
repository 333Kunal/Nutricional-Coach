import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { Router } from '@angular/router';

import { PacienteDTO } from '../../core/models/paciente.dto';
import { PacienteService } from '../../core/services/paciente.service';
import { PacienteFormComponent } from '../paciente-form/paciente-form.component';

/**
 * Add a patient. Saves with POST /api/v1/pacientes.
 */
@Component({
  selector: 'app-pacientes-nuevo',
  standalone: true,
  imports: [CommonModule, PacienteFormComponent],
  templateUrl: './pacientes-nuevo.component.html',
  styleUrl: './pacientes-nuevo.component.css'
})
export class PacientesNuevoComponent {
  paciente = this.pacienteVacio();
  cargando = false;
  error = '';
  pacienteCreado?: PacienteDTO;

  constructor(
    private readonly pacienteService: PacienteService,
    private readonly router: Router
  ) {}

  guardar(): void {
    this.cargando = true;
    this.error = '';

    this.pacienteService.crear(this.paciente).subscribe({
      next: (creado) => {
        this.pacienteCreado = creado;
        this.cargando = false;
      },
      error: (err: HttpErrorResponse) => {
        this.error =
          err.status === 400
            ? 'The patient was not saved. Check the first name and email.'
            : 'The patient was not saved. Check that the backend is running, then try again.';
        this.cargando = false;
      }
    });
  }

  irPrimeraMedicion(): void {
    this.router.navigate(['/pacientes', this.pacienteCreado?.id, 'mediciones', 'nueva']);
  }

  irPaciente(): void {
    this.router.navigate(['/pacientes', this.pacienteCreado?.id]);
  }

  anadirOtro(): void {
    this.paciente = this.pacienteVacio();
    this.pacienteCreado = undefined;
  }

  irListado(): void {
    this.router.navigate(['/pacientes']);
  }

  private pacienteVacio(): Omit<PacienteDTO, 'id' | 'fechaAlta'> {
    return { nombre: '', apellidos: '', email: '', telefono: '', objetivo: '' };
  }
}
