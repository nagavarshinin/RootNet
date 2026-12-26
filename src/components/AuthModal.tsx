import React, { useState } from 'react';
import { Modal } from './Modal';
import { useAuth } from '../context/useAuth';
import type { UserRole } from '../types/domain';

export const AuthModal: React.FC = () => {
  const { isAuthModalOpen, closeAuthModal, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('owner');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ email, password, name, role });
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (demoEmail: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword('rootnet123');
    setError(null);
  };

  return (
    <Modal
      isOpen={isAuthModalOpen}
      onClose={closeAuthModal}
      title={mode === 'login' ? 'Sign In to RootNet' : 'Create RootNet Account'}
    >
      <div className="space-y-4">
        <div className="flex bg-bg-primary p-1 rounded-pill border border-border-subtle">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 py-1.5 rounded-pill text-xs font-bold transition-colors ${mode === 'login' ? 'bg-accent-primary text-bg-primary' : 'text-text-secondary'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); }}
            className={`flex-1 py-1.5 rounded-pill text-xs font-bold transition-colors ${mode === 'register' ? 'bg-accent-primary text-bg-primary' : 'text-text-secondary'}`}
          >
            Register
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3.5 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
                />
              </div>
              <div>
                <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3.5 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
                >
                  <option value="owner">Vehicle Owner</option>
                  <option value="service">Service Center</option>
                  <option value="oem">OEM Manufacturer</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@rootnet.local"
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3.5 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
            />
          </div>

          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3.5 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
            />
          </div>

          {error && <p className="text-xs text-status-critical font-semibold">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity disabled:opacity-50"
          >
            {submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="pt-3 border-t border-border-subtle space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
            Local Dev Accounts (password: rootnet123)
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => quickFill('oem@rootnet.local')}
              className="px-2 py-1.5 rounded-lg bg-bg-primary border border-border-subtle text-[11px] font-bold text-text-primary hover:border-accent-primary"
            >
              OEM
            </button>
            <button
              type="button"
              onClick={() => quickFill('service@rootnet.local')}
              className="px-2 py-1.5 rounded-lg bg-bg-primary border border-border-subtle text-[11px] font-bold text-text-primary hover:border-accent-primary"
            >
              Service
            </button>
            <button
              type="button"
              onClick={() => quickFill('owner@rootnet.local')}
              className="px-2 py-1.5 rounded-lg bg-bg-primary border border-border-subtle text-[11px] font-bold text-text-primary hover:border-accent-primary"
            >
              Owner
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
