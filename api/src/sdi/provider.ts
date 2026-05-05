export type IncomingInvoice = {
  sourceId: string;
  receivedAt?: string;
  xml: string;
};

export interface SdiProvider {
  name: string;
  listIncoming(userId: number): Promise<IncomingInvoice[]>;
}