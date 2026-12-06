import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import styles from './legal-page.module.css';

export const legalContact = 'matteo.padalinoba@gmail.com';
export const legalOperator = 'MattDev – Matteo Padalino, entrepreneur individuel';

export function ContactLink() {
  return <a href={`mailto:${legalContact}`}>{legalContact}</a>;
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className={styles.section}><h2>{title}</h2>{children}</section>;
}

export default function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return <main className={styles.root}>
    <div className={styles.container}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Nashra, accueil"><Image src="/nashra-mark.png" alt="" width={30} height={30} /> nashra<span>.</span></Link>
        <Link href="/connexion" className={styles.back}>Mon compte</Link>
      </header>
      <article className={styles.article}>
        <div className={styles.hero}><span className={styles.eyebrow}>TRANSPARENCE NASHRA</span><h1>{title}</h1><p>{intro}</p><p className={styles.date}>Version du 6 décembre 2026</p></div>
        {children}
      </article>
      <footer className={styles.footer}><Link href="/">Accueil</Link><Link href="/confidentialite">Confidentialité</Link><Link href="/conditions-utilisation">Conditions d’utilisation</Link><Link href="/aide">Assistance</Link></footer>
    </div>
  </main>;
}
