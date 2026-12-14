import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { returnTarget, useReturnAfterSignIn } from './returnAfterSignIn.ts';

function Gate({ status }: { status: 'loading' | 'signedOut' | 'signedIn' }) {
  useReturnAfterSignIn(status);
  return (
    <Routes>
      <Route path="/" element={<p>Home</p>} />
      <Route path="/oauth/consent" element={<p>Consent</p>} />
    </Routes>
  );
}

const at = (route: string, status: 'loading' | 'signedOut' | 'signedIn') => render(<MemoryRouter initialEntries={[route]}><Gate status={status} /></MemoryRouter>);

afterEach(() => window.sessionStorage.clear());

describe('coming back to the consent page after signing in', () => {
  it('remembers only a consent address with a request', () => {
    expect(returnTarget('/oauth/consent', '?authorization_id=a1')).toBe('/oauth/consent?authorization_id=a1');
    expect(returnTarget('/oauth/consent', '')).toBeNull();
    expect(returnTarget('/leads/3', '?authorization_id=a1')).toBeNull();
  });

  it('brings a person who signed in from the consent page back to it, once', async () => {
    at('/oauth/consent?authorization_id=a1', 'signedOut').unmount();
    at('/', 'signedIn').unmount();
    expect(window.sessionStorage.length).toBe(0);
    at('/oauth/consent?authorization_id=a1', 'signedOut').unmount();
    at('/', 'signedIn');
    expect(await screen.findByText('Consent')).toBeInTheDocument();
  });

  it('does nothing for other addresses or while loading', () => {
    at('/', 'signedOut').unmount();
    at('/', 'loading').unmount();
    at('/', 'signedIn');
    expect(screen.getByText('Home')).toBeInTheDocument();
  });
});
