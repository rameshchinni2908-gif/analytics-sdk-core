import { Component, computed, signal } from '@angular/core';
import { cartItems, currency, formatPrice, itemProperties, loadCart, products, saveCart, type Product } from '@analytics-demo/angular-demo/cart';
import { analytics, AnalyticsSDK } from '@analytics-demo/sdk';

export { analytics as sdk, AnalyticsSDK as sdkClass };

@Component({
  selector: 'fieldshop-products-page',
  templateUrl: './page.html'
})
export class Page {
  readonly products = products;
  readonly formatPrice = formatPrice;
  readonly selected = signal<Product | null>(null);
  readonly cart = signal(loadCart());
  readonly items = computed(() => cartItems(this.cart()));
  readonly quantity = computed(() => this.items().reduce((sum, line) => sum + line.quantity, 0));
  readonly total = computed(() => this.items().reduce((sum, line) => sum + line.quantity * line.product.price, 0));
  readonly notice = signal('');

  select(product: Product): void {
    this.selected.set(product);
    const item = itemProperties(product);
    analytics.track('item_click', { ...item, currency, source: 'remote-1' });
    analytics.track('product_view', { ...item, currency, source: 'remote-1', items: [item] });
  }

  add(product: Product): void {
    const quantity = this.cart()[product.id] ?? 0;
    if (quantity >= 99) return;
    const next = { ...this.cart(), [product.id]: quantity + 1 };
    this.cart.set(next);
    saveCart(next);
    const item = itemProperties(product);
    analytics.track('add_to_cart', { ...item, value: product.price, currency, source: 'remote-1', items: [item] });
    this.notice.set(`${product.name} added to the cart.`);
  }

  remove(product: Product): void {
    const next = { ...this.cart() };
    const quantity = next[product.id];
    if (!quantity) return;
    if (quantity === 1) delete next[product.id];
    else next[product.id] = quantity - 1;
    this.cart.set(next);
    saveCart(next);
    const item = itemProperties(product);
    analytics.track('remove_from_cart', { ...item, value: product.price, currency, source: 'remote-1', items: [item] });
    this.notice.set(`${product.name} removed from the cart.`);
  }
}
