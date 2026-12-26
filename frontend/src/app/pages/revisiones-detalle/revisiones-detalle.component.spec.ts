import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { RevisionDTO } from '../../core/models/revision.dto';
import { RevisionesDetalleComponent } from './revisiones-detalle.component';

describe('RevisionesDetalleComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<RevisionesDetalleComponent>;
  const url = `${API_BASE_URL}/revisiones/rev-1`;

  const revisionBase: RevisionDTO = {
    id: 'rev-1',
    pacienteId: 'pac-1',
    fechaRevision: '2026-12-18',
    deltaPeso: -1.5,
    deltaGrasa: -1.0,
    ajustesDieta: '2100 kcal',
    comentariosAjuste: 'Good progress'
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RevisionesDetalleComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'rev-1' }) } } }
      ]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RevisionesDetalleComponent);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function cargar(revision: RevisionDTO): void {
    httpMock.expectOne(url).flush(revision);
    httpMock
      .expectOne(`${API_BASE_URL}/pacientes/pac-1`)
      .flush({ id: 'pac-1', nombre: 'Carlos', apellidos: 'Méndez', email: 'carlos@example.com' });
  }

  it('shows the plan and the saved differences when no measurements are linked', () => {
    cargar(revisionBase);
    fixture.detectChanges();
    expect(texto()).toContain('December 2026 review');
    expect(texto()).toContain('Carlos Méndez');
    expect(texto()).toContain('2100 kcal');
    expect(texto()).toContain('No training changes written.');
    expect(texto()).toContain('−1.5');
    expect(texto()).not.toContain('Before');
  });

  it('compares the two linked measurements and never guesses a missing value', () => {
    cargar({ ...revisionBase, medicionAnteriorId: 'm-1', medicionActualId: 'm-2', deltaMusculo: 59.1 });
    httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-1/mediciones`).flush([
      { id: 'm-1', fecha: '2026-10-01', pesoKg: 78, grasaPct: 19.5 },
      { id: 'm-2', fecha: '2026-11-01', pesoKg: 76.2, grasaPct: 17.8, masaMuscularKg: 59.1 }
    ]);
    fixture.detectChanges();

    const filas = fixture.componentInstance.filas;
    expect(filas.map((f) => f.etiqueta)).toEqual(['Weight', 'Body fat', 'Muscle']);
    expect(filas[0].cambio).toBe(-1.8);
    expect(filas[2].cambio).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.bar').length).toBe(2);
  });

  it('downloads the PDF with a readable file name', () => {
    spyOn(window.URL, 'createObjectURL').and.returnValue('blob:mock-pdf');
    const revokeSpy = spyOn(window.URL, 'revokeObjectURL');
    let archivo = '';
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      archivo = this.download;
    });
    cargar(revisionBase);

    fixture.componentInstance.descargarPdf();
    const req = httpMock.expectOne(`${url}/pdf`);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));

    expect(archivo).toBe('review-carlos-mendez-2026-12-18.pdf');
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-pdf');
    expect(fixture.componentInstance.descargandoPdf).toBeFalse();
  });

  it('keeps the review on screen when the PDF fails', () => {
    cargar(revisionBase);
    fixture.componentInstance.descargarPdf();
    httpMock.expectOne(`${url}/pdf`).flush(new Blob(['x']), { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(texto()).toContain('PDF not downloaded');
    expect(texto()).toContain('2100 kcal');
  });

  it('shows a clear message when the review does not exist', () => {
    httpMock.expectOne(url).flush('x', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(texto()).toContain('This review was not found.');
  });
});
