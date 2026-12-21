import Head from 'next/head';
import { ProgrammingPanel } from '@/components/landing/ProgrammingPanel';
import styles from '@/styles/Landing.module.css';

export default function ProgrammingPage() {
  return <main id="programming-page" className={styles.landingRoot} style={{ paddingTop: 72, boxSizing: 'border-box' }}><Head><title>Portfolio | Portal</title></Head><ProgrammingPanel /></main>;
}
