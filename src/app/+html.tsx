import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="de">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>Preiso – Lokal &amp; Online Preisvergleich für Deutschland</title>
        <meta
          name="description"
          content="Vergleiche Supermarkt-, Drogerie-, Baumarkt-, Elektronik- und Online-Preise inklusive Versand direkt für deine Postleitzahl."
        />
        <meta name="robots" content="index, follow" />
        <meta name="geo.region" content="DE" />
        <meta name="geo.placename" content="Deutschland" />
        <meta name="theme-color" content="#0E9F6E" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Preiso" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="de_DE" />
        <meta property="og:site_name" content="Preiso" />
        <meta property="og:title" content="Preiso – Lokal & Online Preisvergleich" />
        <meta
          property="og:description"
          content="Alle Preise vor Ort & online inkl. Versand für deine Postleitzahl – mit Smart-Einkaufszettel und Kassenbon-Scanner."
        />
        <meta property="og:image" content="https://www.preiso.app/assets/preiso-og.png" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
