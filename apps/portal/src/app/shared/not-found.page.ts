import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template:
    '<p class="eyebrow">404</p><h1>Página no encontrada</h1><p>La dirección no corresponde a una vista del portal.</p><a class="text-link" routerLink="/seller/opportunities">Volver a oportunidades →</a>',
})
export class NotFoundPage {}
