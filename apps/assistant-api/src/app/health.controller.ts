import { ApiOperation } from './openapi/operations';
import { Controller, Get, Inject } from '@nestjs/common';
import type { DependencyHealth } from '@home-assist/contracts';
import { LANGUAGE_MODEL, type LanguageModel } from './inference/language-model';
import {
  RECOGNIZER,
  SYNTHESIZER,
  type SpeechRecognizer,
  type SpeechSynthesizer,
} from './speech/speech';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModel,
    @Inject(RECOGNIZER) private readonly recognizer: SpeechRecognizer,
    @Inject(SYNTHESIZER) private readonly synthesizer: SpeechSynthesizer,
  ) {}
  @ApiOperation('live')
  @Get()
  live() {
    return { status: 'ok' };
  }
  @ApiOperation('dependencies')
  @Get('dependencies')
  async dependencies(): Promise<DependencyHealth> {
    const [inference, recognition, synthesis] = await Promise.all([
      this.model.health(),
      this.recognizer.health(),
      this.synthesizer.health(),
    ]);
    return {
      inference: inference.status,
      inferenceReadiness: inference.readiness,
      recognition,
      synthesis,
    };
  }
}
