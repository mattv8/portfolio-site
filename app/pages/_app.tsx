import type { AppProps } from 'next/app';
import Head from 'next/head';
import { Montserrat } from 'next/font/google';
import AppShell from '@/components/layout/AppShell';
import '@/styles/all.css';
import '@/styles/hexagons.css';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['700'],
  style: ['normal', 'italic'],
  variable: '--font-montserrat',
});

export default function App({ Component, pageProps }: AppProps) {
  return <><Head><meta name="viewport" content="width=device-width, initial-scale=1.0" /></Head><AppShell fontClassName={montserrat.variable}><Component {...pageProps} /></AppShell></>;
}
