import {
  Controller,
  Get,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { ExportTransactionDto } from './dto/export-transaction.dto.js';
import { ImportExportService } from './import-export.service.js';

@ApiTags('Transactions Import/Export')
@ApiBearerAuth()
@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class ImportExportController {
  constructor(private readonly importExportService: ImportExportService) {}

  @Get('export')
  async exportTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ExportTransactionDto,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, contentType, fileName } =
      await this.importExportService.exportTransactions(user.id, query);

    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileName}"`,
    );
    res.send(buffer);
  }

  @Post('import')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:2*1024*1024,files:1}}))
  importTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('preview') preview:string,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return this.importExportService.importTransactionsCsv(
      user.id,
      file?.buffer, preview==='true',
    );
  }
}
