import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Chart } from 'chart.js';

import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { PacienteDTO } from '../../core/models/paciente.dto';
import { RecordatorioDTO } from '../../core/models/recordatorio.dto';
import { RevisionDTO } from '../../core/models/revision.dto';
import { MedicionService } from '../../core/services/medicion.service';
import { PacienteService } from '../../core/services/paciente.service';
import { RecordatorioService } from '../../core/services/recordatorio.service';
import { RevisionService } from '../../core/services/revision.service';

type Metrica = 'pesoKg' | 'grasaPct' | 'masaMuscularKg';

/** One coloured part of the body composition bar. */
interface Parte {
  clase: 'muscle' | 'fat' | 'rest';
  nombre: string;
  kg: number;
  pct: number;
}

/**
 * Patient profile: latest body composition, progress chart, next reminder and last review.
 * Each part loads on its own, so one slow or failed call never blocks the others.
 */
@Component({
  selector: 'app-pacientes-detalle',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './pacientes-detalle.component.html',
  styleUrl: './pacientes-detalle.component.css'
})
export class PacientesDetalleComponent implements OnInit, OnDestroy {
  readonly metricas: { id: Metrica; nombre: string; unidad: string }[] = [
    { id: 'pesoKg', nombre: 'Weight', unidad: 'kg' },
    { id: 'grasaPct', nombre: 'Body fat', unidad: '%' },
    { id: 'masaMuscularKg', nombre: 'Muscle', unidad: 'kg' }
  ];

  pacienteId = '';
  paciente?: PacienteDTO;
  cargando = false;
  error = '';

  /** Oldest first. Undefined while loading. */
  mediciones?: MedicionBiometricaDTO[];
  partes: Parte[] = [];
  cambios = '';
  recordatorio?: RecordatorioDTO;
  revision?: RevisionDTO;
  fallos = { mediciones: false, recordatorio: false, revision: false };

  metrica = this.metricas[0];

  eliminando = false;
  errorEliminar = '';

  @ViewChild('dialogo') private dialogo?: ElementRef<HTMLDialogElement>;

  private lienzo?: HTMLCanvasElement;
  private grafico?: Chart;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly pacienteService: PacienteService,
    private readonly medicionService: MedicionService,
    private readonly recordatorioService: RecordatorioService,
    private readonly revisionService: RevisionService
  ) {}

  /** Angular calls this when the chart canvas appears on, or leaves, the page. */
  @ViewChild('lienzo') set canvas(ref: ElementRef<HTMLCanvasElement> | undefined) {
    if (ref?.nativeElement === this.lienzo) {
      return;
    }
    this.lienzo = ref?.nativeElement;
    void this.dibujar();
  }

  ngOnInit(): void {
    this.pacienteId = this.route.snapshot.paramMap.get('id') ?? '';
    this.cargar();
  }

  ngOnDestroy(): void {
    this.lienzo = undefined;
    this.grafico?.destroy();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.pacienteService.obtenerPorId(this.pacienteId).subscribe({
      next: (paciente) => {
        this.paciente = paciente;
        this.cargando = false;
        this.cargarMediciones();
        this.cargarRecordatorio();
        this.cargarRevision();
      },
      error: (err: HttpErrorResponse) => {
        this.error =
          err.status === 404
            ? 'This patient was not found. They may have been removed.'
            : 'The patient did not load. Check that the backend is running, then try again.';
        this.cargando = false;
      }
    });
  }

  get ultima(): MedicionBiometricaDTO | undefined {
    return this.mediciones?.[this.mediciones.length - 1];
  }

  get recordatorioVencido(): boolean {
    return !!this.recordatorio?.fechaProgramada && this.recordatorio.fechaProgramada < this.hoy();
  }

  /** Measurements that have a value for the metric shown in the chart. */
  get puntos(): MedicionBiometricaDTO[] {
    return (this.mediciones ?? []).filter((m) => m[this.metrica.id] != null);
  }

  elegir(metrica: (typeof this.metricas)[number]): void {
    this.metrica = metrica;
    void this.dibujar();
  }

  confirmarEliminar(): void {
    this.errorEliminar = '';
    this.dialogo?.nativeElement.showModal();
  }

  cerrarDialogo(): void {
    this.dialogo?.nativeElement.close();
  }

  eliminar(): void {
    this.eliminando = true;
    this.errorEliminar = '';
    this.pacienteService.eliminar(this.pacienteId).subscribe({
      next: () => {
        this.eliminando = false;
        this.router.navigate(['/pacientes']);
      },
      error: (err: HttpErrorResponse) => {
        this.errorEliminar =
          err.status === 404
            ? 'This patient was not found. They may already be removed.'
            : 'The patient was not removed. Check that the backend is running, then try again.';
        this.eliminando = false;
      }
    });
  }

  private cargarMediciones(): void {
    this.medicionService.listarPorPaciente(this.pacienteId).subscribe({
      next: (lista) => {
        this.mediciones = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha));
        this.partes = this.crearPartes();
        this.cambios = this.crearCambios();
      },
      error: () => (this.fallos.mediciones = true)
    });
  }

  /** The API returns reminders for everyone, so keep this patient's earliest one. */
  private cargarRecordatorio(): void {
    this.recordatorioService.listarPendientes().subscribe({
      next: (lista) =>
        (this.recordatorio = lista
          .filter((r) => r.pacienteId === this.pacienteId)
          .sort((a, b) => (a.fechaProgramada ?? '').localeCompare(b.fechaProgramada ?? ''))[0]),
      error: () => (this.fallos.recordatorio = true)
    });
  }

  private cargarRevision(): void {
    this.revisionService.listar().subscribe({
      next: (lista) =>
        (this.revision = lista
          .filter((r) => r.pacienteId === this.pacienteId)
          .sort((a, b) => (b.fechaRevision ?? '').localeCompare(a.fechaRevision ?? ''))[0]),
      error: () => (this.fallos.revision = true)
    });
  }

  private crearPartes(): Parte[] {
    const m = this.ultima;
    if (!m || m.pesoKg <= 0) {
      return [];
    }
    const grasa = (m.pesoKg * m.grasaPct) / 100;
    const musculo = m.masaMuscularKg ?? 0;
    const resto = Math.max(0, m.pesoKg - grasa - musculo);
    const parte = (clase: Parte['clase'], nombre: string, kg: number): Parte => ({
      clase,
      nombre,
      kg,
      pct: (kg / m.pesoKg) * 100
    });
    return [
      ...(musculo ? [parte('muscle', 'Muscle', musculo)] : []),
      parte('fat', 'Fat', grasa),
      parte('rest', 'Everything else', resto)
    ];
  }

  /** One sentence comparing the last two measurements. */
  private crearCambios(): string {
    const lista = this.mediciones ?? [];
    if (lista.length < 2) {
      return '';
    }
    const [previa, ultima] = lista.slice(-2);
    const texto = (nombre: string, unidad: string, a?: number | null, b?: number | null): string => {
      if (a == null || b == null) {
        return '';
      }
      const d = Math.round((b - a) * 10) / 10;
      return d === 0 ? `${nombre} unchanged` : `${nombre} ${d < 0 ? 'down' : 'up'} ${Math.abs(d)} ${unidad}`;
    };
    const frase = [
      texto('weight', 'kg', previa.pesoKg, ultima.pesoKg),
      texto('body fat', 'points', previa.grasaPct, ultima.grasaPct),
      texto('muscle', 'kg', previa.masaMuscularKg, ultima.masaMuscularKg)
    ]
      .filter(Boolean)
      .join(', ');
    return `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`;
  }

  private async dibujar(): Promise<void> {
    // Loaded only when a chart is needed, so the other pages stay fast.
    const { Chart, LinearScale, LineController, LineElement, PointElement, Tooltip } = await import('chart.js');
    this.grafico?.destroy();
    this.grafico = undefined;
    if (!this.lienzo) {
      return;
    }
    Chart.register(LinearScale, LineController, LineElement, PointElement, Tooltip);

    const estilo = getComputedStyle(this.lienzo);
    const color = (nombre: string) => estilo.getPropertyValue(nombre).trim();
    const linea = color(this.metrica.id === 'grasaPct' ? '--turmeric' : '--beet');
    const fecha = (ms: number) =>
      new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });
    const datos = this.puntos.map((m) => ({
      x: new Date(`${m.fecha}T00:00`).getTime(),
      y: m[this.metrica.id] as number
    }));
    const paso = Math.ceil(datos.length / 6);
    const fuente = { family: estilo.fontFamily, size: 14 };
    const { unidad } = this.metrica;

    this.grafico = new Chart(this.lienzo, {
      type: 'line',
      data: {
        datasets: [
          { data: datos, borderColor: linea, backgroundColor: linea, borderWidth: 3, pointRadius: 5, pointHoverRadius: 7 }
        ]
      },
      options: {
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        layout: { padding: { top: 8, right: 28 } },
        scales: {
          x: {
            type: 'linear',
            grid: { display: false },
            border: { color: color('--control-line') },
            // Show real measurement dates, at most about six of them.
            afterBuildTicks: (eje) => {
              eje.ticks = datos.filter((_, i) => i % paso === 0).map((d) => ({ value: d.x }));
            },
            ticks: { color: color('--ink-soft'), font: fuente, maxRotation: 0, callback: (v) => fecha(Number(v)) }
          },
          y: {
            grace: '20%',
            grid: { color: color('--line') },
            border: { display: false },
            ticks: { color: color('--ink-soft'), font: fuente, maxTicksLimit: 5, callback: (v) => `${v} ${unidad}` }
          }
        },
        plugins: {
          tooltip: {
            displayColors: false,
            backgroundColor: color('--ink'),
            titleFont: fuente,
            bodyFont: fuente,
            callbacks: {
              title: (items) => fecha(items[0].parsed.x as number),
              label: (item) => `${item.parsed.y} ${unidad}`
            }
          }
        }
      }
    });
  }

  /** Today as yyyy-mm-dd in the user's own time zone. */
  private hoy(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }
}
