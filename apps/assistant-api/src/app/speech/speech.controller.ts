import { ApiOperation } from '../openapi/operations';
import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import {
  RECOGNIZER,
  SYNTHESIZER,
  SpeechError,
  type SpeechRecognizer,
  type SpeechSynthesizer,
} from './speech';

const status = {
  invalid_audio: 400,
  invalid_text: 400,
  too_large: 413,
  busy: 429,
  timeout: 504,
  unavailable: 503,
  invalid_response: 502,
  cancelled: 503,
  no_speech: 422,
  language_mismatch: 422,
};

@Controller('speech')
export class SpeechController {
  constructor(
    @Inject(RECOGNIZER) private readonly recognizer: SpeechRecognizer,
    @Inject(SYNTHESIZER) private readonly synthesizer: SpeechSynthesizer,
  ) {}

  private async run<T>(
    response: ServerResponse,
    operation: (signal: AbortSignal) => Promise<T>,
  ) {
    const abort = new AbortController();
    const cancel = () => abort.abort();
    response.once('close', cancel);
    try {
      if (response.destroyed) throw new SpeechError('cancelled');
      return await operation(abort.signal);
    } catch (error) {
      const code = error instanceof SpeechError ? error.code : 'unavailable';
      throw new HttpException({ error: code }, status[code]);
    } finally {
      response.off('close', cancel);
    }
  }

  @ApiOperation('transcribe')
  @Post('transcribe')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  transcribe(
    @Body() input: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.run(response, async (signal) => {
      if (!Buffer.isBuffer(input)) throw new SpeechError('invalid_audio');
      return { text: await this.recognizer.transcribe(input, signal) };
    });
  }

  @ApiOperation('synthesize')
  @Post('synthesize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  synthesize(
    @Body() input: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.run(response, async (signal) => {
      if (
        !input ||
        typeof input !== 'object' ||
        !('text' in input) ||
        typeof input.text !== 'string' ||
        Object.keys(input).length !== 1
      )
        throw new SpeechError('invalid_text');
      const audio = await this.synthesizer.synthesize(input.text, signal);
      return new StreamableFile(audio, {
        type: 'audio/wav',
        length: audio.length,
      });
    });
  }
}
