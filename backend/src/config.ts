import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { LIMITS } from '@pixel-canvas/shared'

const flag = z.enum(['true', 'false']).transform((value) => value === 'true')

const origin = z.string().refine((text) => URL.canParse(text) && new URL(text).origin === text, {
  message: 'must be addresses such as http://localhost:8090, without a path and separated by commas',
})

const settings = z
  .object({
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    DB_HOST: z.string(),
    DB_PORT: z.coerce.number().int().default(5432),
    DB_NAME: z.string(),
    DB_USER: z.string(),
    DB_PASSWORD: z.string(),
    APP_ORIGINS: z
      .string()
      .transform((text) => text.split(',').map((part) => part.trim()))
      .pipe(z.array(origin)),
    TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
    MAX_PICTURES_PER_USER: z.coerce.number().int().min(1).default(100),
    MAX_REGISTRATIONS_PER_HOUR: z.coerce.number().int().min(1).default(20),
    DEMO_DATA: flag.default(false),
    DEMO_PASSWORD: z.string().min(LIMITS.password.min).max(LIMITS.password.max).optional(),
  })
  .transform((env) => ({
    port: env.PORT,
    database: {
      host: env.DB_HOST,
      port: env.DB_PORT,
      name: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
    },
    origins: env.APP_ORIGINS,
    /** Cookies are limited to HTTPS as soon as the application is used over HTTPS. */
    secureCookies: env.APP_ORIGINS.every((address) => address.startsWith('https:')),
    trustedProxies: env.TRUSTED_PROXIES,
    maxPicturesPerUser: env.MAX_PICTURES_PER_USER,
    maxRegistrationsPerHour: env.MAX_REGISTRATIONS_PER_HOUR,
    demo: { enabled: env.DEMO_DATA, password: env.DEMO_PASSWORD },
    websiteDirectory: fileURLToPath(new URL('../../frontend/dist', import.meta.url)),
  }))

export type Config = z.output<typeof settings>

/** Reads the settings, and throws an error that names every missing or wrong one. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  // An empty value in .env means the same as no value.
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''))
  const result = settings.safeParse(given)
  if (result.success) return result.data
  const problems = result.error.issues.map((issue) => {
    const name = String(issue.path[0])
    return `  ${name}: ${given[name] === undefined ? 'is required' : issue.message}`
  })
  throw new Error(`Cannot start, these settings are missing or wrong:\n${problems.join('\n')}`)
}
