import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { bootstrapApplication } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router, RouterLink, RouterLinkActive, RouterOutlet, withInMemoryScrolling } from '@angular/router';
import { filter } from 'rxjs';
import { startDemoAnalytics } from '@analytics-demo/angular-demo/analytics';
import { analytics } from '@analytics-demo/sdk';
import { RemotePage } from './remote-page';

function recordNavigation(destination: string): void {
  analytics.track('navigation_click', { source: 'host', destination });
}

@Component({
  selector: 'fieldshop-overview',
  imports: [RouterLink],
  template: `
    <section class="intro hero">
      <span class="eyebrow">Analytics demo</span>
      <h1>Fieldshop</h1>
      <p>Browse products and try checkout. Each page loads from a separate Angular app and tracks events through the same Analytics SDK.</p>
      <a class="button" routerLink="/products" (click)="navigate('products')">Browse products <span aria-hidden="true">→</span></a>
    </section>
    <div class="overview-grid">
      <article class="panel overview-card">
        <h2>Products</h2>
        <p>Select an item, then add it to your cart or remove it.</p>
        <a class="text-link" routerLink="/products" (click)="navigate('products')">Open products <span aria-hidden="true">→</span></a>
      </article>
      <article class="panel overview-card">
        <h2>Checkout</h2>
        <p>Review an order, start checkout, and scroll through the order details.</p>
        <a class="text-link" routerLink="/checkout" (click)="navigate('checkout')">Open checkout <span aria-hidden="true">→</span></a>
      </article>
    </div>
  `
})
class Overview {
  readonly navigate = recordNavigation;
}

@Component({
  selector: 'fieldshop-host',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" routerLink="/" (click)="navigate('overview')">Fieldshop</a>
        <nav aria-label="Main navigation">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }" (click)="navigate('overview')">Overview</a>
          <a routerLink="/products" routerLinkActive="active" ariaCurrentWhenActive="page" (click)="navigate('products')">Products</a>
          <a routerLink="/checkout" routerLinkActive="active" ariaCurrentWhenActive="page" (click)="navigate('checkout')">Checkout</a>
        </nav>
        <span class="sdk-status" role="status" [class.ready]="status() === 'Ready'">SDK · {{ status() }}</span>
      </div>
    </header>
    <main class="shell"><router-outlet /></main>
  `
})
class Host {
  readonly status = signal('Connecting');
  readonly navigate = recordNavigation;

  constructor() {
    const router = inject(Router);
    router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe((event) => {
        analytics.track('page_view', { source: 'host', page_path: event.urlAfterRedirects.split(/[?#]/, 1)[0] });
      });

    void startDemoAnalytics().then((status) => this.status.set(status));
    analytics.track('host_loaded', { source: 'host', page_path: location.pathname });
  }
}

export default bootstrapApplication(Host, {
  providers: [provideRouter([
    { path: '', component: Overview, title: 'Fieldshop · Analytics demo' },
    { path: 'products', component: RemotePage, title: 'Products', data: { remote: 'products' } },
    { path: 'checkout', component: RemotePage, title: 'Checkout', data: { remote: 'checkout' } },
    { path: '**', redirectTo: '' }
  ], withInMemoryScrolling({ scrollPositionRestoration: 'top' }))]
});
