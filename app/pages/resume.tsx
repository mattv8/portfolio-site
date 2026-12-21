import Head from 'next/head';
import { ResumePanel } from '@/components/landing/ResumePanel';

export default function ResumePage() {
  return <main id="resume-page" style={{ backgroundColor: '#222', color: 'white', padding: '72px 20px 20px' }}><Head><title>Portfolio | Portal</title></Head><ResumePanel textColor="white" /></main>;
}
