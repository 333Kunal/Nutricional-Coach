import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule, NgForm, NgModel } from '@angular/forms';

import { PacienteDTO } from '../../core/models/paciente.dto';

/**
 * Patient details form, shared by the "Add patient" and "Edit patient" pages.
 * It only checks the boxes. The page that uses it does the saving.
 */
@Component({
  selector: 'app-paciente-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './paciente-form.component.html',
  styleUrl: './paciente-form.component.css'
})
export class PacienteFormComponent {
  @Input({ required: true }) paciente!: Omit<PacienteDTO, 'id' | 'fechaAlta'>;
  @Input() cargando = false;
  @Input() error = '';
  @Input() submitLabel = 'Save';
  @Input() cancelLabel = 'Cancel';

  @Output() submitted = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  readonly objetivos = [
    'Lose body fat',
    'Build muscle',
    'Body recomposition',
    'Sports performance',
    'Healthier habits'
  ];

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  /** Show an error only after the box was used or Save was pressed. */
  mal(campo: NgModel, form: NgForm): boolean {
    return !!campo.invalid && (!!campo.touched || form.submitted);
  }

  enviar(form: NgForm): void {
    if (this.cargando) {
      return;
    }
    if (form.invalid) {
      // Wait for the error text to appear, then move to the first box to fix.
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLInputElement>('.control.invalid input')?.focus()
      );
      return;
    }
    this.submitted.emit();
  }
}
