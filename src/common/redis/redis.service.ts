import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis, { RedisOptions } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;
  private readonly logger = new Logger('RedisService');

  constructor(private readonly configService: ConfigService) {
    const redisUrl = configService.get<string>('REDIS_URL');
    const options: RedisOptions = {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      commandTimeout: 2000,
    };

    this.client = redisUrl
      ? new Redis(redisUrl, options)
      : new Redis({
          host: configService.get<string>('REDIS_HOST', 'localhost'),
          port: configService.get<number>('REDIS_PORT', 6379),
          db: configService.get<number>('REDIS_DB', 0),
          ...options,
        });

    this.client.on('error', (error) => {
      this.logger.warn(`Redis error: ${error.message || String(error)}`);
    });
  }

  async onModuleInit() {
    try {
      await this.client.ping();
      this.logger.log('Redis connected successfully');
    } catch (error) {
      this.logger.error('Failed to connect to Redis:', error);
    }
  }

  async set<T = string | number | object>(
    key: string,
    value: T,
    ttlSeconds?: number,
  ): Promise<'OK' | null> {
    try {
      const stringValue =
        typeof value === 'object' ? JSON.stringify(value) : String(value);

      if (ttlSeconds) {
        return await this.client.set(key, stringValue, 'EX', ttlSeconds);
      }

      return await this.client.set(key, stringValue);
    } catch {
      this.logger.warn(`Redis set operation failed on key ${key}`);
      return null;
    }
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch {
      this.logger.warn(`Redis get operation failed on key ${key}`);

      return null;
    }
  }

  async del(keys: string | string[]): Promise<number> {
    try {
      if (Array.isArray(keys)) {
        return await this.client.del(...keys);
      }
      return await this.client.del(keys);
    } catch {
      this.logger.warn(
        `Redis del operation failed on key(s) ${Array.isArray(keys) ? keys.join(', ') : keys}`,
      );

      return 0;
    }
  }

  async flushdb(): Promise<'OK'> {
    return await this.client.flushdb();
  }

  async ping(): Promise<boolean> {
    try {
      const response = await this.client.ping();
      return response === 'PONG';
    } catch {
      return false;
    }
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}
