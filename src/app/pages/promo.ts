import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { renderSVG } from 'uqr';
import { QueueService } from '../queue.service';
import { estimateIfSent } from '../estimate';
import { formatPrice, priceOf } from '../models';
import { T, speakToCustomers } from '../i18n/i18n';
import { Unlock } from './unlock';

/** Waits are rounded up to this many minutes: "about 20 min" reads better than "17". */
const ROUND = 5;

/**
 * An eye-catcher to carry around a market (Koen): the shop's pizzas and prices, about how long
 * a pizza ordered now takes, and the QR code and link to order on your own phone. Nothing else:
 * no orders, no buttons for staff.
 */
@Component({
  selector: 'app-promo',
  imports: [Unlock, T],
  template: `
    @if (queue.lock() !== 'open') {
      <app-unlock />
    } @else if (queue.state(); as s) {
      <main class="promo">
        <header class="promo-head">
          <span class="promo-slice" aria-hidden="true">🍕</span>
          <h1>{{ s.name }}</h1>
          <p class="promo-tag">{{ 'Fresh from the oven' | t }}</p>
        </header>

        <section class="promo-menu" [attr.aria-label]="'Menu' | t">
          <ul>
            @for (p of pizzas(); track p.name) {
              <li [class.gone]="p.soldOut">
                <span class="promo-dot" [style.background]="p.color"></span>
                <span class="promo-name">{{ p.name }}</span>
                <span class="promo-fill"></span>
                @if (p.soldOut) {
                  <span class="promo-price">{{ 'Sold out' | t }}</span>
                } @else if (p.price) {
                  <span class="promo-price">{{ p.price }}</span>
                }
              </li>
            }
          </ul>
          @if (wait(); as w) {
            <p class="promo-wait">
              ⏱ {{ 'Ready in about' | t }} <strong>{{ '{n} min' | t: { n: w } }}</strong>
            </p>
          } @else if (soldOut()) {
            <p class="promo-wait gone">{{ 'Sold out for today. Thank you!' | t }}</p>
          }
        </section>

        <section class="promo-order">
          @if (qr(); as q) {
            <p class="promo-call">{{ 'Order on your phone' | t }}</p>
            <div class="promo-qr" [innerHTML]="q.svg" [attr.data-link]="q.link"></div>
            <p class="promo-scan">{{ 'Scan, order, and pick it up when it is ready' | t }}</p>
            <p class="promo-link">{{ q.link }}</p>
          } @else {
            <p class="promo-off">
              {{ 'Turn on "Customers can order on their phone" in Settings to show the QR code here.' | t }}
            </p>
          }
        </section>

        @if (!isFullscreen()) {
          <button class="btn promo-full" type="button" (click)="fullscreen()">{{ 'Full screen' | t }}</button>
        }
      </main>
    }
  `,
})
export class Promo {
  protected queue = inject(QueueService);
  private sanitizer = inject(DomSanitizer);
  readonly id = input.required<string>();

  protected pizzas = computed(() => {
    const state = this.queue.state();
    if (!state) return [];
    const left = this.queue.pizzasLeft();
    return state.menu
      .filter((m) => m.enabled)
      .map((m) => {
        const price = priceOf(state, m.name);
        return {
          name: m.name,
          color: m.color,
          price: price ? formatPrice(price) : '',
          soldOut: left === 0 || this.queue.typeLeft().get(m.name) === 0,
        };
      });
  });

  protected soldOut = computed(() => this.pizzas().length > 0 && this.pizzas().every((p) => p.soldOut));

  /** About how many minutes a pizza ordered now takes, rounded up; null when nothing can be sold. */
  protected wait = computed(() => {
    const state = this.queue.state();
    const pizza = this.pizzas().find((p) => !p.soldOut);
    if (!state || !pizza) return null;
    const now = this.queue.now();
    const eta = estimateIfSent(state, [{ name: pizza.name, qty: 1, note: '', color: pizza.color }], now);
    if (eta === undefined) return null;
    return Math.max(ROUND, Math.ceil((eta - now) / 60000 / ROUND) * ROUND);
  });

  /** The self-order link as a QR code: our own SVG from our own link, so safe to insert. */
  protected qr = computed(() => {
    const on = this.queue.state()?.selfOrder?.on;
    const link = on ? this.queue.orderLink() : null;
    return link ? { link, svg: this.sanitizer.bypassSecurityTrustHtml(renderSVG(link, { border: 1 })) } : null;
  });

  protected isFullscreen = signal(!!document.fullscreenElement);

  constructor() {
    const onChange = () => this.isFullscreen.set(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('fullscreenchange', onChange));
    // Customers read this screen: it speaks the queue's language.
    speakToCustomers(() => this.queue.state()?.lang);
    effect(() => {
      const id = this.id();
      untracked(() => this.queue.open(id));
    });
  }

  fullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  }
}
