import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private readonly prefix = process.env.REDIS_KEY_PREFIX ?? '';

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('REDIS_HOST', 'localhost');
    const port = this.configService.get<number>('REDIS_PORT', 6379);

    this.client = new Redis({
      keyPrefix: this.prefix,
      host,
      port,
      maxRetriesPerRequest: 3,
      commandTimeout: 3000,
    });

    this.client.on('error', (error: Error) => {
      this.logger.error(`Redis connection error: ${error.message}`);
    });
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds !== undefined && ttlSeconds > 0) {
      await this.client.set(key, value, 'EX', Math.ceil(ttlSeconds));
      return;
    }
    await this.client.set(key, value);
  }

  async setNx(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const result = await this.client.set(
      key,
      value,
      'EX',
      Math.ceil(ttlSeconds),
      'NX',
    );
    return result === 'OK';
  }

  async countWindow(key: string, seconds: number): Promise<number> {
    return Number(
      await this.client.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
        1,
        key,
        seconds,
      ),
    );
  }
  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  async delByPattern(pattern: string): Promise<void> {
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        expired = true;
        this.logger.warn('Cache invalidation timed out');
        resolve();
      }, 750);
    });
    const invalidate = async () => {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.client.scan(
            cursor,
            'MATCH',
            this.prefix + pattern,
            'COUNT',
            100,
          );
          if (expired) return;
          cursor = nextCursor;
          if (keys.length)
            await this.client.del(
              ...keys.map((k) => k.slice(this.prefix.length)),
            );
        } while (cursor !== '0' && !expired);
      } catch (error) {
        this.logger.warn('Cache invalidation failed: ' + String(error));
      }
    };
    try {
      await Promise.race([invalidate(), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}
