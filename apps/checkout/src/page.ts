import { Component, computed, HostListener, OnDestroy, OnInit, signal } from '@angular/core';
import { cartItems, currency, formatPrice, itemProperties, loadCart } from '@analytics-demo/angular-demo/cart';
import { analytics, AnalyticsSDK } from '@analytics-demo/sdk';

export { analytics as sdk, AnalyticsSDK as sdkClass };

const viewName = 'checkout';
const context = { source: 'remote-2', view_name: viewName };

@Component({
  selector: 'fieldshop-checkout-page',
  templateUrl: './page.html'
})
export class Page implements OnInit, OnDestroy {
  readonly cart = signal(loadCart());
  readonly items = computed(() => cartItems(this.cart()));
  readonly formatPrice = formatPrice;
  readonly quantity = computed(() => this.items().reduce((sum, line) => sum + line.quantity, 0));
  readonly total = computed(() => this.items().reduce((sum, line) => sum + line.quantity * line.product.price, 0));
  readonly started = signal(false);
  private viewEntered = 0;
  private lastMilestone = 0;
  private viewEnded = false;

  ngOnInit(): void {
    this.startView();
  }

  ngOnDestroy(): void {
    this.finishView();
  }

  private startView(): void {
    this.viewEntered = performance.now();
    this.lastMilestone = 0;
    this.viewEnded = false;
    analytics.track('view_start', context);
  }

  useSampleOrder(): void {
    this.cart.set({ '101': 1 });
  }

  checkout(): void {
    if (this.started() || !this.items().length) return;
    analytics.track('begin_checkout', {
      ...context,
      currency,
      value: this.total(),
      items_count: this.quantity(),
      items: this.items().map(({ product, quantity }) => itemProperties(product, quantity))
    });
    this.started.set(true);
  }

  @HostListener('window:scroll')
  recordScroll(): void {
    if (this.viewEnded) return;
    const travel = document.documentElement.scrollHeight - window.innerHeight;
    if (travel <= 0) return;
    const percent = Math.round(window.scrollY / travel * 100);
    for (const depth of [25, 50, 75, 100]) {
      if (depth > percent) break;
      if (depth <= this.lastMilestone) continue;
      this.lastMilestone = depth;
      analytics.track('scroll_depth', { ...context, depth_percent: depth });
    }
  }

  @HostListener('window:pagehide')
  finishView(): void {
    if (this.viewEnded) return;
    this.viewEnded = true;
    analytics.track('view_end', { ...context, duration_ms: Math.round(performance.now() - this.viewEntered) });
  }

  @HostListener('window:pageshow', ['$event'])
  onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.startView();
  }
}
