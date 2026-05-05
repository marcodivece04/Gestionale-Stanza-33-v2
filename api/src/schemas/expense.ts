import { z } from 'zod';

export const expenseSchema = z.object({
  date: z.string().min(1),
  amount: z.number().nonnegative(),
  category: z.string().min(1),
  note: z.string().optional().default(''),
  agent_id: z.number().int().positive().optional().nullable(),
});

export const expenseUpdateSchema = expenseSchema.extend({
  createRule: z.boolean().optional(),
  ruleText: z.string().optional(),
});
