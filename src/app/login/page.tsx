'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { getErrorMessage } from '@/lib/domain';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (data.session) {
          router.replace('/');
        }
      })
      .catch((error: unknown) => {
        if (active) setErro(getErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setErro('');

    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      router.replace('/');
      router.refresh();
    } catch (error: unknown) {
      setErro(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-visual" aria-label="Controle de filamentos 3D">
        <div className="login-visual__image">
          <Image
            src="/banner%20(2).png"
            alt=""
            fill
            priority
            sizes="(max-width: 700px) 0px, 55vw"
          />
        </div>
        <div className="login-visual__content">
          <Image src="/logo.png" alt="Logo Controle de Filamentos 3D" width={108} height={108} />
          <h2>Organize hoje.<br />Imprima melhor.</h2>
          <p>Seu espaço para acompanhar filamentos, pesagens e perfis de impressão.</p>
        </div>
      </section>
      <section className="login-form-area">
        <form onSubmit={handleLogin} className="login-form">
          <p className="login-form__eyebrow">Controle de Filamentos 3D</p>
          <h1>Bem-vindo de volta</h1>
          <p className="login-form__intro">Entre com sua conta para acessar seu inventário.</p>
          {erro && <p role="alert" className="login-form__error">{erro}</p>}

          <label htmlFor="email">
            E-mail
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label htmlFor="password">
            Senha
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <button type="submit" disabled={loading}>
            {loading ? 'Entrando...' : 'Entrar no sistema'}
          </button>
        </form>
      </section>
    </main>
  );
}
