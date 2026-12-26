import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { SmartPlan } from '../../core/services/smart-plan.service';
import { SmartPlanComponent } from './smart-plan.component';

describe('SmartPlanComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<SmartPlanComponent>;
  let component: SmartPlanComponent;
  const url = `${API_BASE_URL}/pacientes/p-1/smart-plan`;

  const draft: SmartPlan = {
    summary: 'Muscle is going up.',
    diet: 'Add protein at breakfast',
    training: 'Keep 4 sessions',
    meals: [{ time: 'Breakfast', idea: 'Oats with yogurt' }],
    checkFirst: ['Is dairy fine?']
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SmartPlanComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SmartPlanComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/pacientes?page=1&size=100`).flush([
      { id: 'p-1', nombre: 'Carlos', apellidos: 'Méndez', email: 'carlos@example.com' }
    ]);
  });

  afterEach(() => httpMock.verify());

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function ask(): void {
    component.choosePatient('p-1');
    component.avoid = ' peanuts ';
    component.suggest();
  }

  it('asks for a patient and the foods to avoid before calling the AI', () => {
    component.suggest();
    fixture.detectChanges();
    expect(text()).toContain('Choose who this plan is for.');
    expect(fixture.nativeElement.querySelectorAll('[aria-invalid="true"]').length).toBe(2);
  });

  it('shows the draft and opens the review form with it', () => {
    ask();
    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.avoid).toBe('peanuts');
    req.flush(draft);
    fixture.detectChanges();
    expect(text()).toContain('Draft for Carlos Méndez');
    expect(text()).toContain('Is dairy fine?');
    expect(text()).toContain('Oats with yogurt');

    const nav = spyOn(TestBed.inject(Router), 'navigate');
    component.useInReview();
    expect(nav).toHaveBeenCalledWith(['/pacientes', 'p-1', 'revisiones', 'nueva'], {
      state: { smartPlan: { patientId: 'p-1', diet: draft.diet, training: draft.training } }
    });
  });

  it('shows the message from the API when there is no draft', () => {
    ask();
    httpMock.expectOne(url).flush({ message: 'Smart Plan is not set up.' }, { status: 503, statusText: 'Off' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Smart Plan is not set up.');
  });

  it('does not offer an empty plan for a review', () => {
    ask();
    httpMock.expectOne(url).flush({ ...draft, diet: '', training: '', meals: [], checkFirst: ['See a doctor first'] });
    fixture.detectChanges();
    expect(text()).toContain('No plan drafted for Carlos Méndez');
    expect(text()).toContain('See a doctor first');
    expect(text()).not.toContain('Use in a review');
  });

  it('forgets the allergies and the draft when the patient changes', () => {
    ask();
    httpMock.expectOne(url).flush(draft);
    component.choosePatient('');
    expect(component.avoid).toBe('');
    expect(component.plan).toBeUndefined();
  });
});