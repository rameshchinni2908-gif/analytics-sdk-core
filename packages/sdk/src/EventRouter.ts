import type { RoutingRule } from './Configuration.js';
import type { ProviderInterface } from './Provider.js';

export function normalizeProviderName(name: string): string {
  return name === 'ga4' ? 'google-analytics' : name;
}

export class EventRouter {
  private rules: Array<{ rule: RoutingRule; matches: (name: string) => boolean }> = [];

  setRules(rules: RoutingRule[]): void {
    this.rules = rules.filter(rule => rule.enabled !== false).map(rule => {
      const [prefix, ...parts] = rule.eventPattern.split('*');
      if (parts.length === 0) return { rule, matches: (name: string) => name === prefix };
      const suffix = parts.pop() ?? '';
      return {
        rule,
        matches(name: string) {
          if (prefix.length + suffix.length > name.length ||
              !name.startsWith(prefix) || !name.endsWith(suffix)) return false;
          const middle = name.slice(prefix.length, name.length - suffix.length);
          let offset = 0;
          for (const part of parts) {
            const index = middle.indexOf(part, offset);
            if (index === -1) return false;
            offset = index + part.length;
          }
          return true;
        },
      };
    });
  }

  select(event: string, available: ProviderInterface[], onMatch?: (rules: RoutingRule[]) => void): ProviderInterface[] {
    const matches = this.rules.filter(route => route.matches(event));
    onMatch?.(matches.map(({ rule }) => rule));
    if (matches.length === 0 || matches.some(({ rule }) => rule.includeDefaults)) return available;

    const names = new Set(matches.flatMap(({ rule }) => rule.providers.map(normalizeProviderName)));
    return available.filter(provider => names.has(normalizeProviderName(provider.name)));
  }
}
