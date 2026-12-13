import { Component, computed, inject, input } from '@angular/core';
import { DISPLAY_STAGES, Order, STAGE_LABELS, STATUS_LABELS, formatPrice, orderTotal, stageCounts } from '../models';
import { QueueService } from '../queue.service';
import { Eta } from './eta';
import { NoteTags } from './note-tags';
import { T, dateLocale, t } from '../i18n/i18n';

@Component({
  selector: 'app-order-card',
  imports: [Eta, NoteTags, T],
  template: `
    <article class="order" [class]="order().status">
      <header>
        <span class="num">#{{ order().number }}</span>
        @if (order().self) {
          <span class="self-tag" [title]="'Ordered by the customer on their phone' | t">📱 {{ 'Self-ordered' | t }}</span>
        }
        @if (order().customer) {
          <span class="customer">{{ order().customer }}</span>
        }
        <span class="age" [title]="'Ordered at {time}' | t: { time: time() }">{{ age() }}</span>
      </header>
      <header class="eta-row">
        <app-eta [orderId]="order().id" />
      </header>
      <ng-content select="[pizzas]" />
      @if (showItems()) {
      <ul class="items">
        @for (item of order().items; track $index) {
          <li>
            <span class="dot" [style.background]="item.color"></span>
            <span class="qty">{{ item.qty }}×</span> {{ item.name }}
            @if (item.note) {
              <app-note-tags [note]="item.note" />
            }
          </li>
        }
      </ul>
      }
      @if (order().note) {
        <p class="order-note">{{ order().note }}</p>
      }
      @if (showPayment() && order().self) {
        @if (order().unpaid) {
          <p class="pay-row unpaid">
            <span>{{ 'To pay' | t }}: <strong>{{ total() }}</strong></span>
            <button class="btn success small" type="button" (click)="queue.setPaid(order(), true)">
              {{ 'Paid' | t }}
            </button>
          </p>
        } @else if (order().unpaid === false) {
          <p class="pay-row paid">
            <span>✓ {{ 'Paid' | t }} ({{ total() }})</span>
            <button class="btn ghost small" type="button" (click)="queue.setPaid(order(), false)">
              {{ 'Not paid' | t }}
            </button>
          </p>
        }
      } @else if (order().unpaid) {
        <p class="pay-row unpaid compact">{{ 'Not paid yet' | t }}</p>
      }
      @if (showStatus()) {
        <p class="status-label">{{ status() }}</p>
      }
      <div class="actions"><ng-content /></div>
    </article>
  `,
})
export class OrderCard {
  protected queue = inject(QueueService);
  readonly order = input.required<Order>();
  /** Where staff take the money (orders, counter): a customer's own order can be marked paid there. */
  readonly showPayment = input(false);
  protected total = computed(() => formatPrice(orderTotal(this.order())));
  readonly showStatus = input(false);
  /** Off where the page lists the pizzas itself (the counter, pizza by pizza). */
  readonly showItems = input(true);

  /**
   * Where the order's pizzas are, step by step ("In the oven", or "Being prepared (1) · In
   * the oven (1)" while a big order is split); done and cancelled orders say so.
   */
  protected status = computed(() => {
    const order = this.order();
    if (!['new', 'in-progress', 'ready'].includes(order.status)) return t(STATUS_LABELS[order.status]);
    const counts = stageCounts(order);
    const stages = DISPLAY_STAGES.filter((s) => counts[s]);
    if (stages.length === 1) return t(STAGE_LABELS[stages[0]]);
    return stages.map((s) => `${t(STAGE_LABELS[s])} (${counts[s]})`).join(' · ');
  });

  protected time = computed(() =>
    new Date(this.order().createdAt).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }),
  );
  protected age = computed(() => {
    const minutes = Math.floor((this.queue.now() - this.order().createdAt) / 60000);
    return minutes < 1 ? t('just now') : t('{n} min', { n: minutes });
  });
}
