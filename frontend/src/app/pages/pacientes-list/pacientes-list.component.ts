import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, expand, from, map, mergeMap, reduce } from 'rxjs';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { PacienteDTO } from '../../core/models/paciente.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';
import { RecordatorioService } from '../../core/services/recordatorio.service';

/** Latest measurement of one patient, ready for the bar. Widths are percentages. */
interface Cuerpo {
  fecha: string;
  pesoKg: number;
  grasaPct: number;
  musculo: number;
  grasa: number;
  resto: number;
}

/** How many patients to ask the API for at a time. */
const POR_PAGINA = 100;

/**
 * All active patients, with their latest body composition and next review date.
 * Reads GET /pacientes, GET /recordatorios and GET /pacientes/{id}/mediciones.
 */
@Component({
  selector: 'app-pacientes-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './pacientes-list.component.html',
  styleUrl: './pacientes-list.component.css'
})
export class PacientesListComponent implements OnInit {
  pacientes: PacienteDTO[] = [];
  terminoBusqueda = '';
  soloVencidos = false;
  cargando = false;
  error = '';

  /** By patient id. A missing key means "still loading"; null means "none". */
  cuerpos: Record<string, Cuerpo | null> = {};
  /** By patient id: date of the earliest pending reminder. */
  proximas: Record<string, string> = {};
  recordatorios: 'cargando' | 'listo' | 'fallo' = 'cargando';

  private readonly hoy = this.fechaLocal();
  private readonly destruir = inject(DestroyRef);

  constructor(
    private readonly pacienteService: PacienteService,
    private readonly medicionService: MedicionService,
    private readonly recordatorioService: RecordatorioService
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';

    // The API sends patients in pages, starting at 1. Keep asking until a page is not full.
    let pagina = 1;
    this.pacienteService
      .listar(pagina, POR_PAGINA)
      .pipe(
        expand((lote) => (lote.length < POR_PAGINA ? EMPTY : this.pacienteService.listar(++pagina, POR_PAGINA))),
        reduce((todos, lote) => [...todos, ...lote], [] as PacienteDTO[]),
        takeUntilDestroyed(this.destruir)
      )
      .subscribe({
        next: (pacientes) => {
          this.pacientes = pacientes.sort((a, b) => this.nombre(a).localeCompare(this.nombre(b)));
          this.cargando = false;
          if (pacientes.length) {
            this.cargarRecordatorios();
            this.cargarCuerpos();
          }
        },
        error: () => {
          this.error = 'The patients did not load. Check that the backend is running, then try again.';
          this.cargando = false;
        }
      });
  }

  get pacientesFiltrados(): PacienteDTO[] {
    const consulta = this.normalizarTexto(this.terminoBusqueda);
    return this.pacientes.filter(
      (p) =>
        (!this.soloVencidos || this.vencido(p)) &&
        (this.normalizarTexto(this.nombre(p)).includes(consulta) ||
          this.normalizarTexto(p.email).includes(consulta))
    );
  }

  get totalVencidos(): number {
    return this.pacientes.filter((p) => this.vencido(p)).length;
  }

  nombre(p: PacienteDTO): string {
    return `${p.nombre} ${p.apellidos ?? ''}`.trim();
  }

  vencido(p: PacienteDTO): boolean {
    const fecha = this.proximas[p.id!];
    return !!fecha && fecha < this.hoy;
  }

  limpiarFiltros(): void {
    this.terminoBusqueda = '';
    this.soloVencidos = false;
  }

  private cargarRecordatorios(): void {
    this.recordatorios = 'cargando';
    this.recordatorioService
      .listarPendientes()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (lista) => {
          this.proximas = {};
          for (const { pacienteId, fechaProgramada } of lista) {
            if (!pacienteId || !fechaProgramada) {
              continue;
            }
            const actual = this.proximas[pacienteId];
            if (!actual || fechaProgramada < actual) {
              this.proximas[pacienteId] = fechaProgramada;
            }
          }
          this.recordatorios = 'listo';
        },
        error: () => (this.recordatorios = 'fallo')
      });
  }

  /** One small call per patient, four at a time, so the names never wait for the bars. */
  private cargarCuerpos(): void {
    this.cuerpos = {};
    from(this.pacientes)
      .pipe(
        mergeMap(
          (p) =>
            this.medicionService.listarPorPaciente(p.id!).pipe(
              map((lista) => ({ id: p.id!, cuerpo: this.crearCuerpo(lista) })),
              catchError(() => EMPTY)
            ),
          4
        ),
        takeUntilDestroyed(this.destruir)
      )
      .subscribe(({ id, cuerpo }) => (this.cuerpos[id] = cuerpo));
  }

  private crearCuerpo(lista: MedicionBiometricaDTO[]): Cuerpo | null {
    const m = [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (!m || m.pesoKg <= 0) {
      return null;
    }
    const musculo = ((m.masaMuscularKg ?? 0) / m.pesoKg) * 100;
    return {
      fecha: m.fecha,
      pesoKg: m.pesoKg,
      grasaPct: m.grasaPct,
      musculo,
      grasa: m.grasaPct,
      resto: Math.max(0, 100 - m.grasaPct - musculo)
    };
  }

  /** Lower case and without accents, so "garcia" finds "García". */
  private normalizarTexto(valor?: string): string {
    return (valor ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  /** Today as yyyy-mm-dd in the user's own time zone. */
  private fechaLocal(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }
}
