import { z } from 'zod';

export const mandateSchema = z.object({
  customer_id: z.number().int().positive(),
  mandating_company_id: z.number().int().positive(),
  code: z.string().min(1),
  start_date: z.string().optional().default(''),
  end_date: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});
