import { Component, DestroyRef, inject, isDevMode, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { bootstrapApplication } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router, RouterLink, RouterLinkActive, RouterOutlet, withInMemoryScrolling } from '@angular/router';
import { filter } from 'rxjs';
import { startDemoAnalytics } from '@analytics-demo/angular-demo/analytics';
import { analytics, type AnalyticsDebugEvent, type AnalyticsDebugLifecycle, type AnalyticsDebugUpdate } from '@analytics-demo/sdk';
import { RemotePage } from './remote-page';

function recordNavigation(destination: string): void {
  analytics.track('navigation_click', { source: 'host', destination });
}

const providerLabels = new Map([['google-analytics', 'GA4'], ['mixpanel', 'Mixpanel'], ['clevertap', 'CleverTap'], ['heap', 'Heap']]);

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
    @if (showDebugger) {
      <details class="panel event-debugger" [open]="debugRequested">
        <summary>Analytics Debug Panel ({{ events().length }})</summary>
        <div class="debugger-body">
          <div class="debugger-toolbar">
            @if (lifecycle(); as sdk) {
              <p>SDK · {{ sdk.status }} @if (sdk.configSource) { · Config from {{ sdk.configSource }} }</p>
            }
            <button type="button" class="text-link" (click)="events.set([])" [disabled]="!events().length">Clear</button>
          </div>
          @if (lifecycle(); as sdk) {
            <p>Config refresh ·
              @switch (sdk.refresh) {
                @case ('idle') { No refresh yet }
                @case ('refreshing') { In progress }
                @case ('complete') { Complete }
                @case ('failed') { Failed }
              }
              @if (sdk.lastRefreshAt) { · Last completed <time>{{ sdk.lastRefreshAt }}</time> }
            </p>
          }
          <p class="debugger-note">Dispatched marks SDK handoff to the provider. Provider receipt is unverified.</p>
          @for (entry of events(); track entry.id) {
            <details class="debugger-event">
              <summary>
                <code>{{ entry.name }}</code> · <time>{{ entry.timestamp }}</time>
                @switch (entry.stage) {
                  @case ('queued') { <span class="debugger-tag">Queued</span> }
                  @case ('skipped') { <span class="debugger-tag">Skipped</span> }
                  @case ('routed') {
                    @for (provider of entry.providers; track provider.name) {
                      @if (provider.selected) {
                        <span class="debugger-tag">{{ providerLabel(provider.name) }} · {{ provider.status }}</span>
                      }
                    }
                  }
                }
              </summary>
              @switch (entry.stage) {
                @case ('queued') { <p>Waiting for SDK initialization. Routing is pending.</p> }
                @case ('skipped') { <p>{{ entry.reason }}</p> }
                @case ('routed') {
                  <p><strong>Matched routing rules</strong></p>
                  <ul>
                    @for (rule of entry.rules; track $index) {
                      <li>
                        <code>{{ rule.pattern }}</code>
                        @for (name of rule.providers; track $index) { · {{ providerLabel(name) }} }
                        @if (rule.includeDefaults) { · Includes defaults }
                      </li>
                    } @empty {
                      <li>Default routing applied.</li>
                    }
                  </ul>
                  <p><strong>Providers</strong></p>
                  <ul>
                    @for (provider of entry.providers; track provider.name) {
                      <li>{{ providerLabel(provider.name) }} · {{ provider.status }} @if (provider.reason) { · {{ provider.reason }} }</li>
                    } @empty {
                      <li>No providers configured.</li>
                    }
                  </ul>
                }
              }
              <p><strong>Properties</strong></p>
              <pre>{{ entry.properties }}</pre>
            </details>
          } @empty {
            <p>No events captured yet.</p>
          }
        </div>
      </details>
    }
  `,
  styles: `
    .event-debugger {
      position: fixed;
      inset: auto 1rem 1rem auto;
      z-index: 10;
      max-width: calc(100% - 2rem);
      padding: .65rem .9rem;
      box-shadow: 0 6px 24px #22271f26;
      font-size: .85rem;
    }
    .event-debugger[open] { width: 36rem; }
    summary { cursor: pointer; overflow-wrap: anywhere; }
    .event-debugger > summary { font-weight: 700; color: var(--accent); }
    .debugger-body { max-height: 50vh; overflow: auto; margin-top: .6rem; }
    .debugger-toolbar { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
    .debugger-note { margin-top: .35rem; font-size: .78rem; }
    .debugger-event { margin-top: .5rem; padding: .5rem 0 0; border-top: 1px solid var(--line); }
    .debugger-event p { margin-top: .25rem; }
    .debugger-event ul { margin: .2rem 0 .4rem; padding-inline-start: 1.15rem; }
    .debugger-tag { display: inline-block; margin: .15rem 0 .15rem .35rem; padding: .1rem .4rem; border-radius: 4px; background: var(--accent-soft); }
    time { color: var(--muted); }
    pre { overflow: auto; margin: .35rem 0 .5rem; padding: .5rem; background: var(--accent-soft); }
  `
})
class Host {
  private latestEventId = 0;
  readonly status = signal('Connecting');
  readonly navigate = recordNavigation;
  readonly debugRequested = new URLSearchParams(location.search).get('analyticsDebug') === '1';
  readonly showDebugger = isDevMode() || this.debugRequested;
  readonly events = signal<AnalyticsDebugEvent[]>([]);
  readonly lifecycle = signal<AnalyticsDebugLifecycle | null>(null);

  constructor() {
    if (this.showDebugger) {
      inject(DestroyRef).onDestroy(analytics.subscribeDebug((update) => this.recordDebugUpdate(update)));
    }
    const router = inject(Router);
    router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe((event) => {
        analytics.track('page_view', { source: 'host', page_path: event.urlAfterRedirects.split(/[?#]/, 1)[0] });
      });

    void startDemoAnalytics().then((status) => this.status.set(status));
    analytics.track('host_loaded', { source: 'host', page_path: location.pathname });
  }

  providerLabel(name: string): string {
    return providerLabels.get(name) ?? name;
  }

  private recordDebugUpdate(update: AnalyticsDebugUpdate): void {
    if (update.kind === 'lifecycle') {
      this.lifecycle.set(update);
      return;
    }
    this.events.update((events) => {
      if (events.some((entry) => entry.id === update.id)) {
        return events.map((entry) => entry.id === update.id ? update : entry);
      }
      if (update.id <= this.latestEventId) return events;
      this.latestEventId = update.id;
      return [update, ...events].slice(0, 50);
    });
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
