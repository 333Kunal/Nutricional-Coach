import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, Subscription, expand } from 'rxjs';

import { FiltroEstadoRecordatorio, RecordatorioDTO } from '../../core/models/recordatorio.dto';
import { PacienteService } from '../../core/services/paciente.service';
import { RecordatorioService } from '../../core/services/recordatorio.service';

/** Reminders shown together under one heading. */
interface Grupo {
  titulo: string;
  recordatorios: RecordatorioDTO[];
}

const POR_PAGINA = 100;

/**
 * Follow-up reminders, grouped by how soon they are due.
 * Reads GET /recordatorios?estado=... and saves notes with PATCH /recordatorios/{id}.
 * The backend marks a reminder as done when a new monthly review is written.
 */
@Component({
  selector: 'app-recordatorios-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './recordatorios-list.component.html',
  styleUrl: './recordatorios-list.component.css'
})
export class RecordatoriosListComponent implements OnInit {
  readonly opcionesFiltro: ReadonlyArray<{ valor: FiltroEstadoRecordatorio; etiqueta: string }> = [
    { valor: 'PENDIENTE', etiqueta: 'To do' },
    { valor: 'COMPLETADO', etiqueta: 'Done' },
    { valor: 'TODOS', etiqueta: 'All' }
  ];
  /** The database keeps at most this many letters in a note. */
  readonly maximoNota = 255;

  filtroEstado: FiltroEstadoRecordatorio = 'PENDIENTE';
  recordatorios: RecordatorioDTO[] = [];
  nombres: Record<string, string> = {};
  estadoNombres: 'cargando' | 'listo' | 'fallo' = 'cargando';
  cargando = false;
  error = '';

  /** The one reminder whose note is open, and the text being typed. */
  editandoId: string | null = null;
  borrador = '';
  guardando = false;
  errorNota = '';
  guardadaId: string | null = null;

  private peticion?: Subscription;
  private readonly destruir = inject(DestroyRef);

  constructor(
    private readonly recordatorioService: RecordatorioService,
    private readonly pacienteService: PacienteService,
    private readonly host: ElementRef<HTMLElement>
  ) {}

  ngOnInit(): void {
    this.cargarNombres();
    this.cargar();
  }

  get grupos(): Grupo[] {
    const porFecha = (a: RecordatorioDTO, b: RecordatorioDTO) =>
      (a.fechaProgramada ?? '').localeCompare(b.fechaProgramada ?? '');

    if (this.filtroEstado !== 'PENDIENTE') {
      const lista = [...this.recordatorios].sort((a, b) => porFecha(b, a));
      return lista.length ? [{ titulo: '', recordatorios: lista }] : [];
    }

    // A removed patient needs no follow-up, so their reminder is not a task.
    const lista = this.recordatorios.filter((r) => !this.eliminado(r)).sort(porFecha);
    const dias = (r: RecordatorioDTO) => this.diasHasta(r) ?? Infinity;
    return [
      { titulo: 'Overdue', recordatorios: lista.filter((r) => dias(r) < 0) },
      { titulo: 'Next 7 days', recordatorios: lista.filter((r) => dias(r) >= 0 && dias(r) <= 7) },
      { titulo: 'Later', recordatorios: lista.filter((r) => dias(r) > 7) }
    ].filter((g) => g.recordatorios.length);
  }

  cambiarFiltro(estado: FiltroEstadoRecordatorio): void {
    this.filtroEstado = estado;
    this.cerrarNota();
    this.guardadaId = null;
    this.cargar();
  }

  cargar(): void {
    // Drop an older, slower answer so it can't replace the filter just chosen.
    this.peticion?.unsubscribe();
    this.cargando = true;
    this.error = '';
    this.peticion = this.recordatorioService
      .listar(this.filtroEstado)
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (recordatorios) => {
          this.recordatorios = recordatorios;
          this.cargando = false;
        },
        error: () => {
          this.recordatorios = [];
          this.error = 'The reminders did not load. Check that the backend is running, then try again.';
          this.cargando = false;
        }
      });
  }

  nombre(r: RecordatorioDTO): string {
    if (this.nombres[r.pacienteId]) {
      return this.nombres[r.pacienteId];
    }
    return this.eliminado(r) ? 'Removed patient' : 'Patient';
  }

  /** The patients list only holds active patients, so a missing one was removed. */
  eliminado(r: RecordatorioDTO): boolean {
    return this.estadoNombres === 'listo' && !this.nombres[r.pacienteId];
  }

  hecho(r: RecordatorioDTO): boolean {
    return r.estado === 'COMPLETADO';
  }

  vencido(r: RecordatorioDTO): boolean {
    return !this.hecho(r) && (this.diasHasta(r) ?? 0) < 0;
  }

  tipo(r: RecordatorioDTO): string {
    return r.tipo === 'REVISION_MENSUAL' ? 'Monthly review' : 'Check-in';
  }

  /** Show the year only when it is not this year. */
  formatoFecha(r: RecordatorioDTO): string {
    return r.fechaProgramada?.startsWith(`${new Date().getFullYear()}-`) ? 'd MMM' : 'd MMM y';
  }

  /** Plain words for the date, such as "In 5 days" or "25 days overdue". */
  cuando(r: RecordatorioDTO): string {
    if (this.hecho(r)) {
      return 'Done';
    }
    const dias = this.diasHasta(r);
    if (dias === null) {
      return '';
    }
    if (dias === 0) {
      return 'Today';
    }
    if (dias === 1) {
      return 'Tomorrow';
    }
    return dias > 0 ? `In ${dias} days` : `${-dias} ${dias === -1 ? 'day' : 'days'} overdue`;
  }

  abrirNota(r: RecordatorioDTO): void {
    this.editandoId = r.id ?? null;
    this.borrador = r.feedbackPaciente ?? '';
    this.errorNota = '';
    this.guardadaId = null;
    setTimeout(() => this.host.nativeElement.querySelector('textarea')?.focus());
  }

  cerrarNota(): void {
    this.editandoId = null;
    this.errorNota = '';
  }

  guardarNota(r: RecordatorioDTO): void {
    if (!r.id || this.guardando) {
      return;
    }
    const id = r.id;
    this.guardando = true;
    this.errorNota = '';
    this.recordatorioService.actualizarFeedback(id, this.borrador.trim()).subscribe({
      next: (actualizado) => {
        this.recordatorios = this.recordatorios.map((x) => (x.id === id ? actualizado : x));
        this.guardando = false;
        this.guardadaId = id;
        this.cerrarNota();
      },
      error: (err: HttpErrorResponse) => {
        this.errorNota =
          err.status === 404
            ? 'Note not saved: this reminder no longer exists.'
            : 'Note not saved. Check that the backend is running, then try again.';
        this.guardando = false;
      }
    });
  }

  /** Reminders only carry a patient id, so fetch the names once. Pages start at 1. */
  private cargarNombres(): void {
    let pagina = 1;
    this.pacienteService
      .listar(pagina, POR_PAGINA)
      .pipe(
        expand((lote) => (lote.length < POR_PAGINA ? EMPTY : this.pacienteService.listar(++pagina, POR_PAGINA))),
        takeUntilDestroyed(this.destruir)
      )
      .subscribe({
        next: (lote) => lote.forEach((p) => (this.nombres[p.id!] = `${p.nombre} ${p.apellidos ?? ''}`.trim())),
        error: () => (this.estadoNombres = 'fallo'),
        complete: () => (this.estadoNombres = 'listo')
      });
  }

  /** Whole days from today to the reminder. Negative means it has passed. */
  private diasHasta(r: RecordatorioDTO): number | null {
    if (!r.fechaProgramada) {
      return null;
    }
    const [a, m, d] = r.fechaProgramada.split('-').map(Number);
    const hoy = new Date();
    return Math.round(
      (Date.UTC(a, m - 1, d) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86_400_000
    );
  }
}
