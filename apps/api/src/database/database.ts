import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import { DataSource } from 'typeorm';
import { createOrmDataSource } from './orm';

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly pool: Pool;
  private readonly connectionString = process.env.DATABASE_URL;
  private ormSource?: DataSource;
  private ormInitialization?: Promise<DataSource>;
  private closed = false;
  constructor() {
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 8,
      connectionTimeoutMillis: 5000,
    });
    this.pool.on("error", () =>
      console.error(
        "Conexión PostgreSQL interrumpida; sin detalles de credenciales.",
      ),
    );
  }
  async orm(): Promise<DataSource> {
    if (this.closed) throw new Error('La conexión de base de datos está cerrada.');
    if (!this.ormInitialization) {
      const source = this.ormSource ??= createOrmDataSource(this.connectionString);
      this.ormInitialization = source.initialize().catch(error => {
        this.ormInitialization = undefined;
        throw error;
      });
    }
    return this.ormInitialization;
  }
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.ormInitialization?.catch(() => undefined);
      if (this.ormSource?.isInitialized) await this.ormSource.destroy();
    } finally { await this.pool.end(); }
  }
  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }
}
