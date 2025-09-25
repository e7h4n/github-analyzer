import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // GitHub
  GITHUB_TOKEN: z.string().optional(),

  // Database
  DATABASE_URL: z.string().default('file:./dev.db'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),

  // API
  API_PORT: z.coerce.number().default(3000),
  API_HOST: z.string().default('localhost'),

  // Crawler
  CRAWLER_CONCURRENT_JOBS: z.coerce.number().default(5),
  CRAWLER_RATE_LIMIT_PER_HOUR: z.coerce.number().default(5000),
  CRAWLER_BATCH_SIZE: z.coerce.number().default(100),

  // Analysis
  ANALYSIS_MIN_CONTRIBUTORS: z.coerce.number().default(2),
  ANALYSIS_MAX_CONTRIBUTORS: z.coerce.number().default(5),
  ANALYSIS_DAYS_ACTIVE: z.coerce.number().default(30),

  // Logging
  LOG_LEVEL: z.string().default('info'),
  LOG_FILE: z.string().default('logs/app.log'),
});

export const config = envSchema.parse(process.env);

export type Config = typeof config;