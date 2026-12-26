import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { MedicionBiometricaDTO } from '../../core/models/medicion.dto';
import { RevisionesNuevoComponent } from './revisiones-nuevo.component';

describe('RevisionesNuevoComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<RevisionesNuevoComponent>;
  let navSpy: jasmine.Spy;

  const mediciones: MedicionBiometricaDTO[] = [
    { id: 'med-0', pacienteId: 'pac-1', fecha: '2026-10-15', pesoKg: 82, grasaPct: 22 },
    { id: 'med-2', pacienteId: 'pac-1', fecha: '2026-12-15', pesoKg: 78.6, grasaPct: 19.1, masaMuscularKg: 35.4 },
    { id: 'med-1', pacienteId: 'pac-1', fecha: '2026-11-15', pesoKg: 80.2, grasaPct: 20.5 }
  ];

  async function abrir(params: Record<string, string>): Promise<RevisionesNuevoComponent> {
    await TestBed.configureTestingModule({
      imports: [RevisionesNuevoComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(params) } } }
      ]
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    navSpy = spyOn(TestBed.inject(Router), 'navigate');
    fixture = TestBed.createComponent(RevisionesNuevoComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  function responderContexto(lista: MedicionBiometricaDTO[] = mediciones): void {
    httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-1/mediciones`).flush(lista);
    httpMock.expectOne(`${API_BASE_URL}/revisiones`).flush([
      { id: 'r-1', pacienteId: 'pac-1', fechaRevision: '2026-10-16', ajustesDieta: 'Older plan' },
      { id: 'r-2', pacienteId: 'pac-1', fechaRevision: '2026-11-16', ajustesDieta: '2100 kcal' },
      { id: 'r-3', pacienteId: 'other', fechaRevision: '2026-12-01', ajustesDieta: 'Not theirs' }
    ]);
    httpMock
      .expectOne(`${API_BASE_URL}/recordatorios`)
      .flush([{ id: 'n-1', pacienteId: 'pac-1', estado: 'PENDIENTE', feedbackPaciente: 'Sleeping better' }]);
    fixture.detectChanges();
  }

  async function abrirConPaciente(lista?: MedicionBiometricaDTO[]): Promise<RevisionesNuevoComponent> {
    const c = await abrir({ id: 'pac-1' });
    httpMock
      .expectOne(`${API_BASE_URL}/pacientes/pac-1`)
      .flush({ id: 'pac-1', nombre: 'Carlos', apellidos: 'Méndez', email: 'carlos@example.com' });
    responderContexto(lista);
    return c;
  }

  const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  afterEach(() => httpMock.verify());

  it('compares the two newest measurements and shows the last plan and the note', async () => {
    const c = await abrirConPaciente();
    expect([c.antesId, c.despuesId]).toEqual(['med-1', 'med-2']);
    expect(texto()).toContain('For Carlos Méndez');
    expect(texto()).toContain('Weight down 1.6 kg, body fat down 1.4 points.');
    expect(c.resumen).not.toContain('muscle');
    expect(texto()).toContain('2100 kcal');
    expect(texto()).not.toContain('Older plan');
    expect(texto()).toContain('Sleeping better');
  });

  it('does not save without a patient or a plan', async () => {
    const c = await abrir({});
    httpMock
      .expectOne(`${API_BASE_URL}/pacientes?page=1&size=100`)
      .flush([{ id: 'pac-1', nombre: 'Carlos', email: 'carlos@example.com' }]);
    c.guardar();
    fixture.detectChanges();
    expect(texto()).toContain('Choose who this review is for.');
    expect(texto()).toContain('Fill in at least one of the three boxes.');
  });

  it('does not save when "Before" is newer than "After"', async () => {
    const c = await abrirConPaciente();
    c.plan.ajustesDieta = '2200 kcal';
    c.antesId = 'med-2';
    c.despuesId = 'med-0';
    c.guardar();
    fixture.detectChanges();
    expect(texto()).toContain('must be older');
  });

  it('saves with POST and opens the new review', async () => {
    const c = await abrirConPaciente();
    c.plan.ajustesDieta = '  2200 kcal ';
    c.guardar();
    const req = httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-1/revisiones`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(
      jasmine.objectContaining({
        pacienteId: 'pac-1',
        medicionAnteriorId: 'med-1',
        medicionActualId: 'med-2',
        ajustesDieta: '2200 kcal',
        fechaRevision: c.hoy
      })
    );
    req.flush({ id: 'rev-99', pacienteId: 'pac-1' }, { status: 201, statusText: 'Created' });
    expect(navSpy).toHaveBeenCalledWith(['/revisiones', 'rev-99']);
  });

  it('can save a plan with one measurement, and keeps the text when saving fails', async () => {
    const c = await abrirConPaciente([mediciones[0]]);
    expect(texto()).toContain('You need two measurements');
    c.plan.comentariosAjuste = 'First month';
    c.guardar();
    const req = httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-1/revisiones`);
    expect(req.request.body.medicionAnteriorId).toBeUndefined();
    req.flush('x', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(texto()).toContain('The review was not saved.');
    expect(c.plan.comentariosAjuste).toBe('First month');
    expect(c.guardando).toBeFalse();
  });
});
