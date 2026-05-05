import { XMLParser } from 'fast-xml-parser';

export type ParsedFattura = {
  number?: string;
  date?: string;
  supplierName?: string;
  supplierVat?: string;
  total?: number;
  currency?: string;
  descriptionText?: string;
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
});

function pickFirst<T>(value: T | T[] | undefined): T | undefined {
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

export function parseFatturaPA(xml: string): ParsedFattura {
  const data = parser.parse(xml);
  const fattura = data?.FatturaElettronica || data?.FatturaElettronicaSemplificata;
  const body = pickFirst(fattura?.FatturaElettronicaBody);
  const header = fattura?.FatturaElettronicaHeader;

  const cedente = header?.CedentePrestatore?.DatiAnagrafici;
  const anagrafica = cedente?.Anagrafica || {};
  const supplierName = [anagrafica?.Denominazione, anagrafica?.Nome, anagrafica?.Cognome]
    .filter(Boolean)
    .join(' ');
  const supplierVat = cedente?.IdFiscaleIVA?.IdCodice || cedente?.CodiceFiscale;

  const datiGen = body?.DatiGenerali?.DatiGeneraliDocumento;
  const number = datiGen?.Numero;
  const date = datiGen?.Data;
  const currency = datiGen?.Divisa || 'EUR';

  const riepilogo = pickFirst(body?.DatiBeniServizi?.DatiRiepilogo);
  const total = riepilogo?.ImponibileImporto ? Number(riepilogo.ImponibileImporto) : undefined;

  const lines = body?.DatiBeniServizi?.DettaglioLinee;
  const lineList = Array.isArray(lines) ? lines : lines ? [lines] : [];
  const descriptions = lineList.map((line: { Descrizione?: string }) => line?.Descrizione).filter(Boolean);

  return {
    number,
    date,
    supplierName: supplierName || undefined,
    supplierVat: supplierVat || undefined,
    total,
    currency,
    descriptionText: descriptions.join(' ').trim() || undefined,
  };
}
