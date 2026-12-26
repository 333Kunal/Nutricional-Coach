import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { PacienteDTO } from '../../core/models/paciente.dto';
import { PacientesListComponent } from './pacientes-list.component';

describe('PacientesListComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<PacientesListComponent>;
  const pagina = (n: number) => `${API_BASE_URL}/pacientes?page=${n}&size=100`;

  const pacientesDemo: PacienteDTO[] = [
    { id: 'pac-1', nombre: 'María', apellidos: 'García López', email: 'maria.garcia@example.com', objetivo: 'Build muscle' },
    { id: 'pac-2', nombre: 'Carlos', apellidos: 'Pérez Ruiz', email: 'carlos.perez@nutricion.es' },
    { id: 'pac-3', nombre: 'Lucía', apellidos: 'Martín', email: 'lucia.martin@example.com' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PacientesListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PacientesListComponent);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  const el = () => fixture.nativeElement as HTMLElement;
  const filas = () => Array.from(el().querySelectorAll<HTMLElement>('tbody tr'));

  /** Answers the calls the page makes after the patients arrive. */
  function cargarDemo(): void {
    httpMock.expectOne(pagina(1)).flush(pacientesDemo);
    httpMock.expectOne(`${API_BASE_URL}/recordatorios`).flush([
      { id: 'r-1', pacienteId: 'pac-2', fechaProgramada: '2020-01-01', estado: 'PENDIENTE' },
      { id: 'r-2', pacienteId: 'pac-1', fechaProgramada: '2999-01-01', estado: 'PENDIENTE' }
    ]);
    httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-1/mediciones`).flush([
      { id: 'm-1', fecha: '2026-10-01', pesoKg: 70, grasaPct: 25 },
      { id: 'm-2', fecha: '2026-11-01', pesoKg: 68, grasaPct: 23 }
    ]);
    httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-2/mediciones`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/pacientes/pac-3/mediciones`).flush('x', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
  }

  function buscar(texto: string): void {
    const input = el().querySelector('#busquedaPacientes') as HTMLInputElement;
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('sorts by name and shows the latest measurement', () => {
    cargarDemo();
    expect(filas().map((f) => f.querySelector('th a')?.textContent?.trim())).toEqual([
      'Carlos Pérez Ruiz',
      'Lucía Martín',
      'María García López'
    ]);
    expect(filas()[0].textContent).toContain('Add first measurement');
    expect(filas()[2].textContent).toContain('68 kg');
    expect(filas()[2].querySelector('a')?.getAttribute('href')).toBe('/pacientes/pac-1');
  });

  it('searches by name without accents and by email, and clears the search', () => {
    cargarDemo();
    buscar('  garcia  ');
    expect(filas().length).toBe(1);
    expect(filas()[0].textContent).toContain('María García López');

    buscar('NUTRICION.ES');
    expect(filas().length).toBe(1);
    expect(filas()[0].textContent).toContain('Carlos Pérez Ruiz');

    buscar('nobody');
    expect(el().querySelector('table')).toBeNull();
    expect(el().textContent).toContain('No matching patients');

    (el().querySelector('.btn-limpiar') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(filas().length).toBe(3);
  });

  it('shows only patients with an overdue review', () => {
    cargarDemo();
    expect(fixture.componentInstance.totalVencidos).toBe(1);
    el().querySelectorAll<HTMLButtonElement>('.filters button')[1].click();
    fixture.detectChanges();
    expect(filas().length).toBe(1);
    expect(filas()[0].textContent).toContain('Overdue');
  });

  it('loads every page when there are more than 100 patients', () => {
    const lote = Array.from({ length: 100 }, (_, i) => ({ id: `x-${i}`, nombre: `P${i}`, email: `p${i}@example.com` }));
    httpMock.expectOne(pagina(1)).flush(lote);
    httpMock.expectOne(pagina(2)).flush([{ id: 'x-100', nombre: 'Last', email: 'last@example.com' }]);
    fixture.detectChanges();
    expect(filas().length).toBe(101);

    httpMock.expectOne(`${API_BASE_URL}/recordatorios`).flush([]);
    fixture.destroy();
    httpMock.match((r) => r.url.endsWith('/mediciones'));
  });

  it('shows an empty state when there are no patients', () => {
    httpMock.expectOne(pagina(1)).flush([]);
    fixture.detectChanges();
    expect(el().querySelector('table')).toBeNull();
    expect(el().textContent).toContain('No patients yet');
  });

  it('shows an error and loads again with "Try again"', () => {
    httpMock.expectOne(pagina(1)).flush('error', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().querySelector('[role=alert]')?.textContent).toContain('did not load');

    (el().querySelector('.retry') as HTMLButtonElement).click();
    cargarDemo();
    expect(filas().length).toBe(3);
  });
});
