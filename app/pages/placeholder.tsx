import Head from 'next/head';
import { pageTitle } from '@/lib/page-title';
import { PlaceholderPanel } from '@/components/landing/PlaceholderPanel';

export default function PlaceholderPage() {
  return <main id="placeholder-page"><Head><title>{pageTitle('Under construction')}</title></Head><PlaceholderPanel /></main>;
}
