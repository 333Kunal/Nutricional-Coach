import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AppComponent } from './app.component';
import { routes } from './app.routes';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([])]
    }).compileComponents();
  });

  it('should create the app and show its name', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.brand').textContent).toContain('Nutricional Coach');
  });

  it('should link to the four main sections', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const enlaces = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a'));
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual(['Patients', 'Reviews', 'Reminders', 'Smart Plan']);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/pacientes', '/revisiones', '/recordatorios', '/smart-plan']);
  });

  it('should give every page a browser tab name', () => {
    expect(routes.filter((r) => r.component).every((r) => !!r.title)).toBeTrue();
  });
});