import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('sellers')
export class SellerEntity {
  @PrimaryColumn({type:'text'}) id!: string;
  @Column({type:'text'}) name!: string;
  @Column({type:'boolean',default:true}) active!: boolean;
  @Column({name:'rotation_position',type:'bigint',insert:false,update:false}) rotationPosition!: string;
  @Column({name:'last_offer_turn',type:'bigint',default:0}) lastOfferTurn!: string;
  // Debe solicitarse explícitamente; nunca se incluye por defecto en una respuesta.
  @Column({name:'siesa_customer_nit',type:'text',nullable:true,select:false}) customerNit!: string|null;
}

@Entity('seller_audit')
export class SellerAuditEntity {
  @PrimaryColumn({type:'bigint',insert:false,update:false}) id!: string;
  @Column({name:'seller_id',type:'text'}) sellerId!: string;
  @Column({name:'actor_id',type:'uuid'}) actorId!: string;
  @Column({type:'text'}) event!: 'seller_created'|'seller_customer_linked';
  @Column({name:'occurred_at',type:'timestamptz',insert:false,update:false}) occurredAt!: Date;
}
