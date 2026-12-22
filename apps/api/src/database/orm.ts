import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { SellerEntity, SellerAuditEntity } from './entities/seller.entity';

export function createOrmDataSource(url: string|undefined): DataSource {
  if (!url) throw new Error('Falta DATABASE_URL para PostgreSQL del integrador.');
  return new DataSource({
    type:'postgres',url,
    entities:[SellerEntity,SellerAuditEntity],
    synchronize:false,dropSchema:false,migrationsRun:false,
    logging:false,
    extra:{max:2,connectionTimeoutMillis:5000},
  });
}
