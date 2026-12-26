import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../core/api.config';
import { RecordatorioDTO } from '../../core/models/recordatorio.dto';
import { RecordatoriosListComponent } from './recordatorios-list.component';

describe('RecordatoriosListComponent', () => {
  let httpMock: HttpTestingController;
  let fixture: ComponentFixture<RecordatoriosListComponent>;
  const baseUrl = `${API_BASE_URL}/recordatorios`;

  const pendientes: RecordatorioDTO[] = [
    { id: 'rec-1', pacienteId: 'p-1', tipo: 'REVISION_MENSUAL', estado: 'PENDIENTE', fechaProgramada: '2999-01-01' },
    { id: 'rec-2', pacienteId: 'p-2', tipo: 'REVISION_MENSUAL', estado: 'PENDIENTE', fechaProgramada: '2020-01-01' },
    { id: 'rec-3', pacienteId: 'gone', tipo: 'REVISION_MENSUAL', estado: 'PENDIENTE', fechaProgramada: '2020-01-01' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecordatoriosListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecordatoriosListComponent);
    fixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/pacientes?page=1&size=100`).flush([
      { id: 'p-1', nombre: 'Asha', apellidos: 'Patel', email: 'asha@example.com' },
      { id: 'p-2', nombre: 'Carlos', apellidos: 'Méndez', email: 'carlos@example.com' }
    ]);
  });

  afterEach(() => httpMock.verify());

  const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function responder(estado: string, lista: RecordatorioDTO[]): void {
    httpMock.expectOne((r) => r.url === baseUrl && r.params.get('estado') === estado).flush(lista);
    fixture.detectChanges();
  }

  it('groups reminders by due date, shows names and leaves out removed patients', () => {
    responder('PENDIENTE', pendientes);
    const grupos = fixture.componentInstance.grupos;
    expect(grupos.map((g) => g.titulo)).toEqual(['Overdue', 'Later']);
    expect(grupos[0].recordatorios.map((r) => r.id)).toEqual(['rec-2']);
    expect(texto()).toContain('Carlos Méndez');
    expect(texto()).not.toContain('Removed patient');
  });

  it('changes the filter to Done and All', () => {
    responder('PENDIENTE', pendientes);

    fixture.componentInstance.cambiarFiltro('COMPLETADO');
    responder('COMPLETADO', []);
    expect(texto()).toContain('Nothing done yet');

    fixture.componentInstance.cambiarFiltro('TODOS');
    responder('TODOS', [...pendientes, { id: 'rec-4', pacienteId: 'p-1', estado: 'COMPLETADO', fechaProgramada: '2026-01-01' }]);
    expect(fixture.nativeElement.querySelectorAll('li').length).toBe(4);
    expect(texto()).toContain('Removed patient');
  });

  it('saves a note with PATCH /recordatorios/{id}', () => {
    responder('PENDIENTE', pendientes);
    const component = fixture.componentInstance;
    component.abrirNota(pendientes[0]);
    component.borrador = '  Feeling good  ';
    component.guardarNota(pendientes[0]);

    const req = httpMock.expectOne(`${baseUrl}/rec-1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ feedbackPaciente: 'Feeling good' });
    req.flush({ ...pendientes[0], feedbackPaciente: 'Feeling good' });
    fixture.detectChanges();

    expect(component.editandoId).toBeNull();
    expect(texto()).toContain('Feeling good');
    expect(texto()).toContain('Note saved');
  });

  it('keeps the typed note when saving fails', () => {
    responder('PENDIENTE', pendientes);
    const component = fixture.componentInstance;
    component.abrirNota(pendientes[0]);
    component.borrador = 'Feeling good';
    component.guardarNota(pendientes[0]);
    httpMock.expectOne(`${baseUrl}/rec-1`).flush('x', { status: 500, statusText: 'Error' });

    expect(component.errorNota).toContain('Note not saved');
    expect(component.editandoId).toBe('rec-1');
    expect(component.borrador).toBe('Feeling good');
  });
});
