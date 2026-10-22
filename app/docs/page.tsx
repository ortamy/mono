'use client';

import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { Content } from '@/components/docs/Content';
import { Sidebar } from '@/components/docs/Sidebar';
import { PasswordForm } from '@/components/docs/PasswordForm';

interface DocsPageProps {
  initialPage?: string;
}

export default function Page({ initialPage = 'about' }: DocsPageProps) {
  const [password, setPassword] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [isPasswordFormOpen, setIsPasswordFormOpen] = useState(true);
  const [activePage, setActivePage] = useState(initialPage);
  const [sections, setSections] = useState([]);

  useEffect(() => {
    fetch('/data/docs.json')
      .then((res) => res.json())
      .then((data) => setSections(data.sections))
      .catch((err) => console.error('Failed to load docs:', err));
  }, []);

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (password.trim() === 'mono-secret') {
      localStorage.setItem('docsPassword', password);
      setHasPassword(true);
      setIsPasswordFormOpen(false);
    } else {
      setPassword('');
    }
  };

  return (
    <div className="min-h-screen bg-agentos-bg">
      <div className="flex">
        <Sidebar
          sections={sections}
          activePage={activePage}
          setActivePage={setActivePage}
        />

        <main className="flex-1 p-6 overflow-y-auto">
          <Content
            pageId={activePage}
            sections={sections}
          />
        </main>
      </div>
    </div>
  );
}