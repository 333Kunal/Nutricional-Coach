import { Component, ElementRef } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** The frame around every page: the menu, and the space where pages appear. */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  /** The app's name in the menu. The browser tab names are in app.routes.ts. */
  readonly title = 'Nutricional Coach';

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  /** Lets keyboard users jump over the menu, straight to the page. */
  irAlContenido(): void {
    const main = this.host.nativeElement.querySelector('main');
    main?.setAttribute('tabindex', '-1');
    main?.focus();
  }
}
