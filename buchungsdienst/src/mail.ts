// E-Mails des Buchungsdienstes (Deutsch und Englisch): Bitte um Bestätigung, Bestätigung, Absage, Verschiebung,
// Hinweis an die zuständige Person. Versand über SMTP (z. B. Zoho Mail Lite); ohne SMTP nur Ausgabe in die Konsole.
// ÄNDERN: Die Texte stehen unten in TEXTE.

import nodemailer from 'nodemailer';
import type { Art } from './zeiten.ts';

export interface Nachricht {
  an: string;
  betreff: string;
  text: string;
}

export interface Postausgang {
  sende(nachricht: Nachricht): Promise<void>;
}

export interface SmtpEinstellungen {
  host: string;
  port: number;
  benutzer: string;
  passwort: string;
  absender: string;
}

export class SmtpPostausgang implements Postausgang {
  private readonly transport;
  private readonly e: SmtpEinstellungen;
  constructor(e: SmtpEinstellungen) {
    this.e = e;
    this.transport = nodemailer.createTransport({
      host: e.host,
      port: e.port,
      secure: e.port === 465,
      auth: { user: e.benutzer, pass: e.passwort },
    });
  }
  async sende(n: Nachricht) {
    await this.transport.sendMail({ from: this.e.absender, to: n.an, subject: n.betreff, text: n.text });
  }
}

/** Für die Entwicklung: schreibt nur, dass eine E-Mail verschickt würde (ohne Inhalt, ohne Adresse). */
export class KonsolenPostausgang implements Postausgang {
  readonly gesendet: Nachricht[] = [];
  async sende(n: Nachricht) {
    this.gesendet.push(n);
    console.log(`[mail] würde gesendet: ${n.betreff}`);
  }
}

type Sprache = 'de' | 'en';

interface Angaben {
  name: string;
  art: Art;
  termin: string;
  link: string;
  ort: string;
}

const ART: Record<Sprache, Record<Art, string>> = {
  de: { online: 'online per Video', vor_ort: 'vor Ort' },
  en: { online: 'online via video', vor_ort: 'in person' },
};

export function terminText(start: Date, sprache: Sprache): string {
  return new Intl.DateTimeFormat(sprache === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  }).format(start);
}

const GRUSS = {
  de: 'Viele Grüße\nMentis Uno – psychologische Diagnostik',
  en: 'Kind regards\nMentis Uno – psychological assessment',
};

export const TEXTE = {
  bitteBestaetigen: (s: Sprache, a: Angaben, minuten: number): Omit<Nachricht, 'an'> =>
    s === 'de'
      ? {
          betreff: 'Bitte bestätigen Sie Ihr Erstgespräch',
          text: `Guten Tag ${a.name},\n\nSie haben ein Erstgespräch ${ART.de[a.art]} gebucht:\n${a.termin}\n\nBitte bestätigen Sie den Termin innerhalb von ${minuten} Minuten über diesen Link. Danach wird er wieder freigegeben.\n${a.link}\n\nFalls Sie nichts gebucht haben, können Sie diese E-Mail einfach ignorieren.\n\n${GRUSS.de}`,
        }
      : {
          betreff: 'Please confirm your initial consultation',
          text: `Dear ${a.name},\n\nYou have booked an initial consultation ${ART.en[a.art]}:\n${a.termin}\n\nPlease confirm the appointment within ${minuten} minutes using this link. Otherwise it will be released again.\n${a.link}\n\nIf you did not make this booking, you can simply ignore this email.\n\n${GRUSS.en}`,
        },
  bestaetigt: (s: Sprache, a: Angaben, stornoStunden: number): Omit<Nachricht, 'an'> =>
    s === 'de'
      ? {
          betreff: 'Ihr Erstgespräch ist bestätigt',
          text: `Guten Tag ${a.name},\n\nIhr Erstgespräch ${ART.de[a.art]} ist bestätigt:\n${a.termin}\n${a.ort}\n\nSie bezahlen per Rechnung nach dem Termin. Bis ${stornoStunden} Stunden vorher können Sie kostenfrei verschieben oder absagen:\n${a.link}\n\n${GRUSS.de}`,
        }
      : {
          betreff: 'Your initial consultation is confirmed',
          text: `Dear ${a.name},\n\nYour initial consultation ${ART.en[a.art]} is confirmed:\n${a.termin}\n${a.ort}\n\nYou pay by invoice after the appointment. Up to ${stornoStunden} hours before, you can reschedule or cancel free of charge:\n${a.link}\n\n${GRUSS.en}`,
        },
  abgesagt: (s: Sprache, a: Angaben): Omit<Nachricht, 'an'> =>
    s === 'de'
      ? {
          betreff: 'Ihr Erstgespräch ist abgesagt',
          text: `Guten Tag ${a.name},\n\nIhr Erstgespräch am ${a.termin} ist abgesagt. Es entstehen Ihnen keine Kosten.\n\n${GRUSS.de}`,
        }
      : {
          betreff: 'Your initial consultation has been cancelled',
          text: `Dear ${a.name},\n\nYour initial consultation on ${a.termin} has been cancelled. There is no charge.\n\n${GRUSS.en}`,
        },
  /** An die zuständige Person – ohne Gesundheitsangaben, Details stehen im Kalender */
  hinweisIntern: (ereignis: 'neu' | 'abgesagt' | 'verschoben', art: Art, termin: string): Omit<Nachricht, 'an'> => ({
    betreff: { neu: 'Neues Erstgespräch', abgesagt: 'Erstgespräch abgesagt', verschoben: 'Erstgespräch verschoben' }[
      ereignis
    ],
    text: `Erstgespräch ${ART.de[art]}: ${termin}\n\nDie Angaben stehen in deinem Kalender „termine“.`,
  }),
};
