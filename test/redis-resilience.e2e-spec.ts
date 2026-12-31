import Redis from 'ioredis';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  createExpense,
  createTrip,
  createUser,
  expectUser,
  generateExpenseData,
  generateTripData,
} from './helpers';
import { TestHelper } from './test-helper';

describe('Redis resilience', () => {
  const helper = new TestHelper();

  beforeAll(async () => {
    await helper.initApp();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await helper.cleanDatabase();
  });

  afterAll(async () => {
    await helper.closeApp();
  });

  describe('GET /profile', () => {
    it('should return current user profile when Redis is down', async () => {
      const { accessToken, user } = await createUser(helper.app);

      const getSpy = vi
        .spyOn(Redis.prototype, 'get')
        .mockRejectedValueOnce(new Error('Redis down'));
      const setSpy = vi
        .spyOn(Redis.prototype, 'set')
        .mockRejectedValueOnce(new Error('Redis down'));
      const response = await request(helper.app.getHttpServer())
        .get('/profile')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(setSpy).toHaveBeenCalled();
      expect(getSpy).toHaveBeenCalled();
      expect(response.status).toBe(200);
      expectUser(response.body, {
        id: user.id,
        username: user.username,
        email: user.email,
      });
    });
  });

  describe('GET /trips/:tripId/expenses/summary', () => {
    it('should return expenses summary when Redis is down', async () => {
      const { accessToken } = await createUser(helper.app);
      const trip = await createTrip(
        helper.app,
        accessToken,
        generateTripData({ budget: 1000 }),
      );
      await createExpense(
        helper.app,
        trip.id,
        accessToken,
        generateExpenseData({ title: 'Lunch', amount: 50, category: 'FOOD' }),
      );

      const getSpy = vi
        .spyOn(Redis.prototype, 'get')
        .mockRejectedValue(new Error('Redis down'));
      const setSpy = vi
        .spyOn(Redis.prototype, 'set')
        .mockRejectedValue(new Error('Redis down'));
      const response = await request(helper.app.getHttpServer())
        .get(`/trips/${trip.id}/expenses/summary`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(getSpy).toHaveBeenCalledTimes(2);
      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        budget: '1000.00',
        totalSpent: '50.00',
        remainingBudget: '950.00',
        isOverBudget: false,
        totalExpenses: 1,
      });
      expect(response.body.byCategory.length).toBe(1);
      expect(response.body.byCategory[0]).toMatchObject({
        category: 'FOOD',
        totalAmount: '50.00',
      });
    });
  });

  describe('POST /auth/logout', () => {
    it('should log out user when Redis is down', async () => {
      const { accessToken, cookies } = await createUser(helper.app);

      const delSpy = vi
        .spyOn(Redis.prototype, 'del')
        .mockRejectedValueOnce(new Error('Redis down'));
      const response = await request(helper.app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', cookies)
        .set('Authorization', `Bearer ${accessToken}`);
      const clearedCookies = response.headers['set-cookie'];

      expect(delSpy).toHaveBeenCalled();
      expect(response.status).toBe(204);
      expect(clearedCookies).toBeDefined();
      expect(clearedCookies[0]).toContain('refreshToken=;');
      expect(clearedCookies[0]).toContain(
        'Expires=Thu, 01 Jan 1970 00:00:00 GMT;',
      );
    });
  });
});
