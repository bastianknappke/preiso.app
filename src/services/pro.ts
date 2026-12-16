export type ProBillingCycle = 'monthly' | 'yearly';

export interface ProPlanSpec {
  id: ProBillingCycle;
  storeProductId: string;
  label: string;
  plannedPriceLabel: string;
  savingsBadge?: string;
}

export const STANDARD_RADIUS_OPTIONS = [5, 10, 20] as const;
export const PRO_RADIUS_OPTIONS = [5, 10, 20, 35, 50] as const;

export const PRO_PLANS: readonly ProPlanSpec[] = [
  {
    id: 'yearly',
    storeProductId: 'preiso_pro_yearly',
    label: 'Jahres-Option',
    plannedPriceLabel: 'In-App-Abo vorbereitet (2 Monate sparen)',
    savingsBadge: 'Beliebt',
  },
  {
    id: 'monthly',
    storeProductId: 'preiso_pro_monthly',
    label: 'Monats-Option',
    plannedPriceLabel: 'In-App-Abo vorbereitet (flexibel)',
  },
];

export const PRO_BENEFITS: readonly {
  icon: 'ban-outline' | 'locate-outline' | 'receipt-outline' | 'sparkles-outline';
  title: string;
  description: string;
}[] = [
  {
    icon: 'ban-outline',
    title: '100 % Werbefrei',
    description:
      'Alle Werbebanner unter Entdecken, Einkaufszettel und Produktansichten werden sofort vollständig ausgeblendet.',
  },
  {
    icon: 'locate-outline',
    title: 'Erweiterter Preis-Radar (35 km & 50 km)',
    description:
      'Vergleiche zusätzlich auch größere Märkte, Abholgroßmärkte, Baumärkte und Technik-Filialen bis 50 km Umkreis.',
  },
  {
    icon: 'receipt-outline',
    title: 'Volle Kassenbon-Historie & Mengen-Analyse',
    description:
      'Alle erkannten Artikel, Stückpreise und Sparpotenziale aus deinen Kassenbons bleiben übersichtlich gespeichert.',
  },
  {
    icon: 'sparkles-outline',
    title: 'Smart-Split & Mehr-Markt-Optimierung',
    description:
      'Automatische Aufteilung deines Einkaufszettels nach lokalem Bestpreis, Online-Bestpreis und aktiven Coupons.',
  },
];
