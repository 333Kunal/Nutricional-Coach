import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit } from '@angular/core';
import { FormsModule, NgForm, NgModel } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';

/** What the form holds while typing. Empty number boxes are null, not 0. */
interface MedicionForm {
  fecha: string;
  pesoKg: number | null;
  grasaPct: number | null;
  masaMuscularKg: number | null;
  cinturaCm: number | null;
}

/** One body composition bar, in kilograms. */
interface Composicion {
  titulo: string;
  peso: number;
  musculo: number | null;
  grasa: number;
  resto: number;
}

/**
 * Add a body measurement for one patient.
 * Saves with POST /api/v1/pacientes/{id}/mediciones.
 */
@Component({
  selector: 'app-medicion-nuevo',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './medicion-nuevo.component.html',
  styleUrl: './medicion-nuevo.component.css'
})
export class MedicionNuevoComponent implements OnInit {
  readonly hoy = this.fechaLocal();
  readonly pacienteId: string;

  medicion: MedicionForm = this.formularioVacio();
  anterior?: MedicionBiometricaDTO;
  nombrePaciente = '';

  cargando = false;
  error = '';
  medicionCreada?: MedicionBiometricaDTO;

  constructor(
    route: ActivatedRoute,
    private readonly router: Router,
    private readonly medicionService: MedicionService,
    private readonly pacienteService: PacienteService,
    private readonly host: ElementRef<HTMLElement>
  ) {
    this.pacienteId = route.snapshot.paramMap.get('id') ?? '';
  }

  ngOnInit(): void {
    // Both calls only add context. If one fails, the form still works.
    this.pacienteService.obtenerPorId(this.pacienteId).subscribe({
      next: (p) => (this.nombrePaciente = `${p.nombre} ${p.apellidos}`),
      error: () => undefined
    });
    this.medicionService.listarPorPaciente(this.pacienteId).subscribe({
      next: (lista) => (this.anterior = this.masReciente(lista)),
      error: () => undefined
    });
  }

  get fechaFutura(): boolean {
    return this.medicion.fecha > this.hoy;
  }

  /** Fat and muscle together can never weigh more than the whole body. */
  get sumaImposible(): boolean {
    const { pesoKg, grasaPct, masaMuscularKg } = this.medicion;
    if (!pesoKg || grasaPct === null || masaMuscularKg === null) {
      return false;
    }
    return (pesoKg * grasaPct) / 100 + masaMuscularKg > pesoKg;
  }

  get barraActual(): Composicion | null {
    const { pesoKg, grasaPct, masaMuscularKg } = this.medicion;
    if (!pesoKg || pesoKg < 0 || grasaPct === null || grasaPct < 0 || grasaPct > 100 || this.sumaImposible) {
      return null;
    }
    return this.componer('This measurement', pesoKg, grasaPct, masaMuscularKg);
  }

  get barraAnterior(): Composicion | null {
    const a = this.anterior;
    return a && a.pesoKg > 0
      ? this.componer('Last measurement', a.pesoKg, a.grasaPct, a.masaMuscularKg ?? null)
      : null;
  }

  /** Both bars share one scale, so a longer bar really means a heavier body. */
  ancho(kg: number): number {
    const maximo = Math.max(this.barraActual?.peso ?? 0, this.barraAnterior?.peso ?? 0);
    return maximo ? (kg / maximo) * 100 : 0;
  }

  get cambioPeso(): string {
    if (!this.barraActual || !this.barraAnterior) {
      return '';
    }
    const cambio = Math.round((this.barraActual.peso - this.barraAnterior.peso) * 10) / 10;
    if (cambio === 0) {
      return 'Weight is the same as last time.';
    }
    return `${Math.abs(cambio)} kg ${cambio < 0 ? 'lighter' : 'heavier'} than last time.`;
  }

  /** Show an error only after the box was used or Save was pressed. */
  mal(campo: NgModel, form: NgForm): boolean {
    return !!campo.invalid && (!!campo.touched || form.submitted);
  }

  guardar(form: NgForm): void {
    if (this.cargando) {
      return;
    }
    if (form.invalid || this.sumaImposible || this.fechaFutura) {
      // Wait for the error text to appear, then move to the first box to fix.
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLInputElement>('.control.invalid input')?.focus()
      );
      return;
    }

    this.cargando = true;
    this.error = '';
    const m = this.medicion;

    this.medicionService
      .registrar(this.pacienteId, {
        fecha: m.fecha,
        pesoKg: m.pesoKg!,
        grasaPct: m.grasaPct!,
        masaMuscularKg: m.masaMuscularKg ?? undefined,
        cinturaCm: m.cinturaCm ?? undefined
      })
      .subscribe({
        next: (creada) => {
          this.medicionCreada = creada;
          this.cargando = false;
        },
        error: () => {
          this.error = 'The measurement was not saved. Check that the backend is running, then try again.';
          this.cargando = false;
        }
      });
  }

  volver(): void {
    this.router.navigate(['/pacientes', this.pacienteId, 'mediciones']);
  }

  private componer(titulo: string, peso: number, grasaPct: number, musculo: number | null): Composicion {
    const grasa = (peso * grasaPct) / 100;
    return { titulo, peso, musculo, grasa, resto: Math.max(0, peso - grasa - (musculo ?? 0)) };
  }

  private masReciente(lista: MedicionBiometricaDTO[]): MedicionBiometricaDTO | undefined {
    return [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  }

  private formularioVacio(): MedicionForm {
    return { fecha: this.hoy, pesoKg: null, grasaPct: null, masaMuscularKg: null, cinturaCm: null };
  }

  /** Today as yyyy-mm-dd in the user's own time zone. */
  private fechaLocal(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }
}
