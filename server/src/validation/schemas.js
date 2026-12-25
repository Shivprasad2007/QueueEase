import { z } from 'zod';
import { AppError } from '../utils/errors.js';

const name = z.string().trim().min(2, 'Name must be at least 2 characters.').max(100);
const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(190);
const phone = z
  .string()
  .trim()
  .min(7, 'Phone number must be at least 7 characters.')
  .max(20)
  .regex(/^[+0-9()\-\s]+$/, 'Phone number contains invalid characters.');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

const id = z.coerce.number().int().positive();
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.')
  .optional();
const booleanish = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true');
const qrReference = z
  .string({ error: 'QR reference must be a string.' })
  .trim()
  .min(1, 'QR reference is required.')
  .max(1024, 'QR reference is too long.');

export const schemas = {
  idParam: z.object({ id }),
  serviceIdParam: z.object({ serviceId: id }),
  sessionIdParam: z.object({
    familyId: z
      .string()
      .regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, 'Invalid session identifier.'),
  }),

  register: z.object({ name, email, phone, password }),
  login: z.object({ email, password: z.string().min(1, 'Password is required.').max(72) }),
  updateProfile: z.object({ name, email, phone }).partial().refine((v) => Object.keys(v).length > 0, {
    message: 'Provide at least one profile field.',
  }),
  changePassword: z.object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: password,
  }),

  createToken: z.object({ serviceId: id }),
  customerTokensQuery: z.object({
    status: z.enum(['WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED']).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
  notificationQuery: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),

  counterTokenAction: z.object({ counterId: id }),

  qrTokenParam: z.object({ tokenId: id }),
  qrScanBody: z.object({ reference: qrReference }),

  serviceCreate: z.object({
    serviceName: z.string().trim().min(2).max(120),
    description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(2000),
    prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,4}$/, 'Prefix must be 2–4 letters.'),
    avgServiceMinutes: z.coerce.number().int().min(1).max(240),
    isActive: booleanish.optional().default(true),
  }),
  serviceUpdate: z
    .object({
      serviceName: z.string().trim().min(2).max(120),
      description: z.string().trim().min(10).max(2000),
      prefix: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2,4}$/, 'Prefix must be 2–4 letters.'),
      avgServiceMinutes: z.coerce.number().int().min(1).max(240),
      isActive: booleanish,
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update.' }),

  counterCreate: z.object({
    counterName: z.string().trim().min(2).max(80),
    serviceId: id,
    isAvailable: booleanish.optional().default(true),
    isActive: booleanish.optional().default(true),
  }),
  counterUpdate: z
    .object({
      counterName: z.string().trim().min(2).max(80),
      serviceId: id,
      isAvailable: booleanish,
      isActive: booleanish,
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update.' }),
  feedbackCreate: z.object({
    rating: z.coerce
      .number()
      .int('Rating must be a whole number from 1 to 5.')
      .min(1, 'Rating must be between 1 and 5 stars.')
      .max(5, 'Rating must be between 1 and 5 stars.'),
    comment: z
      .string()
      .trim()
      .max(1000, 'Comment must be at most 1000 characters.')
      .optional(),
  }),
  feedbackQuery: z.object({
    rating: z.coerce.number().int().min(1).max(5).optional(),
    serviceId: id.optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),

  counterAvailability: z.object({ isAvailable: z.boolean() }),
  counterStaff: z.object({ staffIds: z.array(id).max(50) }),

  userCreate: z.object({
    role: z.enum(['CUSTOMER', 'STAFF']),
    name,
    email,
    phone,
    password,
    counterIds: z.array(id).max(50).optional().default([]),
  }),
  userUpdate: z
    .object({
      name,
      email,
      phone,
      isActive: booleanish,
      counterIds: z.array(id).max(50),
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update.' }),

  queueStatus: z.object({ status: z.enum(['OPEN', 'PAUSED', 'CLOSED']) }),

  adminTokensQuery: z.object({
    status: z.enum(['WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED']).optional(),
    serviceId: z.coerce.number().int().positive().optional(),
    date: optionalDate,
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
  analyticsQuery: z.object({
    range: z.enum(['7', '30', '90']).optional().default('7'),
  }),
  reportQuery: z.object({
    type: z
      .enum(['tokens', 'services', 'customers', 'staff', 'feedback', 'staff-performance', 'daily-summary'])
      .default('tokens'),
    from: optionalDate,
    to: optionalDate,
  }),
  settingsUpdate: z.object({
    settings: z.record(z.string(), z.string().max(255)),
  }),
  listUsersQuery: z.object({
    role: z.enum(['CUSTOMER', 'STAFF', 'ADMIN']).optional(),
    search: z.string().trim().max(100).optional(),
    active: booleanish.optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
};

export function validate(parts = {}) {
  return (req, _res, next) => {
    try {
      for (const [key, schema] of Object.entries(parts)) {
        const input = key === 'body' ? req.body ?? {} : key === 'params' ? req.params : req.query;
        req[key] = schema.parse(input);
      }
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return next(
          new AppError(400, 'Please check the submitted information.', 'VALIDATION_ERROR', {
            issues: error.issues.map((issue) => ({
              field: issue.path.join('.') || 'request',
              message: issue.message,
            })),
          }),
        );
      }
      next(error);
    }
  };
}
