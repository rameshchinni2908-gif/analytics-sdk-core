import { Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { startDemoAnalytics } from '@analytics-demo/angular-demo/analytics';
import { Page } from './page';

@Component({
  selector: 'fieldshop-products',
  imports: [Page],
  template: `
    <header class="topbar"><div class="topbar-inner">
      <a class="brand" href="/">Fieldshop</a>
      <span class="sdk-status" role="status" [class.ready]="status() === 'Ready'">SDK · {{ status() }}</span>
    </div></header>
    <main class="shell"><fieldshop-products-page /></main>
  `
})
class StandaloneProducts {
  readonly status = signal('Connecting');

  constructor() {
    void startDemoAnalytics().then((status) => this.status.set(status));
  }
}

export default bootstrapApplication(StandaloneProducts);
