import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, expand } from 'rxjs';

import { RevisionDTO } from '../../core/models/revision.dto';
import { PacienteService } from '../../core/services/paciente.service';
import { RevisionService } from '../../core/services/revision.service';

/** Reviews written in the same month. "mes" is yyyy-mm, or empty when there is no date. */
interface Grupo {
  mes: string;
  revisiones: RevisionDTO[];
}

const POR_PAGINA = 100;

/**
 * All monthly reviews, newest first and grouped by month.
 * Reads GET /revisiones and downloads GET /revisiones/{id}/pdf.
 */
@Component({
  selector: 'app-revisiones-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './revisiones-list.component.html',
  styleUrl: './revisiones-list.component.css'
})
export class RevisionesListComponent implements OnInit {
  revisiones: RevisionDTO[] = [];
  nombres: Record<string, string> = {};
  estadoNombres: 'cargando' | 'listo' | 'fallo' = 'cargando';
  terminoBusqueda = '';
  cargando = false;
  error = '';
  descargandoId: string | null = null;
  /** The review whose PDF failed, so the message shows next to it. */
  falloPdfId: string | null = null;
  errorPdf = '';

  private readonly destruir = inject(DestroyRef);

  constructor(
    private readonly revisionService: RevisionService,
    private readonly pacienteService: PacienteService
  ) {}

  ngOnInit(): void {
    this.cargarNombres();
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.revisionService
      .listar()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (revisiones) => {
          this.revisiones = [...revisiones].sort((a, b) =>
            (b.fechaRevision ?? '').localeCompare(a.fechaRevision ?? '')
          );
          this.cargando = false;
        },
        error: () => {
          this.error = 'The reviews did not load. Check that the backend is running, then try again.';
          this.cargando = false;
        }
      });
  }

  get grupos(): Grupo[] {
    const consulta = this.normalizarTexto(this.terminoBusqueda);
    const grupos: Grupo[] = [];
    for (const r of this.revisiones) {
      if (!this.normalizarTexto(this.nombre(r)).includes(consulta)) {
        continue;
      }
      const mes = r.fechaRevision?.slice(0, 7) ?? '';
      const ultimo = grupos[grupos.length - 1];
      if (ultimo?.mes === mes) {
        ultimo.revisiones.push(r);
      } else {
        grupos.push({ mes, revisiones: [r] });
      }
    }
    return grupos;
  }

  /** The patients list only holds active patients, so a missing one was removed. */
  nombre(r: RevisionDTO): string {
    return this.nombres[r.pacienteId] ?? (this.estadoNombres === 'listo' ? 'Removed patient' : 'Patient');
  }

  /** For example "−1.8 kg" or "No change". */
  cambio(valor: number | null | undefined, unidad: string): string {
    if (valor == null) {
      return 'Not compared';
    }
    const n = Math.round(valor * 10) / 10;
    return n === 0 ? 'No change' : `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)} ${unidad}`;
  }

  descargarPdf(r: RevisionDTO): void {
    const id = r.id;
    if (!id || this.descargandoId) {
      return;
    }
    this.descargandoId = id;
    this.falloPdfId = null;
    this.revisionService.descargarPdf(id).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = this.nombreArchivo(r);
        enlace.click();
        window.URL.revokeObjectURL(url);
        this.descargandoId = null;
      },
      error: (err: HttpErrorResponse) => {
        this.falloPdfId = id;
        this.errorPdf =
          err.status === 404
            ? 'PDF not downloaded: this review was not found.'
            : 'PDF not downloaded. Check that the backend is running, then try again.';
        this.descargandoId = null;
      }
    });
  }

  /** Reviews only carry a patient id, so fetch the names once. Pages start at 1. */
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

  /** For example "review-carlos-mendez-2026-11-02.pdf". */
  private nombreArchivo(r: RevisionDTO): string {
    const nombre = this.normalizarTexto(this.nombres[r.pacienteId])
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${['review', nombre, r.fechaRevision].filter(Boolean).join('-')}.pdf`;
  }

  /** Lower case and without accents, so "mendez" finds "Méndez". */
  private normalizarTexto(valor?: string): string {
    return (valor ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
