import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, apiBase, providerNames, request, type AppFields, type Application, type Provider, type ProviderFields, type ProviderType, type Rule, type RuleFields, type SavedConfig, type Session } from './api';
import './styles.css';

const sessionKey = 'analytics-console-session';
const providerTypes = Object.keys(providerNames) as ProviderType[];
const initialApp: AppFields = { name: '', type: 'web', env: 'development', description: '' };
const initialProvider: ProviderFields = { name: providerNames['google-analytics'], type: 'google-analytics', enabled: false, priority: 1, config: {} };
const initialRule: RuleFields = { eventPattern: '', providers: [], enabled: true, includeDefaults: false };
const tabs = ['Providers', 'Routing', 'Saved configuration'] as const;
type Tab = typeof tabs[number];
type Editor = { kind: 'application'; value?: Application } | { kind: 'provider'; value?: Provider } | { kind: 'rule'; value?: Rule };
type Mutation = (path: string, method: string, data?: object) => Promise<void>;

function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
    return typeof session?.token === 'string' && typeof session?.user?.email === 'string' ? session : null;
  } catch { return null; }
}

function SignIn({ onLogin }: { onLogin: (session: Session) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const fields = new FormData(event.currentTarget);
    try { onLogin(await request('/auth/login', undefined, 'POST', Object.fromEntries(fields))); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <main className="login-layout">
    <div className="login-intro">
      <div className="brand"><span className="brand-mark" aria-hidden="true" />Analytics Console</div>
      <h1>Manage analytics across your apps</h1>
      <p>Connect providers and choose where each event is sent.</p>
    </div>
    <form className="panel login-form" onSubmit={submit}>
      <h2>Sign in</h2>
      <label>Email address<input name="email" type="email" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>;
}

function Console({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [apps, setApps] = useState<Application[]>([]);
  const [selected, setSelected] = useState('');
  const [tab, setTab] = useState<Tab>('Providers');
  const [config, setConfig] = useState<SavedConfig | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{ label: string; path: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function report(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) onLogout();
    else setError((cause as Error).message);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    request<Application[]>('/applications', session.token, 'GET', undefined, controller.signal).then((items) => {
      setApps(items);
      setSelected((current) => items.some((app) => app.id === current) ? current : (items[0]?.id ?? ''));
    }).catch((cause) => { if (!controller.signal.aborted) report(cause); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session.token, revision]);

  const app = apps.find(({ id }) => id === selected);
  const base = `/applications/${selected}`;
  useEffect(() => {
    setConfig(null);
    if (!selected) return;
    const controller = new AbortController();
    request<SavedConfig>(`${base}/config`, session.token, 'GET', undefined, controller.signal)
      .then(setConfig).catch((cause) => { if (!controller.signal.aborted) report(cause); });
    return () => controller.abort();
  }, [base, selected, session.token, revision]);

  async function mutate(path: string, method: string, data?: object) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await request<Application | undefined>(path, session.token, method, data);
      if (path === '/applications' && result?.id) setSelected(result.id);
      if (path === base && method === 'DELETE') setSelected('');
      setEditor(null);
      setPendingRemoval(null);
      setMessage(method === 'DELETE' ? 'Removed.' : 'Saved.');
      setRevision((current) => current + 1);
    } catch (cause) { report(cause); }
    finally { setBusy(false); }
  }

  const sdkUrl = app && `${apiBase || window.location.origin}/api/config/${encodeURIComponent(app.guid)}/sdk`;
  const currentConfig = config?.application.id === selected ? config : null;

  function openEditor(next: Editor) {
    setPendingRemoval(null);
    setError('');
    setMessage('');
    setEditor(next);
  }

  return <>
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true" />Analytics Console</div>
      <div className="account"><span>{session.user.email}</span><button onClick={onLogout}>Sign out</button></div>
    </header>
    <main className="layout">
      <aside className="sidebar">
        <div className="sidebar-title"><h2>Applications</h2><button aria-label="Add application" disabled={busy} onClick={() => openEditor({ kind: 'application' })}>+</button></div>
        {loading && apps.length === 0 && <p className="subtle">Loading applications…</p>}
        <nav aria-label="Applications">
          {apps.map((item) => <button className="app-link" key={item.id} disabled={busy} aria-current={item.id === selected ? 'true' : undefined}
            onClick={() => { setSelected(item.id); setEditor(null); setPendingRemoval(null); setTab('Providers'); setError(''); setMessage(''); }}>
            <span>{item.name}</span><small>{item.env}</small>
          </button>)}
        </nav>
      </aside>
      <div className="workspace">
        {app ? <div className="page-title"><div>
          <div className="eyebrow">{app.type} / {app.env}</div><h1>{app.name}</h1>
          {app.description && <p className="subtle">{app.description}</p>}
        </div><div className="actions">
          <button disabled={busy} onClick={() => openEditor({ kind: 'application', value: app })}>Edit application</button>
          <button className="danger" disabled={busy} onClick={() => setPendingRemoval({ label: app.name, path: base })}>Delete</button>
        </div></div> : <h1>Applications</h1>}

        {error && <p className="error feedback" role="alert">{error}</p>}
        {message && <p className="success feedback" role="status">{message}</p>}
        {pendingRemoval && <div className="panel editor"><h2>Delete {pendingRemoval.label}?</h2>
          <div className="actions"><button disabled={busy} onClick={() => setPendingRemoval(null)}>Cancel</button>
            <button className="danger-filled" disabled={busy} onClick={() => void mutate(pendingRemoval.path, 'DELETE')}>Confirm deletion</button></div></div>}

        {editor?.kind === 'application' && <ApplicationForm key={editor.value?.id ?? 'new-app'} value={editor.value} busy={busy} cancel={() => setEditor(null)} save={mutate} />}
        {!app && !loading && <div className="panel empty"><p>Create an application to manage its providers and routing.</p><button className="primary" onClick={() => openEditor({ kind: 'application' })}>Add application</button></div>}

        {app && <>
          <nav className="tab-row" aria-label="Application settings">
            {tabs.map((item) => <button key={item} aria-current={item === tab ? 'page' : undefined} disabled={busy}
              onClick={() => { setTab(item); if (editor?.kind !== 'application') setEditor(null); setPendingRemoval(null); }}>{item}</button>)}
          </nav>
          {!currentConfig && !error && <p className="subtle" role="status">Loading configuration…</p>}
          {currentConfig && tab === 'Providers' && <>
            <Section title="Analytics providers" description="Connect GA4 and Mixpanel, then enable the destinations that should receive events." action={
              <button className="primary" disabled={busy || providerTypes.every((type) => currentConfig.providers.some((provider) => provider.type === type))} onClick={() => openEditor({ kind: 'provider' })}>Add provider</button>
            }>
              {currentConfig.providers.length === 0 && <div className="panel empty">No providers configured.</div>}
              <div className="providers-grid">{currentConfig.providers.map((provider) => <article className="panel provider" key={provider.id}>
                <div className="provider-heading"><span className={`provider-mark ${provider.type}`} aria-hidden="true">{provider.type === 'mixpanel' ? 'M' : 'G'}</span>
                  <div><h3>{provider.name}</h3><p className="subtle">{providerNames[provider.type]}</p></div>
                  <span className={`status ${provider.enabled ? 'enabled' : ''}`}>{provider.enabled ? 'Enabled' : 'Disabled'}</span>
                </div>
                <p className="provider-id">{provider.config.measurementId || provider.config.token || 'Identifier required'}</p>
                <div className="actions"><button disabled={busy} onClick={() => openEditor({ kind: 'provider', value: provider })}>Edit</button>
                  <button disabled={busy || (!provider.enabled && !(provider.config.measurementId || provider.config.token))}
                    onClick={() => void mutate(`/providers/${provider.id}/toggle`, 'PATCH', { enabled: !provider.enabled })}>{provider.enabled ? 'Disable' : 'Enable'}</button>
                  <button className="danger" disabled={busy} onClick={() => setPendingRemoval({ label: provider.name, path: `/providers/${provider.id}` })}>Remove</button></div>
              </article>)}</div>
            </Section>
            {editor?.kind === 'provider' && <ProviderForm key={editor.value?.id ?? 'new-provider'} value={editor.value} existing={currentConfig.providers} busy={busy} cancel={() => setEditor(null)} save={mutate} base={base} />}
          </>}
          {currentConfig && tab === 'Routing' && <>
            <Section title="Event routing" description="Use exact names or * wildcards. Unmatched events go to every enabled provider." action={
              <button className="primary" disabled={busy} onClick={() => openEditor({ kind: 'rule' })}>Add rule</button>
            }>
              {currentConfig.routing.length ? <div className="panel routing-list">{currentConfig.routing.map((rule) => <article className="rule" key={rule.id}>
                <div><h3><code>{rule.eventPattern}</code></h3><p className="subtle">{rule.includeDefaults ? 'All enabled providers' : rule.providers.map((id) => providerNames[id]).join(', ') || 'No providers'}</p></div>
                <span className={`status ${rule.enabled ? 'enabled' : ''}`}>{rule.enabled ? 'Enabled' : 'Disabled'}</span>
                <div className="actions"><button disabled={busy} onClick={() => openEditor({ kind: 'rule', value: rule })}>Edit</button>
                  <button className="danger" disabled={busy} onClick={() => setPendingRemoval({ label: rule.eventPattern, path: `${base}/routing/${rule.id}` })}>Remove</button></div>
              </article>)}</div> : <div className="panel empty">No routing rules configured.</div>}
            </Section>
            {editor?.kind === 'rule' && <RuleForm key={editor.value?.id ?? 'new-rule'} value={editor.value} busy={busy} cancel={() => setEditor(null)} save={mutate} base={base} />}
          </>}
          {currentConfig && tab === 'Saved configuration' && <Section title="Saved configuration" description="Applications load routing changes the next time the SDK fetches configuration.">
            <div className="panel saved-config"><h3>Public SDK configuration URL</h3><a href={sdkUrl} target="_blank" rel="noreferrer">{sdkUrl}</a>
              <pre>{JSON.stringify(currentConfig, null, 2)}</pre>
            </div>
          </Section>}
        </>}
      </div>
    </main>
  </>;
}

function Section({ title, description, action, children }: { title: string; description: string; action?: ReactNode; children: ReactNode }) {
  return <section><div className="section-heading"><div><h2>{title}</h2><p className="subtle">{description}</p></div>{action}</div>{children}</section>;
}

type FormActions = { busy: boolean; cancel: () => void; save: Mutation };

function FormFooter({ busy, cancel }: Pick<FormActions, 'busy' | 'cancel'>) {
  return <div className="actions"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    <button type="button" disabled={busy} onClick={cancel}>Cancel</button></div>;
}

function ApplicationForm({ value, busy, cancel, save }: FormActions & { value?: Application }) {
  return <form className="panel editor" onSubmit={(event) => {
    event.preventDefault();
    void save(value ? `/applications/${value.id}` : '/applications', value ? 'PUT' : 'POST', Object.fromEntries(new FormData(event.currentTarget)));
  }}>
    <h2>{value ? 'Edit application' : 'New application'}</h2>
    <label>Name<input name="name" defaultValue={value?.name ?? initialApp.name} required maxLength={100} /></label>
    <div className="field-pair">
      <label>Type<input name="type" defaultValue={value?.type ?? initialApp.type} required maxLength={40} /></label>
      <label>Environment<input name="env" defaultValue={value?.env ?? initialApp.env} required maxLength={40} /></label>
    </div>
    <label>Description<textarea name="description" defaultValue={value?.description ?? initialApp.description} maxLength={500} rows={2} /></label>
    <FormFooter busy={busy} cancel={cancel} />
  </form>;
}

function ProviderForm({ value, existing, base, busy, cancel, save }: FormActions & { value?: Provider; existing: Provider[]; base: string }) {
  const available = providerTypes.filter((type) => type === value?.type || !existing.some((provider) => provider.type === type));
  const defaultType = value?.type ?? available[0] ?? initialProvider.type;
  const [type, setType] = useState<ProviderType>(defaultType);
  const [name, setName] = useState(value?.name ?? providerNames[defaultType]);
  const [enabled, setEnabled] = useState(value?.enabled ?? initialProvider.enabled);

  return <form className="panel editor" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const config = type === 'google-analytics'
      ? { measurementId: String(data.get('measurementId')) }
      : { token: String(data.get('token')), region: String(data.get('region')) };
    void save(value ? `/providers/${value.id}` : `${base}/providers`, value ? 'PUT' : 'POST', {
      type, name, enabled, priority: Number(data.get('priority')), config,
    });
  }}>
    <h2>{value ? 'Edit provider' : 'New provider'}</h2>
    <div className="field-pair">
      <label>Provider<select value={type} disabled={Boolean(value)} onChange={(event) => {
        const next = event.target.value as ProviderType;
        setType(next);
        if (name === providerNames[type]) setName(providerNames[next]);
      }}>{available.map((id) => <option key={id} value={id}>{providerNames[id]}</option>)}</select></label>
      <label>Name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
    </div>
    {type === 'google-analytics' ? <label>Measurement ID<input name="measurementId" placeholder="G-…" required={enabled} maxLength={40} defaultValue={value?.config.measurementId} /></label>
      : <div className="field-pair"><label>Project token<input name="token" required={enabled} maxLength={128} defaultValue={value?.config.token} /></label>
        <label>Region<select name="region" defaultValue={value?.config.region ?? 'us'}><option value="us">US</option><option value="eu">EU</option><option value="in">India</option></select></label></div>}
    <label>Priority<input name="priority" type="number" min="0" max="1000" required defaultValue={value?.priority ?? initialProvider.priority} /></label>
    <label className="check"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Enable provider</label>
    <FormFooter busy={busy} cancel={cancel} />
  </form>;
}

function RuleForm({ value, base, busy, cancel, save }: FormActions & { value?: Rule; base: string }) {
  return <form className="panel editor" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(value ? `${base}/routing/${value.id}` : `${base}/routing`, value ? 'PUT' : 'POST', {
      eventPattern: data.get('eventPattern'), providers: data.getAll('providers'), enabled: data.has('enabled'), includeDefaults: data.has('includeDefaults'),
    });
  }}>
    <h2>{value ? 'Edit routing rule' : 'New routing rule'}</h2>
    <label>Event pattern<input name="eventPattern" required maxLength={100} placeholder="product_*" defaultValue={value?.eventPattern ?? initialRule.eventPattern} /></label>
    <fieldset><legend>Destinations</legend>{providerTypes.map((type) => <label key={type} className="check">
      <input name="providers" value={type} type="checkbox" defaultChecked={(value?.providers ?? initialRule.providers).includes(type)} />{providerNames[type]}</label>)}</fieldset>
    <label className="check"><input name="includeDefaults" type="checkbox" defaultChecked={value?.includeDefaults ?? initialRule.includeDefaults} /> Include all enabled providers</label>
    <label className="check"><input name="enabled" type="checkbox" defaultChecked={value?.enabled ?? initialRule.enabled} /> Enable rule</label>
    <FormFooter busy={busy} cancel={cancel} />
  </form>;
}

function App() {
  const [session, setSession] = useState(readSession);
  function login(value: Session) {
    sessionStorage.setItem(sessionKey, JSON.stringify(value));
    setSession(value);
  }
  function logout() {
    sessionStorage.removeItem(sessionKey);
    setSession(null);
  }
  return session ? <Console session={session} onLogout={logout} /> : <SignIn onLogin={login} />;
}

createRoot(document.getElementById('root')!).render(<App />);
