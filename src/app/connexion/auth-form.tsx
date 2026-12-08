'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck, UserRound, Building2, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { authCallbackUrl } from '@/lib/auth-redirect';
import { BillingFlowLoader } from '@/components/billing-flow-loader';
import { trackNashraEvent } from '@/lib/analytics/events';

type Mode = 'login' | 'signup';

// Avec la confirmation d'email activee, Supabase peut retourner un utilisateur
// fictif pour une adresse deja inscrite. Le tableau identities vide est alors
// un signal de doublon; il ne faut pas promettre un email de confirmation.
// Afficher ce signal constitue un choix UX qui revele l'existence d'un compte.
const SIGNUP_EMAIL_MESSAGE =
  'Si cette adresse peut être utilisée pour un nouveau compte, un e-mail de confirmation vous sera envoyé. ' +
  'Si vous possédez déjà un compte, connectez-vous ou réinitialisez votre mot de passe.';

function isExistingAccountSignupError(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error
    ? (error as { code?: unknown }).code
    : null;
  const message = error instanceof Error ? error.message : String(error);
  return code === 'user_already_exists' || /already registered|already exists|email.*already.*(?:registered|used|exists)/i.test(message);
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/invalid login credentials/i.test(message)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (/email not confirmed/i.test(message)) return 'Confirmez votre adresse e-mail avant de vous connecter.';
  if (/already registered/i.test(message)) return 'Si vous possédez déjà un compte, connectez-vous ou réinitialisez votre mot de passe.';
  if (/password.*(weak|least|short)/i.test(message)) return 'Choisissez un mot de passe plus robuste.';
  if (/rate limit|too many requests|email rate limit/i.test(message)) return 'Trop de tentatives. Réessayez un peu plus tard.';
  return message || 'Une erreur est survenue. Réessayez.';
}

export default function AuthForm({ next = '/dashboard', errorCode }: { next?: string; errorCode?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [business, setBusiness] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [visibleConfirmation, setVisibleConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(errorCode === 'validation' ? 'Le lien de confirmation est invalide ou a expiré. Réessayez.' : '');
  const [googleFeedback, setGoogleFeedback] = useState(errorCode === 'google_cancelled'
    ? 'Connexion Google annulée. Vous pouvez réessayer.'
    : errorCode === 'google' ? 'La connexion Google a échoué. Réessayez ou utilisez votre adresse e-mail.' : '');
  const googleInFlight = useRef(false);
  const [googlePending, setGooglePending] = useState(false);
  const [good, setGood] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [leaving, setLeaving] = useState<'authentication' | 'payment' | null>(null);

  useEffect(() => {
    // A browser back-navigation may restore the page from its back/forward cache.
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted && googleInFlight.current) {
        googleInFlight.current = false;
        setGooglePending(false);
        setBusy(false);
        setLeaving(null);
      }
    }
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  function changeMode(next: Mode) {
    setMode(next);
    setFeedback('');
    setGood(false);
    setAwaitingConfirmation(false);
    setExistingAccount(false);
    setPassword('');
    setConfirmation('');
  }

  async function connectGoogle() {
    if (busy || googleInFlight.current) return;
    googleInFlight.current = true;
    setBusy(true);
    setGooglePending(true);
    setGoogleFeedback('');
    setFeedback('');
    setGood(false);
    setLeaving('authentication');
    try {
      const callback = new URL(authCallbackUrl(window.location.origin, next, 'google'));
      if (/\bNashraDesktopOAuth\/1\b/.test(navigator.userAgent)) {
        callback.searchParams.set('desktop_state', crypto.randomUUID().replaceAll('-', ''));
      }
      const { data, error } = await createClient().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callback.toString(),
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error || !data.url) throw new Error('OAuth initialization failed');
      window.location.assign(data.url);
    } catch {
      setGoogleFeedback('La connexion Google est indisponible. Réessayez ou utilisez votre adresse e-mail.');
      googleInFlight.current = false;
      setGooglePending(false);
      setLeaving(null);
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFeedback('');
    setGood(false);
    setExistingAccount(false);

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setFeedback('Indiquez votre nom (au moins 2 caractères).');
        return;
      }
      if (password.length < 8) {
        setFeedback('Le mot de passe doit contenir au moins 8 caractères.');
        return;
      }
      if (password !== confirmation) {
        setFeedback('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    setBusy(true);
    setLeaving('authentication');
    try {
      const supabase = createClient();
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setLeaving(next.startsWith('/abonnement?') ? 'payment' : 'authentication');
        router.replace(next);
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: authCallbackUrl(window.location.origin, next, 'email'),
            data: { full_name: name.trim(), company_name: business.trim() },
          },
        });
        // Supabase peut renvoyer { error: null, user: { identities: [] } }
        // pour une adresse deja associee a un compte confirme.
        const alreadyRegistered = isExistingAccountSignupError(error) ||
          data.user?.identities?.length === 0;
        if (alreadyRegistered) {
          setLeaving(null);
          setGood(false);
          setExistingAccount(true);
          setAwaitingConfirmation(true);
          setFeedback('Cette adresse e-mail est déjà utilisée.');
          return;
        }
        if (error) throw error;
        trackNashraEvent('sign_up_requested', { method: 'email' });
        if (!data.session) {
          setLeaving(null);
          setGood(true);
          setAwaitingConfirmation(true);
          setFeedback(SIGNUP_EMAIL_MESSAGE);
        } else {
          setLeaving(next.startsWith('/abonnement?') ? 'payment' : 'authentication');
          router.replace(next);
          router.refresh();
        }
      }
    } catch (error) {
      setLeaving(null);
      setFeedback(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  async function forgotPassword() {
    if (busy) return;
    if (!email.trim()) {
      setFeedback('Saisissez votre adresse e-mail avant de demander un lien de réinitialisation.');
      setGood(false);
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reinitialiser`,
      });
      if (error) throw error;
      setGood(true);
      setFeedback('Si un compte correspond à cette adresse, un lien de réinitialisation vous a été envoyé.');
    } catch (error) {
      setGood(false);
      setFeedback(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="n8-auth">
      {leaving && <BillingFlowLoader step={leaving} title={leaving === 'payment' ? 'Connexion réussie, préparation de votre offre…' : 'Connexion sécurisée en cours…'} />}
      <button type="button" className="n8-google" onClick={() => void connectGoogle()} disabled={busy} aria-busy={googlePending}>
        <span className="n8-google-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="18" height="18" focusable="false">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.59l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.96c-.58 2.96-2.23 5.48-4.74 7.18l7.73 6C44.46 38.03 46.98 31.9 46.98 24.55Z" />
            <path fill="#FBBC05" d="M10.53 28.59A14.41 14.41 0 0 1 9.75 24c0-1.59.28-3.13.77-4.59l-7.98-6.19A24 24 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6C30.03 37.67 27.25 38.5 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.5 42.62 14.61 48 24 48Z" />
          </svg>
        </span>
        <span>{googlePending ? 'Connexion en cours…' : 'Continuer avec Google'}</span>
      </button>
      {googleFeedback && <div className="n8-message bad" role="alert"><AlertCircle size={17} /><span>{googleFeedback}</span></div>}

      <div className="n8-divider"><span>ou continuer avec une adresse e-mail</span></div>
      <div className="n8-tabs" role="group" aria-label="Choisissez une action">
        <button type="button" className={mode === 'login' ? 'active' : ''} aria-pressed={mode === 'login'} onClick={() => changeMode('login')}>Connexion</button>
        <button type="button" className={mode === 'signup' ? 'active' : ''} aria-pressed={mode === 'signup'} onClick={() => changeMode('signup')}>Créer un compte</button>
      </div>

      {awaitingConfirmation && mode === 'signup' ? (
        <div
          className="n8-confirmed"
          role={existingAccount ? 'alert' : 'status'}
          style={existingAccount ? { background: 'rgba(245, 158, 11, 0.07)', borderColor: 'rgba(245, 158, 11, 0.35)' } : undefined}
        >
          <div className="n8-confirmed-icon" style={existingAccount ? { background: 'rgba(245, 158, 11, 0.15)', color: '#f3c16b' } : undefined}>
            {existingAccount ? <AlertCircle size={25} /> : <Mail size={25} />}
          </div>
          <h3>{existingAccount ? 'Cette adresse e-mail est déjà utilisée' : 'Vérifiez votre adresse e-mail'}</h3>
          <p>{existingAccount ? 'Un compte Nashra existe déjà avec cette adresse. Connectez-vous ou récupérez votre mot de passe pour y accéder.' : feedback}</p>
          <span className="n8-email-recap">{email}</span>
          {!existingAccount && <p className="n8-note">Vous avez déjà un compte ? Retrouvez votre accès sans refaire une inscription.</p>}
          <button type="button" className="n8-secondary" onClick={() => changeMode('login')}>Se connecter <ArrowRight size={16} /></button>
          <button
            type="button"
            className="n8-link"
            style={{ marginTop: 12 }}
            onClick={() => { changeMode('login'); void forgotPassword(); }}
            disabled={busy}
          >
            Mot de passe oublié ?
          </button>
        </div>
      ) : (
        <form className="n8-form" onSubmit={e => void submit(e)}>
          {mode === 'signup' && (
            <>
              <label htmlFor="n8-name">Nom complet <span className="n8-required">*</span></label>
              <div className="n8-input"><UserRound size={18} /><input id="n8-name" name="name" autoComplete="name" placeholder="Votre nom et prénom" value={name} onChange={e => setName(e.target.value)} maxLength={90} required minLength={2} /></div>
              <label htmlFor="n8-business">Entreprise <span className="n8-optional">(facultatif)</span></label>
              <div className="n8-input"><Building2 size={18} /><input id="n8-business" name="organization" autoComplete="organization" placeholder="Nom de votre activité" value={business} onChange={e => setBusiness(e.target.value)} maxLength={100} /></div>
            </>
          )}
          <label htmlFor="n8-email">Adresse e-mail <span className="n8-required">*</span></label>
          <div className="n8-input"><Mail size={18} /><input id="n8-email" name="email" type="email" autoComplete="email" inputMode="email" spellCheck={false} placeholder="vous@exemple.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>

          <div className="n8-labelrow"><label htmlFor="n8-password">Mot de passe <span className="n8-required">*</span></label>{mode === 'login' && <button type="button" className="n8-link" onClick={() => void forgotPassword()} disabled={busy}>Mot de passe oublié ?</button>}</div>
          <div className="n8-input"><LockKeyhole size={18} /><input id="n8-password" name="password" type={visible ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? '8 caractères minimum' : 'Votre mot de passe'} value={password} onChange={e => setPassword(e.target.value)} minLength={mode === 'signup' ? 8 : undefined} required /><button type="button" aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={() => setVisible(x => !x)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
          {mode === 'signup' && (
            <>
              <div className="n8-password-hint"><Check size={14} className={password.length >= 8 ? 'valid' : ''} /> 8 caractères minimum</div>
              <label htmlFor="n8-confirm">Confirmer le mot de passe <span className="n8-required">*</span></label>
              <div className="n8-input"><LockKeyhole size={18} /><input id="n8-confirm" name="confirm-password" type={visibleConfirmation ? 'text' : 'password'} autoComplete="new-password" placeholder="Retapez votre mot de passe" value={confirmation} onChange={e => setConfirmation(e.target.value)} required /><button type="button" aria-label={visibleConfirmation ? 'Masquer la confirmation' : 'Afficher la confirmation'} onClick={() => setVisibleConfirmation(x => !x)}>{visibleConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
              {confirmation.length > 0 && <div className={`n8-password-hint ${confirmation === password ? 'match' : 'no-match'}`}>{confirmation === password ? 'Les mots de passe correspondent.' : 'Les mots de passe ne correspondent pas encore.'}</div>}
            </>
          )}
          {feedback && <div className={`n8-message ${good ? 'good' : 'bad'}`} role="status">{good ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}<span>{feedback}</span></div>}
          <button type="submit" className="n8-submit" disabled={busy}>
            {busy ? <LoaderCircle size={18} className="tg-spin" /> : <ArrowRight size={18} />}
            {mode === 'login' ? 'Se connecter' : 'Créer mon espace Nashra'}
          </button>
          {mode === 'signup' && <p className="n8-note">Un e-mail de confirmation peut être nécessaire avant votre première connexion.</p>}
        </form>
      )}
      <div className="n8-secure"><ShieldCheck size={16} /> Connexion sécurisée par Supabase</div>
    </div>
  );
}
