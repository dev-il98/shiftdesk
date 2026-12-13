import { FormEvent, useState } from 'react';
import { api, setToken } from './api';
import type { User } from './types';

export function Login({ onSignedIn }: { onSignedIn: (u: User, tz: string) => void }) {
  const [email, setEmail] = useState('manager@shiftdesk.test');
  const [password, setPassword] = useState('Passw0rd!');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.login(email, password);
      setToken(r.token);
      onSignedIn(r.user, r.timezone);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login panel" onSubmit={submit}>
      <h1 className="brand">ShiftDesk</h1>
      <p className="muted">Sign in to see the roster and your hours.</p>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
      <p className="error" role="alert">{error}</p>
      <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <p className="muted small">Demo accounts after seeding: manager@, admin@, aarav@shiftdesk.test, all with password Passw0rd!</p>
    </form>
  );
}
