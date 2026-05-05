import { z } from 'zod';

export const agentSchema = z.object({
  name: z.string().min(1),
  last_name: z.string().optional().default(''),
  commission_percent: z
    .union([z.string(), z.number()])
    .optional()
    .transform((value) => (value === undefined || value === null ? '' : String(value))),
  email: z.string().email().optional().or(z.literal('')).default(''),
  phone: z.string().optional().default(''),
});
