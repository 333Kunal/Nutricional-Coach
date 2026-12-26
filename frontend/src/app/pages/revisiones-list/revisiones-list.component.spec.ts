import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { RevisionDTO } from '../../core/models/revision.dto';
import { RevisionesListComponent } from './revisiones-list.component';

describe('RevisionesListComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<RevisionesListComponent>;
  const baseUrl = `${API_BASE_URL}/revisiones`;

  const revisiones: RevisionDTO[] = [
    { id: 'rev-1', pacienteId: 'p-1', fechaRevision: '2026-10-05', deltaPeso: -1.82, ajustesDieta: '2100 kcal' },
    { id: 'rev-2', pacienteId: 'p-2', fechaRevision: '2026-11-20', deltaPeso: 0, deltaGrasa: 0.5 },
    { id: 'rev-3', pacienteId: 'gone', fechaRevision: '2026-11-02' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RevisionesListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RevisionesListComponent);
    fixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/pacientes?page=1&size=100`).flush([
      { id: 'p-1', nombre: 'Carlos', apellidos: 'Méndez', email: 'carlos@example.com' },
      { id: 'p-2', nombre: 'Asha', apellidos: 'Patel', email: 'asha@example.com' }
    ]);
  });

  afterEach(() => httpMock.verify());

  const el = () => fixture.nativeElement as HTMLElement;

  function responder(lista: RevisionDTO[]): void {
    httpMock.expectOne(baseUrl).flush(lista);
    fixture.detectChanges();
  }

  it('groups reviews by month, newest first, with names and changes', () => {
    responder(revisiones);
    expect(fixture.componentInstance.grupos.map((g) => g.mes)).toEqual(['2026-11', '2026-10']);
    expect(Array.from(el().querySelectorAll('.name')).map((a) => a.textContent)).toEqual([
      'Asha Patel',
      'Removed patient',
      'Carlos Méndez'
    ]);
    expect(el().textContent).toContain('−1.8 kg');
    expect(el().textContent).toContain('No change');
    expect(el().textContent).toContain('Not compared');
    expect(el().querySelector('.name')?.getAttribute('href')).toBe('/revisiones/rev-2');
  });

  it('searches by patient name without accents', () => {
    responder(revisiones);
    fixture.componentInstance.terminoBusqueda = 'mendez';
    fixture.detectChanges();
    expect(el().querySelectorAll('li').length).toBe(1);

    fixture.componentInstance.terminoBusqueda = 'nobody';
    fixture.detectChanges();
    expect(el().textContent).toContain('No matching reviews');
  });

  it('downloads the PDF with a readable file name', () => {
    spyOn(window.URL, 'createObjectURL').and.returnValue('blob:mock-pdf');
    const revokeSpy = spyOn(window.URL, 'revokeObjectURL');
    let archivo = '';
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      archivo = this.download;
    });
    responder(revisiones);

    fixture.componentInstance.descargarPdf(revisiones[0]);
    httpMock.expectOne(`${baseUrl}/rev-1/pdf`).flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));

    expect(archivo).toBe('review-carlos-mendez-2026-10-05.pdf');
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-pdf');
    expect(fixture.componentInstance.descargandoId).toBeNull();
  });

  it('shows a PDF error next to its review and keeps the list', () => {
    responder(revisiones);
    fixture.componentInstance.descargarPdf(revisiones[0]);
    httpMock.expectOne(`${baseUrl}/rev-1/pdf`).flush(new Blob(['x']), { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el().querySelector('li [role=alert]')?.textContent).toContain('PDF not downloaded');
    expect(el().querySelectorAll('li').length).toBe(3);
  });

  it('shows an empty state, and an error with "Try again"', () => {
    httpMock.expectOne(baseUrl).flush('x', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(el().querySelector('[role=alert]')?.textContent).toContain('did not load');

    (el().querySelector('.retry') as HTMLButtonElement).click();
    responder([]);
    expect(el().textContent).toContain('No reviews yet');
  });
});
