import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from "@nestjs/common";
import { Response } from "express";

@Catch()
export class SafeErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      response.status(error.getStatus()).json(error.getResponse());
    } else {
      console.error(
        "Error interno de la API; revisar disponibilidad de servicios. Se omiten datos de la solicitud.",
      );
      response.status(500).json({
        message:
          "No fue posible completar la operación. Puedes volver a consultar su estado.",
      });
    }
  }
}
