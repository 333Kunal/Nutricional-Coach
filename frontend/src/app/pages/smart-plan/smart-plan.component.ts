import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EMPTY, expand, reduce } from 'rxjs';

import { PacienteDTO } from '../../core/models/paciente.dto';
import { PacienteService } from '../../core/services/paciente.service';
import { SmartPlan, SmartPlanService } from '../../core/services/smart-plan.service';

const PAGE_SIZE = 100;

/**
 * Smart Plan: AI drafts a diet and training plan, and the nutritionist decides what to use.
 * "Use in a review" opens the review form with the draft filled in, ready to edit.
 */
@Component({
  selector: 'app-smart-plan',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './smart-plan.component.html',
  styleUrl: './smart-plan.component.css'
})
export class SmartPlanComponent implements OnInit {
  readonly maxLength = 500;
  readonly focusIdeas = ['Easier breakfasts', 'More protein', 'Vegetarian meals', 'Less evening hunger'];

  patients: PacienteDTO[] = [];
  patientsState: 'loading' | 'ready' | 'failed' = 'loading';

  patientId = '';
  avoid = '';
  focus = '';

  submitted = false;
  loading = false;
  error = '';
  plan?: SmartPlan;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly patientService: PacienteService,
    private readonly smartPlanService: SmartPlanService,
    private readonly router: Router,
    private readonly host: ElementRef<HTMLElement>
  ) {}

  ngOnInit(): void {
    // The API sends patients in pages, starting at 1.
    let page = 1;
    this.patientService
      .listar(page, PAGE_SIZE)
      .pipe(
        expand((batch) => (batch.length < PAGE_SIZE ? EMPTY : this.patientService.listar(++page, PAGE_SIZE))),
        reduce((all, batch) => [...all, ...batch], [] as PacienteDTO[]),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (all) => {
          this.patients = all.sort((a, b) => this.name(a).localeCompare(this.name(b)));
          this.patientsState = 'ready';
        },
        error: () => (this.patientsState = 'failed')
      });
  }

  name(p: PacienteDTO): string {
    return `${p.nombre} ${p.apellidos ?? ''}`.trim();
  }

  get patientName(): string {
    const patient = this.patients.find((p) => p.id === this.patientId);
    return patient ? this.name(patient) : '';
  }

  /** The AI leaves the plan empty when it sees a reason not to write one. */
  get planIsEmpty(): boolean {
    return !!this.plan && !this.plan.diet && !this.plan.training && !this.plan.meals.length;
  }

  /** Allergies belong to one person, so never carry them over to the next patient. */
  choosePatient(id: string): void {
    this.patientId = id;
    this.avoid = '';
    this.focus = '';
    this.submitted = false;
    this.clearPlan();
  }

  /** A draft made for the old answers must not stay on screen next to new ones. */
  clearPlan(): void {
    this.plan = undefined;
    this.error = '';
  }

  suggest(): void {
    if (this.loading) {
      return;
    }
    this.submitted = true;
    if (!this.patientId || !this.avoid.trim()) {
      // Wait for the error text to appear, then move to the first box to fix.
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    this.clearPlan();
    this.loading = true;
    this.smartPlanService
      .suggest(this.patientId, { avoid: this.avoid.trim(), focus: this.focus.trim() || undefined })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          this.plan = plan;
          this.loading = false;
        },
        error: (err: HttpErrorResponse) => {
          // Our API explains the problem in "message". Without one, the backend is not running.
          this.error = err.error?.message ?? 'No draft was made. Check that the backend is running, then try again.';
          this.loading = false;
        }
      });
  }

  useInReview(): void {
    if (!this.plan) {
      return;
    }
    const { diet, training } = this.plan;
    this.router.navigate(['/pacientes', this.patientId, 'revisiones', 'nueva'], {
      state: { smartPlan: { patientId: this.patientId, diet, training } }
    });
  }
}