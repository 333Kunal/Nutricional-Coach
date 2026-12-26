import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';

/** One table value and how much it changed since the measurement before it. */
interface Celda {
  etiqueta: string;
  valor: number | null;
  unidad: string;
  cambio: number | null;
}

/** One table row, with everything the screen needs already worked out. */
interface Fila {
  id: string;
  fecha: string;
  barra: { musculo: number; grasa: number; resto: number };
  celdas: Celda[];
}

/**
 * All body measurements of one patient, newest first.
 * Reads GET /api/v1/pacientes/{id}/mediciones.
 */
@Component({
  selector: 'app-mediciones-list',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './mediciones-list.component.html',
  styleUrl: './mediciones-list.component.css'
})
export class MedicionesListComponent implements OnInit {
  pacienteId = '';
  nombrePaciente = '';
  mediciones: MedicionBiometricaDTO[] = [];
  filas: Fila[] = [];
  resumen = '';
  readonly abs = Math.abs;
  cargando = false;
  error = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly medicionService: MedicionService,
    private readonly pacienteService: PacienteService
  ) {}

  ngOnInit(): void {
    this.pacienteId = this.route.snapshot.paramMap.get('id') ?? '';
    // The name only adds context. If this call fails, the list still works.
    this.pacienteService.obtenerPorId(this.pacienteId).subscribe({
      next: (p) => (this.nombrePaciente = `${p.nombre} ${p.apellidos}`),
      error: () => undefined
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.medicionService.listarPorPaciente(this.pacienteId).subscribe({
      next: (lista) => {
        this.mediciones = [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha));
        this.filas = this.crearFilas();
        this.resumen = this.crearResumen();
        this.cargando = false;
      },
      error: () => {
        this.error = 'The measurements did not load. Check that the backend is running, then try again.';
        this.cargando = false;
      }
    });
  }

  irNuevo(): void {
    this.router.navigate(['/pacientes', this.pacienteId, 'mediciones', 'nueva']);
  }

  volver(): void {
    this.router.navigate(['/pacientes', this.pacienteId]);
  }

  private crearFilas(): Fila[] {
    // Every bar uses the heaviest weight as 100%, so bar lengths can be compared.
    const maximo = Math.max(...this.mediciones.map((m) => m.pesoKg), 1);
    const pct = (kg: number) => (Math.max(0, kg) / maximo) * 100;

    return this.mediciones.map((m, i) => {
      const previa = this.mediciones[i + 1];
      const grasa = (m.pesoKg * m.grasaPct) / 100;
      const musculo = m.masaMuscularKg ?? 0;
      return {
        id: m.id ?? `${m.fecha}-${i}`,
        fecha: m.fecha,
        barra: { musculo: pct(musculo), grasa: pct(grasa), resto: pct(m.pesoKg - grasa - musculo) },
        celdas: [
          this.celda('Weight', 'kg', m.pesoKg, previa?.pesoKg),
          this.celda('Body fat', '%', m.grasaPct, previa?.grasaPct),
          this.celda('Muscle', 'kg', m.masaMuscularKg, previa?.masaMuscularKg),
          this.celda('Waist', 'cm', m.cinturaCm, previa?.cinturaCm)
        ]
      };
    });
  }

  private celda(etiqueta: string, unidad: string, valor?: number | null, previo?: number | null): Celda {
    const hayCambio = valor != null && previo != null;
    return { etiqueta, unidad, valor: valor ?? null, cambio: hayCambio ? this.redondear(valor - previo) : null };
  }

  /** One sentence comparing the newest measurement with the oldest. */
  private crearResumen(): string {
    if (this.mediciones.length < 2) {
      return '';
    }
    const nueva = this.mediciones[0];
    const vieja = this.mediciones[this.mediciones.length - 1];
    const peso = this.redondear(nueva.pesoKg - vieja.pesoKg);
    const grasa = this.redondear(nueva.grasaPct - vieja.grasaPct);
    const textoPeso = peso === 0 ? 'the same weight' : `${Math.abs(peso)} kg ${peso < 0 ? 'lighter' : 'heavier'}`;
    const textoGrasa =
      grasa === 0 ? 'the same body fat' : `body fat ${grasa < 0 ? 'down' : 'up'} ${Math.abs(grasa)} points`;
    return `${textoPeso}, ${textoGrasa}`;
  }

  private redondear(n: number): number {
    return Math.round(n * 10) / 10;
  }
}
