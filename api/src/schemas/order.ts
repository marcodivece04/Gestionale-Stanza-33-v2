import { z } from 'zod';

export const orderSchema = z.object({
  customer_id: z.number().int().positive(),
  mandating_company_id: z.number().int().positive(),
  brand_id: z.number().int().positive().optional().nullable(),
  line_id: z.number().int().positive().optional().nullable(),
  agent_id: z.number().int().positive().optional().nullable(),
  order_number: z.string().optional().default(''),
  linea: z.string().max(40).optional().default(''),
  season: z
    .string()
    .trim()
    .min(2)
    .max(8)
    .regex(/^[A-Za-z0-9]+$/)
    .transform((value) => value.toUpperCase()),
  date: z.string().min(1),
  total: z.number().nonnegative(),
  quantity: z.number().int().positive(),
  notes: z.string().optional().default(''),
  status: z.enum(['OPEN', 'CLOSED', 'CANCELED']).default('OPEN'),
});
