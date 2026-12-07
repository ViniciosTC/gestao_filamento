'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Boxes, ChartNoAxesCombined, LogOut, Plus, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getErrorMessage } from '@/lib/domain';

const links = [
  { href: '/', label: 'Estoque', icon: Boxes },
  { href: '/perfis', label: 'Perfis', icon: Printer },
  { href: '/relatorios', label: 'Relatórios', icon: ChartNoAxesCombined },
];

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [erro, setErro] = useState('');
  const [saindo, setSaindo] = useState(false);
  const [sessaoVerificada, setSessaoVerificada] = useState(false);

  useEffect(() => {
    if (pathname === '/login') return;

    let active = true;
    void supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (!data.session) {
          router.replace('/login');
          return;
        }
        setSessaoVerificada(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErro(getErrorMessage(error));
        setSessaoVerificada(true);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        router.replace('/login');
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  if (pathname === '/login' || !sessaoVerificada) return null;

  async function handleSair() {
    setSaindo(true);
    setErro('');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace('/login');
    } catch (error: unknown) {
      setErro(getErrorMessage(error));
      setSaindo(false);
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header__inner">
          <Link href="/" className="app-brand" aria-label="Filamento 3D, ir para o estoque">
            <Image src="/icon-192.png" alt="" width={42} height={42} priority />
            <span className="app-brand__text">
              <strong>Filamento <em>3D</em></strong>
              <small>Controle de estoque</small>
            </span>
          </Link>

          <nav className="app-nav" aria-label="Navegação principal">
            {links.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || (href !== '/' && pathname.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`app-nav__link${active ? ' app-nav__link--active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={17} strokeWidth={2} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="app-header__actions">
            <Link href="/novo" className="app-button app-button--primary app-header__add">
              <Plus size={17} />
              <span>Novo filamento</span>
            </Link>
            <button type="button" onClick={handleSair} disabled={saindo} className="app-logout">
              <LogOut size={17} />
              <span>{saindo ? 'Saindo' : 'Sair'}</span>
            </button>
          </div>
        </div>
      </header>
      {erro && <p role="alert" className="app-toast">{erro}</p>}
    </>
  );
}
