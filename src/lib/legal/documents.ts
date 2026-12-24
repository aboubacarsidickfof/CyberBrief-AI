import type { Locale } from "@/lib/i18n/config";

import type { LegalIdentity } from "./identity";

/**
 * Textes légaux. Ils décrivent ce que le site fait réellement : toute nouvelle
 * donnée, durée ou tout nouveau service doit être reporté ici, dans les deux
 * langues, avec la date ci-dessous.
 */
export const LEGAL_UPDATED_AT = "2026-12-24";

export const LEGAL_PAGES = ["legalNotice", "privacy", "terms"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

/** Services facultatifs réellement branchés. */
export type LegalServices = { payments: boolean; emails: boolean; push: boolean };

/** Un paragraphe, ou une liste. */
export type LegalBlock = string | string[];
export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };

type Build = (identity: LegalIdentity, services: LegalServices) => LegalSection[];

/** Garde les éléments dont la condition est remplie. */
function present<T>(...items: (T | false | null)[]): T[] {
  return items.filter((item): item is T => item !== false && item !== null);
}

const fr: Record<LegalPage, Build> = {
  legalNotice: (identity) => [
    {
      id: "publisher",
      title: "Éditeur du site",
      blocks: [
        present(
          `Éditeur : ${identity.name}`,
          `Adresse : ${identity.address}`,
          identity.registration && `Immatriculation : ${identity.registration}`,
          `E-mail : ${identity.email}`,
          identity.phone && `Téléphone : ${identity.phone}`,
          `Responsable de la publication : ${identity.director}`,
        ),
      ],
    },
    { id: "host", title: "Hébergement", blocks: [identity.host] },
    {
      id: "content",
      title: "Contenus et intelligence artificielle",
      blocks: [
        "Les articles sont préparés à partir de sources publiques, citées dans chaque article. Un outil d'intelligence artificielle aide à les résumer, à les analyser et à les traduire. Une personne relit et valide chaque article avant sa publication.",
        "Ces contenus informent. Ils ne remplacent ni les avis officiels des éditeurs de logiciels et des autorités, ni un audit de vos propres systèmes.",
        `Pour signaler une erreur ou un problème de sécurité sur ce site, écrivez à ${identity.email}.`,
      ],
    },
    {
      id: "ownership",
      title: "Propriété intellectuelle",
      blocks: [
        "Les textes, la marque et l'apparence du site appartiennent à leur éditeur, sauf mention contraire. Les sources citées et les marques de tiers restent la propriété de leurs titulaires.",
        "Vous pouvez citer un court extrait avec un lien vers l'article d'origine.",
      ],
    },
  ],

  privacy: (identity, services) =>
    present<LegalSection>(
      {
        id: "controller",
        title: "Qui est responsable de vos données",
        blocks: [
          `${identity.name}, ${identity.address}. Pour toute question ou demande : ${identity.email}.`,
          "Le site n'affiche pas de publicité, ne mesure pas votre navigation avec un outil d'audience et ne vend pas vos données. Les données de votre compte ne sont pas envoyées à l'intelligence artificielle qui aide à préparer les articles.",
        ],
      },
      {
        id: "data",
        title: "Données utilisées et raisons",
        blocks: [
          present(
            "Votre compte : adresse e-mail, mot de passe sous forme chiffrée illisible, nom affiché facultatif et langue. Ils sont nécessaires au service que vous demandez.",
            "Votre espace : favoris, articles lus, catégories suivies, alertes et notifications. L'historique de lecture se remplit quand vous lisez un article en étant connecté ; vous pouvez l'effacer à tout moment.",
            "Votre connexion : adresse IP, type d'appareil et dates de session, conservés par notre service de connexion et notre hébergeur pour protéger les comptes et le site. C'est notre intérêt légitime.",
            "Protection contre les abus : une empreinte codée, calculée à partir de votre adresse IP ou de votre e-mail, compte les tentatives répétées. L'adresse elle-même n'est pas enregistrée dans ce compteur.",
            services.payments &&
              "Votre abonnement : offre, statut, dates et identifiants Stripe. Votre carte est saisie chez Stripe ; nous n'y avons jamais accès.",
            services.emails &&
              "Newsletter et e-mails d'alerte : votre adresse, votre langue et la trace des envois. Ils partent parce que vous les avez demandés, et chaque message permet de les arrêter.",
            services.push &&
              "Notifications sur l'appareil : l'adresse technique fournie par votre navigateur, seulement si vous les activez.",
          ),
        ],
      },
      {
        id: "recipients",
        title: "Qui reçoit ces données",
        blocks: [
          "Seules les personnes qui administrent le site y ont accès, dans la limite de leur rôle. Elles ne voient pas vos favoris, votre historique ni vos alertes dans l'administration. Nous faisons appel à ces prestataires :",
          present(
            `Hébergement du site : ${identity.host}`,
            "Supabase : base de données, connexion aux comptes et e-mails de connexion",
            services.payments && "Stripe : paiements et factures",
            services.emails && "Resend : envoi de la newsletter et des e-mails d'alerte",
            services.push &&
              "Le fabricant de votre navigateur (Apple, Google, Mozilla ou Microsoft) : acheminement des notifications",
          ),
          "Certains prestataires peuvent traiter des données dans un autre pays que le vôtre, notamment aux États-Unis, selon les garanties prévues par leurs contrats.",
        ],
      },
      {
        id: "retention",
        title: "Durées de conservation",
        blocks: [
          present(
            "Compte et espace personnel : jusqu'à la suppression du compte",
            "Notifications du site : 90 jours",
            "Compteurs contre les abus : une heure au plus de validité, puis effacement",
            services.emails && "Trace des e-mails envoyés : 90 jours",
            services.emails &&
              "Newsletter : jusqu'à la désinscription, puis 30 jours ; 7 jours si l'inscription n'est pas confirmée ; 24 heures pour l'empreinte de la demande",
            services.push &&
              "Notifications sur l'appareil : jusqu'à leur désactivation ou la fin de la session",
            services.payments &&
              "Factures : conservées par Stripe et par nous pendant la durée imposée par la loi, même après la suppression du compte",
          ),
          "Les données effacées peuvent subsister dans les sauvegardes jusqu'à leur remplacement.",
        ],
      },
      {
        id: "cookies",
        title: "Cookies",
        blocks: [
          "Le site utilise seulement des cookies nécessaires à son fonctionnement :",
          [
            "Connexion : gardent votre session ouverte et disparaissent quand vous vous déconnectez",
            "Langue : retient la langue choisie dans votre compte pendant un an",
          ],
        ],
      },
      {
        id: "rights",
        title: "Vos droits",
        blocks: [
          "Vous pouvez demander à consulter, corriger, recevoir ou effacer vos données, vous opposer à un usage ou le limiter, et retirer votre accord à tout moment.",
          `Vous pouvez supprimer votre compte vous-même dans ses réglages. Pour le reste, écrivez à ${identity.email} : nous répondons sous un mois.`,
          identity.authority
            ? `Si la réponse ne vous convient pas, vous pouvez saisir l'autorité de protection des données : ${identity.authority}.`
            : "Si la réponse ne vous convient pas, vous pouvez saisir l'autorité de protection des données de votre pays.",
        ],
      },
    ),

  terms: (identity, services) =>
    present<LegalSection>(
      {
        id: "service",
        title: "Le service",
        blocks: [
          `CyberBrief AI est un site d'information sur la cybersécurité, édité par ${identity.name}. Utiliser le site ou créer un compte vaut acceptation de ces conditions.`,
          "Nous faisons de notre mieux pour que le site soit disponible et exact, sans pouvoir garantir l'absence d'interruption ou d'erreur. Vérifiez toujours une information auprès de sa source avant d'agir sur vos systèmes.",
        ],
      },
      {
        id: "account",
        title: "Votre compte",
        blocks: [
          "Donnez une adresse e-mail valide et gardez votre mot de passe secret. Le compte est personnel.",
          "Il est interdit de contourner les protections du site, de le surcharger, d'en extraire le contenu en masse ou de republier les articles réservés. Un compte qui ne respecte pas ces règles peut être suspendu.",
          "Vous pouvez supprimer votre compte à tout moment dans ses réglages.",
        ],
      },
      services.payments && {
        id: "subscription",
        title: "L'abonnement Pro",
        blocks: [
          `L'abonnement est vendu par ${identity.name}. Son contenu et ses prix figurent sur la page des tarifs ; le montant total est affiché avant le paiement, qui se fait chez Stripe.`,
          "L'accès s'ouvre dès que le paiement est confirmé. L'abonnement se renouvelle automatiquement pour la même durée, au mois ou à l'année.",
          "Vous pouvez l'annuler à tout moment dans les réglages de votre compte. L'accès reste ouvert jusqu'à la fin de la période payée.",
          "Supprimer votre compte annule l'abonnement aussitôt. Le temps restant n'est alors pas remboursé, sauf si vous exercez votre droit de rétractation.",
          "Un changement de prix ne s'applique pas à un abonnement en cours sans que vous en soyez informé à l'avance et puissiez l'annuler.",
        ],
      },
      services.payments && {
        id: "withdrawal",
        title: "Droit de rétractation",
        blocks: [
          `Si vous êtes un consommateur, vous pouvez changer d'avis pendant quatorze jours après la souscription, sans donner de raison. Écrivez à ${identity.email} avec l'adresse e-mail de votre compte : l'abonnement est annulé et le paiement est remboursé sous quatorze jours, par le même moyen.`,
          "Modèle : « Je vous informe que je me rétracte de mon abonnement à CyberBrief AI, souscrit le [date]. Nom, adresse, adresse e-mail du compte, date. »",
        ],
      },
      services.payments && {
        id: "complaints",
        title: "Réclamations",
        blocks: present(
          `Écrivez d'abord à ${identity.email}. Les garanties prévues par la loi en cas de service non conforme s'appliquent.`,
          identity.mediator &&
            `Si aucun accord n'est trouvé, un consommateur peut saisir gratuitement ce médiateur : ${identity.mediator}.`,
        ),
      },
      {
        id: "law",
        title: "Modifications et droit applicable",
        blocks: [
          "Ces conditions peuvent évoluer. La date de mise à jour figure en haut de la page, et un changement important est annoncé sur le site.",
          `Pays dont le droit s'applique : ${identity.country}. Un consommateur garde les protections obligatoires du pays où il habite.`,
        ],
      },
    ),
};

const en: Record<LegalPage, Build> = {
  legalNotice: (identity) => [
    {
      id: "publisher",
      title: "Publisher",
      blocks: [
        present(
          `Publisher: ${identity.name}`,
          `Address: ${identity.address}`,
          identity.registration && `Registration: ${identity.registration}`,
          `Email: ${identity.email}`,
          identity.phone && `Phone: ${identity.phone}`,
          `Person responsible for publication: ${identity.director}`,
        ),
      ],
    },
    { id: "host", title: "Hosting", blocks: [identity.host] },
    {
      id: "content",
      title: "Content and artificial intelligence",
      blocks: [
        "Articles are prepared from public sources, which each article cites. An artificial intelligence tool helps summarise, analyse and translate them. A person reviews and approves every article before it is published.",
        "This content is for information. It does not replace official advisories from software vendors and authorities, or an audit of your own systems.",
        `To report an error or a security issue on this site, write to ${identity.email}.`,
      ],
    },
    {
      id: "ownership",
      title: "Intellectual property",
      blocks: [
        "The texts, brand and appearance of the site belong to its publisher unless stated otherwise. Cited sources and third-party trademarks remain the property of their owners.",
        "You may quote a short extract with a link to the original article.",
      ],
    },
  ],

  privacy: (identity, services) =>
    present<LegalSection>(
      {
        id: "controller",
        title: "Who is responsible for your data",
        blocks: [
          `${identity.name}, ${identity.address}. For any question or request: ${identity.email}.`,
          "The site shows no advertising, does not track your browsing with an analytics tool and does not sell your data. Your account data is not sent to the artificial intelligence that helps prepare the articles.",
        ],
      },
      {
        id: "data",
        title: "Data we use and why",
        blocks: [
          present(
            "Your account: email address, password in an unreadable encrypted form, optional display name and language. They are needed for the service you ask for.",
            "Your space: bookmarks, articles read, followed categories, alerts and notifications. Reading history is recorded when you read an article while signed in; you can clear it at any time.",
            "Your connection: IP address, device type and session dates, kept by our sign-in service and our host to protect accounts and the site. This is our legitimate interest.",
            "Abuse protection: a coded fingerprint, computed from your IP address or your email, counts repeated attempts. The address itself is not stored in this counter.",
            services.payments &&
              "Your subscription: plan, status, dates and Stripe identifiers. You enter your card with Stripe; we never have access to it.",
            services.emails &&
              "Newsletter and alert emails: your address, your language and a record of what was sent. They are sent because you asked for them, and every message lets you stop them.",
            services.push &&
              "Device notifications: the technical address provided by your browser, only if you turn them on.",
          ),
        ],
      },
      {
        id: "recipients",
        title: "Who receives this data",
        blocks: [
          "Only the people who run the site have access to it, within the limits of their role. They cannot see your bookmarks, history or alerts in the administration area. We use these providers:",
          present(
            `Site hosting: ${identity.host}`,
            "Supabase: database, account sign-in and sign-in emails",
            services.payments && "Stripe: payments and invoices",
            services.emails && "Resend: sending the newsletter and alert emails",
            services.push &&
              "Your browser's maker (Apple, Google, Mozilla or Microsoft): delivering notifications",
          ),
          "Some providers may process data in a country other than yours, including the United States, under the safeguards set out in their contracts.",
        ],
      },
      {
        id: "retention",
        title: "How long we keep it",
        blocks: [
          present(
            "Account and personal space: until the account is deleted",
            "Site notifications: 90 days",
            "Abuse counters: valid for one hour at most, then erased",
            services.emails && "Record of emails sent: 90 days",
            services.emails &&
              "Newsletter: until you unsubscribe, then 30 days; 7 days if the subscription is not confirmed; 24 hours for the fingerprint of the request",
            services.push && "Device notifications: until you turn them off or the session ends",
            services.payments &&
              "Invoices: kept by Stripe and by us for as long as the law requires, even after the account is deleted",
          ),
          "Erased data may remain in backups until they are replaced.",
        ],
      },
      {
        id: "cookies",
        title: "Cookies",
        blocks: [
          "The site only uses cookies it needs to work:",
          [
            "Sign-in: keep your session open and disappear when you sign out",
            "Language: remembers the language chosen in your account for one year",
          ],
        ],
      },
      {
        id: "rights",
        title: "Your rights",
        blocks: [
          "You can ask to see, correct, receive or erase your data, object to a use or restrict it, and withdraw your consent at any time.",
          `You can delete your account yourself in its settings. For anything else, write to ${identity.email}: we reply within one month.`,
          identity.authority
            ? `If the answer does not satisfy you, you can contact the data protection authority: ${identity.authority}.`
            : "If the answer does not satisfy you, you can contact the data protection authority of your country.",
        ],
      },
    ),

  terms: (identity, services) =>
    present<LegalSection>(
      {
        id: "service",
        title: "The service",
        blocks: [
          `CyberBrief AI is a cybersecurity information site published by ${identity.name}. Using the site or creating an account means accepting these terms.`,
          "We do our best to keep the site available and accurate, but cannot guarantee that it is free of interruptions or errors. Always check information with its source before acting on your systems.",
        ],
      },
      {
        id: "account",
        title: "Your account",
        blocks: [
          "Provide a valid email address and keep your password secret. The account is personal.",
          "You may not bypass the site's protections, overload it, extract its content in bulk or republish restricted articles. An account that breaks these rules may be suspended.",
          "You can delete your account at any time in its settings.",
        ],
      },
      services.payments && {
        id: "subscription",
        title: "The Pro subscription",
        blocks: [
          `The subscription is sold by ${identity.name}. Its contents and prices are on the pricing page; the total amount is shown before payment, which takes place with Stripe.`,
          "Access opens as soon as the payment is confirmed. The subscription renews automatically for the same period, monthly or yearly.",
          "You can cancel it at any time in your account settings. Access stays open until the end of the paid period.",
          "Deleting your account cancels the subscription immediately. The remaining time is then not refunded, unless you exercise your right of withdrawal.",
          "A price change does not apply to a current subscription unless you are told in advance and can cancel it.",
        ],
      },
      services.payments && {
        id: "withdrawal",
        title: "Right of withdrawal",
        blocks: [
          `If you are a consumer, you can change your mind within fourteen days of subscribing, without giving a reason. Write to ${identity.email} with your account's email address: the subscription is cancelled and the payment is refunded within fourteen days, by the same means.`,
          'Template: "I hereby withdraw from my subscription to CyberBrief AI, taken out on [date]. Name, address, account email address, date."',
        ],
      },
      services.payments && {
        id: "complaints",
        title: "Complaints",
        blocks: present(
          `Write to ${identity.email} first. The guarantees provided by law for a service that does not conform apply.`,
          identity.mediator &&
            `If no agreement is found, a consumer can contact this mediator free of charge: ${identity.mediator}.`,
        ),
      },
      {
        id: "law",
        title: "Changes and applicable law",
        blocks: [
          "These terms may change. The date of the last update is at the top of the page, and an important change is announced on the site.",
          `Country whose law applies: ${identity.country}. Consumers keep the mandatory protections of the country where they live.`,
        ],
      },
    ),
};

const documents: Record<Locale, Record<LegalPage, Build>> = { fr, en };

export function legalDocument(
  page: LegalPage,
  locale: Locale,
  identity: LegalIdentity,
  services: LegalServices,
): LegalSection[] {
  return documents[locale][page](identity, services);
}
