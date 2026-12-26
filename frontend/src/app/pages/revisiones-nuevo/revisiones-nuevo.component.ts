import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subscription, expand, reduce } from 'rxjs';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { PacienteDTO } from '../../core/models/paciente.dto';
import { RevisionDTO } from '../../core/models/revision.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';
import { RecordatorioService } from '../../core/services/recordatorio.service';
import { RevisionService } from '../../core/services/revision.service';

/** One body composition bar. Widths are percentages of the heavier measurement. */
interface Barra {
  titulo: string;
  pesoKg: number;
  musculo: number;
  grasa: number;
  resto: number;
}

type CampoPlan = 'ajustesDieta' | 'ajustesEntreno' | 'comentariosAjuste';

const POR_PAGINA = 100;

/**
 * Write a monthly review: choose two measurements, see what changed, set the new plan.
 * Saves with POST /pacientes/{id}/revisiones. The backend works out the saved differences,
 * marks the patient's reminder as done and plans the next one.
 */
@Component({
  selector: 'app-revisiones-nuevo',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './revisiones-nuevo.component.html',
  styleUrl: './revisiones-nuevo.component.css'
})
export class RevisionesNuevoComponent implements OnInit {
  readonly hoy = this.fechaLocal();
  /** The database keeps at most this many letters in each box. */
  readonly maximo = 255;
  readonly campos: { id: CampoPlan; etiqueta: string; ayuda: string }[] = [
    { id: 'ajustesDieta', etiqueta: 'Diet', ayuda: 'Calories, protein, meals to change' },
    { id: 'ajustesEntreno', etiqueta: 'Training', ayuda: 'Sessions a week, type, intensity' },
    { id: 'comentariosAjuste', etiqueta: 'Comments', ayuda: 'How the month went' }
  ];

  /** True when the page was opened from a patient, so there is nobody to choose. */
  pacienteFijo = false;
  pacienteId = '';
  nombrePaciente = '';
  pacientes: PacienteDTO[] = [];
  falloPacientes = false;

  fecha = this.hoy;
  antesId = '';
  despuesId = '';
  plan: Record<CampoPlan, string> = { ajustesDieta: '', ajustesEntreno: '', comentariosAjuste: '' };

  /** Newest first. Undefined while loading. */
  mediciones?: MedicionBiometricaDTO[];
  falloMediciones = false;
  ultimaRevision?: RevisionDTO;
  notaPaciente = '';

  enviado = false;
  guardando = false;
  error = '';

  private contexto = new Subscription();
  private readonly destruir = inject(DestroyRef);

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly host: ElementRef<HTMLElement>,
    private readonly revisionService: RevisionService,
    private readonly medicionService: MedicionService,
    private readonly pacienteService: PacienteService,
    private readonly recordatorioService: RecordatorioService
  ) {}

  ngOnInit(): void {
    this.destruir.onDestroy(() => this.contexto.unsubscribe());
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.pacienteFijo = true;
      this.pacienteService.obtenerPorId(id).subscribe({
        next: (p) => (this.nombrePaciente = this.nombre(p)),
        error: () => undefined
      });
      this.elegirPaciente(id);
      this.usarSmartPlan(id);
    } else {
      this.cargarPacientes();
    }
  }

  nombre(p: PacienteDTO): string {
    return `${p.nombre} ${p.apellidos ?? ''}`.trim();
  }

  /** Loads what helps to write this patient's review, and drops the previous patient's. */
  elegirPaciente(id: string): void {
    this.contexto.unsubscribe();
    this.contexto = new Subscription();
    this.pacienteId = id;
    this.mediciones = undefined;
    this.falloMediciones = false;
    this.antesId = '';
    this.despuesId = '';
    this.ultimaRevision = undefined;
    this.notaPaciente = '';
    if (!id) {
      return;
    }

    this.contexto.add(
      this.medicionService.listarPorPaciente(id).subscribe({
        next: (lista) => {
          this.mediciones = [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha));
          if (this.mediciones.length > 1) {
            // The two newest are almost always the ones to compare.
            this.despuesId = this.mediciones[0].id ?? '';
            this.antesId = this.mediciones[1].id ?? '';
          }
        },
        error: () => (this.falloMediciones = true)
      })
    );
    this.contexto.add(
      this.revisionService.listar().subscribe({
        next: (lista) =>
          (this.ultimaRevision = lista
            .filter((r) => r.pacienteId === id)
            .sort((a, b) => (b.fechaRevision ?? '').localeCompare(a.fechaRevision ?? ''))[0]),
        error: () => undefined
      })
    );
    this.contexto.add(
      this.recordatorioService.listarPendientes().subscribe({
        next: (lista) =>
          (this.notaPaciente = lista.find((r) => r.pacienteId === id && r.feedbackPaciente)?.feedbackPaciente ?? ''),
        error: () => undefined
      })
    );
  }

  get antes(): MedicionBiometricaDTO | undefined {
    return this.mediciones?.find((m) => m.id === this.antesId);
  }

  get despues(): MedicionBiometricaDTO | undefined {
    return this.mediciones?.find((m) => m.id === this.despuesId);
  }

  get errorComparacion(): string {
    if (!this.antes && !this.despues) {
      return '';
    }
    if (!this.antes || !this.despues) {
      return 'Choose both measurements, or neither.';
    }
    return this.antes.id === this.despues.id || this.antes.fecha > this.despues.fecha
      ? 'The "Before" measurement must be older than the "After" one.'
      : '';
  }

  get errorFecha(): string {
    if (!this.fecha) {
      return 'Choose the date of the review.';
    }
    return this.fecha > this.hoy ? "The date can't be in the future." : '';
  }

  get planVacio(): boolean {
    return Object.values(this.plan).every((texto) => !texto.trim());
  }

  get barras(): Barra[] {
    const { antes, despues } = this;
    if (!antes || !despues || this.errorComparacion) {
      return [];
    }
    const maximo = Math.max(antes.pesoKg, despues.pesoKg, 1);
    const barra = (titulo: string, m: MedicionBiometricaDTO): Barra => {
      const pct = (kg: number) => (Math.max(0, kg) / maximo) * 100;
      const grasa = (m.pesoKg * m.grasaPct) / 100;
      const musculo = m.masaMuscularKg ?? 0;
      return {
        titulo,
        pesoKg: m.pesoKg,
        musculo: pct(musculo),
        grasa: pct(grasa),
        resto: pct(m.pesoKg - grasa - musculo)
      };
    };
    return [barra('Before', antes), barra('After', despues)];
  }

  /** One sentence on what changed. A value that was not measured twice is left out. */
  get resumen(): string {
    const { antes, despues } = this;
    if (!antes || !despues) {
      return '';
    }
    const texto = (nombre: string, unidad: string, a?: number | null, b?: number | null): string => {
      if (a == null || b == null) {
        return '';
      }
      const d = Math.round((b - a) * 10) / 10;
      return d === 0 ? `${nombre} unchanged` : `${nombre} ${d < 0 ? 'down' : 'up'} ${Math.abs(d)} ${unidad}`;
    };
    const frase = [
      texto('weight', 'kg', antes.pesoKg, despues.pesoKg),
      texto('body fat', 'points', antes.grasaPct, despues.grasaPct),
      texto('muscle', 'kg', antes.masaMuscularKg, despues.masaMuscularKg)
    ]
      .filter(Boolean)
      .join(', ');
    return `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`;
  }

  guardar(): void {
    if (this.guardando) {
      return;
    }
    this.enviado = true;
    this.error = '';
    if (!this.pacienteId || this.errorFecha || this.errorComparacion || this.planVacio) {
      // Wait for the error text to appear, then move to the first box to fix.
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    this.guardando = true;
    const texto = (campo: CampoPlan) => this.plan[campo].trim() || undefined;
    this.revisionService
      .crear(this.pacienteId, {
        pacienteId: this.pacienteId,
        fechaRevision: this.fecha,
        medicionAnteriorId: this.antesId || undefined,
        medicionActualId: this.despuesId || undefined,
        ajustesDieta: texto('ajustesDieta'),
        ajustesEntreno: texto('ajustesEntreno'),
        comentariosAjuste: texto('comentariosAjuste')
      })
      .subscribe({
        next: (creada) => this.router.navigate(['/revisiones', creada.id]),
        error: (err: HttpErrorResponse) => {
          this.error =
            err.status === 400
              ? 'The review was not saved. Check the patient and the two measurements.'
              : 'The review was not saved. Check that the backend is running, then try again.';
          this.guardando = false;
        }
      });
  }

  volver(): void {
    this.router.navigate(this.pacienteFijo ? ['/pacientes', this.pacienteId] : ['/revisiones']);
  }

  /** Coming from Smart Plan, start with its draft. It can still be edited before saving. */
  private usarSmartPlan(id: string): void {
    const borrador = history.state?.smartPlan;
    if (borrador?.patientId === id) {
      this.plan.ajustesDieta = borrador.diet ?? '';
      this.plan.ajustesEntreno = borrador.training ?? '';
    }
  }

  /** The API sends patients in pages, starting at 1. */
  private cargarPacientes(): void {
    let pagina = 1;
    this.pacienteService
      .listar(pagina, POR_PAGINA)
      .pipe(
        expand((lote) => (lote.length < POR_PAGINA ? EMPTY : this.pacienteService.listar(++pagina, POR_PAGINA))),
        reduce((todos, lote) => [...todos, ...lote], [] as PacienteDTO[]),
        takeUntilDestroyed(this.destruir)
      )
      .subscribe({
        next: (lista) => (this.pacientes = lista.sort((a, b) => this.nombre(a).localeCompare(this.nombre(b)))),
        error: () => (this.falloPacientes = true)
      });
  }

  /** Today as yyyy-mm-dd in the user's own time zone. */
  private fechaLocal(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }
}