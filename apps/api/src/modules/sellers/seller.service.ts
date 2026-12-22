import { BadGatewayException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { ErpHistoryClient } from "../../integrations/erp-history/erp-history.client";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { CreateSellerDto } from "./seller.dto";
import { SellerEntity, SellerAuditEntity } from "../../database/entities/seller.entity";
@Injectable()
export class SellerService {
  constructor(private readonly db: Database, private readonly history: ErpHistoryClient) {}

  async list(user: Principal) {
    requireOperations(user);
    const repository = (await this.db.orm()).getRepository(SellerEntity);
    const rows = await repository.createQueryBuilder("seller").addSelect("seller.customerNit").orderBy("seller.rotationPosition", "ASC").getMany();
    return rows.map(row => ({ id: row.id, name: row.name, active: row.active,
      hasCustomerIdentity: !!row.customerNit,
      maskedCustomerNit: row.customerNit ? `••••${row.customerNit.slice(-3)}` : null }));
  }
  async create(user: Principal, input: CreateSellerDto) {
    requireOperations(user);
    try {
      return await (await this.db.orm()).transaction(async manager => {
        // Serializa registros repetidos y evita crear empresas duplicadas en el piloto.
        await manager.query("SELECT pg_advisory_xact_lock(42103012)");
        const repository = manager.getRepository(SellerEntity);
        const existing = await repository.createQueryBuilder("seller").addSelect("seller.customerNit").where("seller.id = :id", {id:input.registrationId}).getOne();
        if (existing) {
          if (existing.name !== input.name || existing.customerNit !== input.customerNit)
            throw new ConflictException("Este registro cambió; consulta la lista antes de guardar.");
          return { id: input.registrationId, replayed: true };
        }
        await repository.insert({id:input.registrationId,name:input.name,customerNit:input.customerNit});
        await manager.getRepository(SellerAuditEntity).insert({sellerId:input.registrationId,actorId:user.id,event:"seller_created"});
        return { id: input.registrationId, replayed: false };
      });
    } catch (error) {
      if ((error as { driverError?: {code?:string} }).driverError?.code === "23505") throw new ConflictException("Ya existe un seller con ese NIT.");
      throw error;
    }
  }
  async linkCustomer(user: Principal, sellerId: string, customerNit: string) {
    requireOperations(user);
    try {
      return await (await this.db.orm()).transaction(async manager => {
        const repository = manager.getRepository(SellerEntity);
        const row = await repository.createQueryBuilder("seller").addSelect("seller.customerNit").where("seller.id = :id", {id:sellerId}).setLock("pessimistic_write").getOne();
        if (!row) throw new NotFoundException("Seller no disponible.");
        if (row.customerNit === customerNit) return { replayed: true };
        if (row.customerNit) throw new ConflictException("El seller ya tiene un NIT asociado; su corrección requiere revisión de operación.");
        await repository.update({id:sellerId},{customerNit});
        await manager.getRepository(SellerAuditEntity).insert({sellerId,actorId:user.id,event:"seller_customer_linked"});
        return { replayed: false };
      });
    } catch (error) {
      if ((error as { driverError?: {code?:string} }).driverError?.code === "23505") throw new ConflictException("Ya existe un seller con ese NIT.");
      throw error;
    }
  }
  async checkHistory(user: Principal, sellerId: string, itemId: number) {
    requireOperations(user);
    const row = await (await this.db.orm()).getRepository(SellerEntity).createQueryBuilder("seller").addSelect("seller.customerNit").where("seller.id = :id",{id:sellerId}).getOne();
    if (!row) throw new NotFoundException("Seller no disponible.");
    if (!row.customerNit) throw new ConflictException("Asocia el NIT del seller antes de consultar sus compras.");
    try {
      return await this.history.topVariants(row.customerNit, itemId);
    } catch {
      throw new BadGatewayException("No fue posible consultar las compras del seller. No se modificó su candidatura.");
    }
  }
}
