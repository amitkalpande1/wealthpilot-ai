import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * E2E auth flow against the real Nest app with an in-memory Prisma stub,
 * so it runs in CI without a database.
 */
class InMemoryPrisma {
  private users = new Map<string, any>();
  private seq = 0;

  $connect = async () => undefined;
  $disconnect = async () => undefined;

  user = {
    findUnique: async ({ where, select }: any) => {
      let found: any = null;
      if (where.id) found = this.users.get(where.id) ?? null;
      if (where.email) found = [...this.users.values()].find((u) => u.email === where.email) ?? null;
      if (where.googleId) found = [...this.users.values()].find((u) => u.googleId === where.googleId) ?? null;
      if (found && select) {
        const out: any = {};
        for (const key of Object.keys(select)) if (select[key]) out[key] = found[key];
        return out;
      }
      return found;
    },
    findMany: async () => [...this.users.values()],
    create: async ({ data }: any) => {
      const user = {
        id: `u${++this.seq}`,
        role: 'MEMBER',
        familyId: null,
        googleId: null,
        avatarUrl: null,
        settings: {},
        createdAt: new Date(),
        ...data,
      };
      this.users.set(user.id, user);
      return user;
    },
    update: async ({ where, data }: any) => {
      const user = this.users.get(where.id);
      Object.assign(user, data);
      return user;
    },
  };

  auditLog = {
    create: async ({ data }: any) => ({ id: 'a1', ...data }),
  };
}

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(new InMemoryPrisma())
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const credentials = { email: 'e2e@test.dev', name: 'E2E Tester', password: 'Password@123' };
  let token: string;

  it('rejects unauthenticated access to protected routes', () =>
    request(app.getHttpServer()).get('/api/auth/me').expect(401));

  it('rejects registration with an invalid payload', () =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'not-an-email', name: 'X', password: 'short' })
      .expect(400));

  it('registers a new user and returns a JWT', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/register').send(credentials).expect(201);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.email).toBe(credentials.email);
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects duplicate registration', () =>
    request(app.getHttpServer()).post('/api/auth/register').send(credentials).expect(409));

  it('rejects login with a wrong password', () =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'Wrong@1234' })
      .expect(401));

  it('logs in with correct credentials', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(201);
    token = res.body.accessToken;
    expect(token).toBeDefined();
  });

  it('returns the profile with a valid bearer token', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.email).toBe(credentials.email);
  });
});
