import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { RevisionDTO } from '../../core/models/revision.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';
import { RevisionService } from '../../core/services/revision.service';

/** One line of the before and after table. */
interface Fila {
  etiqueta: string;
  unidad: string;
  antes: number | null;
  despues: number | null;
  cambio: number | null;
}

/** One body composition bar. Widths are percentages of the heavier measurement. */
interface Barra {
  titulo: string;
  fecha: string;
  pesoKg: number;
  musculo: number;
  grasa: number;
  resto: number;
}

/**
 * One monthly review: what changed in the body, the new plan, and the PDF for the patient.
 * Reads GET /revisiones/{id} and downloads GET /revisiones/{id}/pdf.
 */
@Component({
  selector: 'app-revisiones-detalle',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './revisiones-detalle.component.html',
  styleUrl: './revisiones-detalle.component.css'
})
export class RevisionesDetalleComponent implements OnInit {
  revisionId = '';
  revision?: RevisionDTO;
  nombrePaciente = '';
  filas: Fila[] = [];
  barras: Barra[] = [];
  comparacionLista = false;

  cargando = false;
  error = '';
  descargandoPdf = false;
  errorPdf = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly revisionService: RevisionService,
    private readonly pacienteService: PacienteService,
    private readonly medicionService: MedicionService
  ) {}

  ngOnInit(): void {
    this.revisionId = this.route.snapshot.paramMap.get('id') ?? '';
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.revisionService.obtenerPorId(this.revisionId).subscribe({
      next: (revision) => {
        this.revision = revision;
        this.cargando = false;
        this.cargarPaciente(revision);
        this.cargarComparacion(revision);
      },
      error: (err: HttpErrorResponse) => {
        this.error =
          err.status === 404
            ? 'This review was not found.'
            : 'The review did not load. Check that the backend is running, then try again.';
        this.cargando = false;
      }
    });
  }

  get tieneAntesYDespues(): boolean {
    return this.barras.length === 2;
  }

  descargarPdf(): void {
    this.descargandoPdf = true;
    this.errorPdf = '';
    this.revisionService.descargarPdf(this.revisionId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = this.nombreArchivo();
        enlace.click();
        window.URL.revokeObjectURL(url);
        this.descargandoPdf = false;
      },
      error: (err: HttpErrorResponse) => {
        this.errorPdf =
          err.status === 404
            ? 'PDF not downloaded: this review was not found.'
            : 'PDF not downloaded. Check that the backend is running, then try again.';
        this.descargandoPdf = false;
      }
    });
  }

  private cargarPaciente(revision: RevisionDTO): void {
    // The name only adds context. If this call fails, the review still shows.
    this.pacienteService.obtenerPorId(revision.pacienteId).subscribe({
      next: (p) => (this.nombrePaciente = `${p.nombre} ${p.apellidos ?? ''}`.trim()),
      error: () => undefined
    });
  }

  /** Uses the two real measurements when it can, and the saved differences when it can't. */
  private cargarComparacion(revision: RevisionDTO): void {
    if (!revision.medicionAnteriorId || !revision.medicionActualId) {
      this.usarDeltas(revision);
      return;
    }
    this.medicionService.listarPorPaciente(revision.pacienteId).subscribe({
      next: (lista) => {
        const antes = lista.find((m) => m.id === revision.medicionAnteriorId);
        const despues = lista.find((m) => m.id === revision.medicionActualId);
        if (antes && despues) {
          this.comparar(antes, despues);
        } else {
          this.usarDeltas(revision);
        }
      },
      error: () => this.usarDeltas(revision)
    });
  }

  private comparar(antes: MedicionBiometricaDTO, despues: MedicionBiometricaDTO): void {
    const fila = (etiqueta: string, unidad: string, a?: number | null, b?: number | null): Fila => ({
      etiqueta,
      unidad,
      antes: a ?? null,
      despues: b ?? null,
      cambio: a != null && b != null ? this.redondear(b - a) : null
    });
    this.filas = [
      fila('Weight', 'kg', antes.pesoKg, despues.pesoKg),
      fila('Body fat', '%', antes.grasaPct, despues.grasaPct),
      fila('Muscle', 'kg', antes.masaMuscularKg, despues.masaMuscularKg),
      fila('Waist', 'cm', antes.cinturaCm, despues.cinturaCm)
    ].filter((f) => f.antes !== null || f.despues !== null);

    const maximo = Math.max(antes.pesoKg, despues.pesoKg, 1);
    const barra = (titulo: string, m: MedicionBiometricaDTO): Barra => {
      const pct = (kg: number) => (Math.max(0, kg) / maximo) * 100;
      const grasa = (m.pesoKg * m.grasaPct) / 100;
      const musculo = m.masaMuscularKg ?? 0;
      return {
        titulo,
        fecha: m.fecha,
        pesoKg: m.pesoKg,
        musculo: pct(musculo),
        grasa: pct(grasa),
        resto: pct(m.pesoKg - grasa - musculo)
      };
    };
    this.barras = [barra('Before', antes), barra('After', despues)];
    this.comparacionLista = true;
  }

  private usarDeltas(revision: RevisionDTO): void {
    const fila = (etiqueta: string, unidad: string, cambio?: number | null): Fila => ({
      etiqueta,
      unidad,
      antes: null,
      despues: null,
      cambio: cambio == null ? null : this.redondear(cambio)
    });
    this.barras = [];
    this.filas = [
      fila('Weight', 'kg', revision.deltaPeso),
      fila('Body fat', '%', revision.deltaGrasa),
      fila('Muscle', 'kg', revision.deltaMusculo)
    ].filter((f) => f.cambio !== null);
    this.comparacionLista = true;
  }

  /** For example "review-carlos-mendez-2026-11-02.pdf", so it is easy to find later. */
  private nombreArchivo(): string {
    const nombre = this.nombrePaciente
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${['review', nombre, this.revision?.fechaRevision].filter(Boolean).join('-')}.pdf`;
  }

  private redondear(n: number): number {
    return Math.round(n * 10) / 10;
  }
}
