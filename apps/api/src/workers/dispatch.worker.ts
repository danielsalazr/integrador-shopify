import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Database } from "../database/database";
import { DispatchService } from "../modules/dispatch/dispatch.service";

@Injectable()
export class DispatchWorker implements OnModuleInit, OnModuleDestroy {
  private queue!: Queue;
  private worker!: Worker;
  private timer?: NodeJS.Timeout;
  private pumping = false;
  private lastErrorLog = 0;

  constructor(
    private readonly db: Database,
    private readonly dispatch: DispatchService,
  ) {}

  async onModuleInit(): Promise<void> {
    const connection = {
      host: process.env.REDIS_HOST!,
      port: Number(process.env.REDIS_PORT ?? 56379),
    };
    const queueName = process.env.DISPATCH_QUEUE_NAME ?? "eka-local-dispatch";
    this.queue = new Queue(queueName, {
      connection: { ...connection, maxRetriesPerRequest: 1 },
    });
    this.worker = new Worker(
      queueName,
      async (job) => {
        if (
          typeof job.data.taskId !== "string" ||
          !(await this.dispatch.processTask(job.data.taskId))
        )
          throw new Error("Tarea pendiente de vencimiento; reintentar.");
      },
      {
        connection: { ...connection, maxRetriesPerRequest: null },
        concurrency: 4,
      },
    );
    this.queue.on("error", () => this.logFailure());
    this.worker.on("error", () => this.logFailure());
    this.worker.on("failed", () => this.logFailure());
    await this.queue.waitUntilReady();
    await this.pump();
    this.timer = setInterval(() => {
      void this.pump();
    }, 2000);
  }

  private logFailure(): void {
    if (Date.now() - this.lastErrorLog < 30000) return;
    this.lastErrorLog = Date.now();
    console.error(
      "Trabajos de asignación pendientes: revisar PostgreSQL/Redis. Sin datos de pedidos ni credenciales.",
    );
  }

  async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      // PostgreSQL es el registro durable de tareas; Redis se puede reconstruir.
      const result = await this.db.pool.query(
        "SELECT id,due_at FROM dispatch_tasks WHERE completed_at IS NULL ORDER BY due_at LIMIT 250",
      );
      for (const task of result.rows) {
        const existing = await this.queue.getJob(task.id as string);
        if (existing) {
          const state = await existing.getState();
          if (state === "failed") await existing.retry();
          continue;
        }
        await this.queue.add(
          "wake-order",
          { taskId: task.id },
          {
            jobId: task.id as string,
            delay: Math.max(0, (task.due_at as Date).getTime() - Date.now()),
            attempts: 8,
            backoff: { type: "exponential", delay: 1000 },
            removeOnComplete: { count: 1000 },
            removeOnFail: { count: 1000 },
          },
        );
      }
    } catch {
      this.logFailure();
    } finally {
      this.pumping = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    while (this.pumping)
      await new Promise((resolve) => setTimeout(resolve, 25));
    await this.worker?.close();
    await this.queue?.close();
  }
}
