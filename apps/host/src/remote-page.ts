import { NgComponentOutlet } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal, type Type } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadRemotePage, type RemoteName } from './federation';

@Component({
  selector: 'fieldshop-remote-page',
  imports: [NgComponentOutlet, RouterLink],
  template: `
    @if (page(); as view) {
      <ng-container *ngComponentOutlet="view" />
    } @else if (failed()) {
      <section class="panel remote-message" role="alert">
        <h1>{{ title }} is unavailable</h1>
        <p>The remote application could not load. Try again or return to the overview.</p>
        <div class="actions">
          <button type="button" class="button" (click)="load()">Try again</button>
          <a class="button secondary" routerLink="/">Overview</a>
        </div>
      </section>
    } @else {
      <p class="panel remote-message" role="status">Loading {{ title.toLowerCase() }}…</p>
    }
  `
})
export class RemotePage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly page = signal<Type<unknown> | null>(null);
  readonly failed = signal(false);
  readonly title = this.route.snapshot.title ?? 'Remote';
  private readonly remote = this.route.snapshot.data['remote'] as RemoteName;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.failed.set(false);
    try {
      const page = await loadRemotePage(this.remote);
      if (!this.destroy.destroyed) this.page.set(page);
    } catch (error) {
      console.warn(`Fieldshop remote ${this.remote} did not load.`, error);
      if (!this.destroy.destroyed) this.failed.set(true);
    }
  }
}
