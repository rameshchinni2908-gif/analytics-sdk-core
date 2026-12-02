export class ScriptLoader {
  private readonly scripts = new Map<string, Promise<void>>();

  load(url: string, integrity?: string): Promise<void> {
    const key = url + '\n' + (integrity ?? '');
    const existing = this.scripts.get(key);
    if (existing) return existing;

    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    if (integrity) {
      script.integrity = integrity;
      script.crossOrigin = 'anonymous';
    }

    const loading = new Promise<void>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        this.scripts.delete(key);
        reject(new Error('Analytics script failed to load'));
      };
      const timer = setTimeout(fail, 8000);
      script.onerror = fail;
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      document.head.append(script);
    });
    this.scripts.set(key, loading);
    return loading;
  }
}
