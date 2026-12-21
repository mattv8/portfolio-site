import { Head, Html, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <meta charSet="utf-8" />
        <meta name="author" content="Matthew P. Visnovsky" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
