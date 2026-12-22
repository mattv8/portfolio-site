import type { GetServerSideProps } from 'next';

interface TurnstilePageProps { siteKey: string }

export const getTurnstileSiteKeyProps: GetServerSideProps<TurnstilePageProps> = async () => ({
  props: { siteKey: process.env.TURNSTILE_SITE_KEY?.trim() ?? '' },
});
