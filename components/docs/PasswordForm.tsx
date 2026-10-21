'use client';

import * as React from 'react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const CORRECT_PASSWORD = 'mono-secret';

interface PasswordFormProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  hasPassword: boolean;
  setHasPassword: (has: boolean) => void;
}

const PasswordForm: React.FC<PasswordFormProps> = ({
  isOpen,
  setIsOpen,
  hasPassword,
  setHasPassword,
}) => {
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim() === CORRECT_PASSWORD) {
      localStorage.setItem('docsPassword', password);
      setHasPassword(true);
      setIsOpen(false);
    } else {
      setPassword('');
      // Keep form open - don't reset password state
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-zxl z-50 flex items-center justify-center p-4">
      <div className="bg-agentos-card w-full max-w-sm rounded-xl p-8 border border-agentos-line">
        <h3 className="font-medium text-agentos-ink text-center mb-6">Доступ к документации</h3>
        
        {hasPassword && (
          <p className="text-agentos-green text-sm mb-6">
            Доступ разрешен. Вы можете закрыть эту страницу.
          </p>
        )}

        {!hasPassword && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-agentos-muted text-sm mb-2">
                Пароль
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={cn(
                  'h-11 w-full rounded-control border bg-agentos-card px-3 py-2.5 text-[14px] text-agentos-ink placeholder:text-agentos-faint outline-none transition-colors',
                  'focus:border-agentos-ink'
                )}
                required
                autoComplete="off"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className={cn(
                  'inline-flex items-center justify-center rounded-control px-4 py-2 font-medium transition-colors',
                  'bg-agentos-ink text-white hover:bg-agentos-graphite'
                )}
              >
                Войти
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export { PasswordForm };