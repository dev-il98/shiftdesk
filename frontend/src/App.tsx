import { useCallback, useEffect, useState } from 'react';
import { api, hasToken, setToken, setUnauthorizedHandler } from './api';
import { ClockCard } from './ClockCard';
import { Hours } from './Hours';
import { Login } from './Login';
import { Roster } from './Roster';
import { ThemeToggle } from './ThemeToggle';
import type { User } from './types';

type Tab = 'roster' | 'hours';

export function App() {
  const [session, setSession] = useState<{ user: User; tz: string } | null>(null);
  const [booting, setBooting] = useState(hasToken());
  const [tab, setTab] = useState<Tab>('roster');

  const signOut = useCallback(() => { setToken(null); setSession(null); }, []);
  useEffect(() => setUnauthorizedHandler(signOut), [signOut]);

  useEffect(() => {
    if (!hasToken()) return;
    api.me().then((r) => setSession({ user: r.user, tz: r.timezone })).catch(() => setToken(null)).finally(() => setBooting(false));
  }, []);

  if (booting) return <p className="boot">Loading…</p>;
  if (!session) return (
    <>
      <div className="floating-theme"><ThemeToggle /></div>
      <Login onSignedIn={(user, tz) => setSession({ user, tz })} />
    </>
  );

  const { user, tz } = session;
  return (
    <>
      <header className="topbar">
        <h1 className="brand">ShiftDesk</h1>
        <nav className="tabs" aria-label="Sections">
          <button aria-current={tab === 'roster' ? 'page' : undefined} onClick={() => setTab('roster')}>Roster</button>
          <button aria-current={tab === 'hours' ? 'page' : undefined} onClick={() => setTab('hours')}>Hours</button>
        </nav>
        <div className="topbar-right">
          <ThemeToggle />
          <span className="who">{user.name} <span className="role">{user.role}</span></span>
          <button className="btn quiet" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main>
        <ClockCard tz={tz} />
        {tab === 'roster' ? <Roster me={user} tz={tz} /> : <Hours me={user} tz={tz} />}
      </main>
    </>
  );
}
