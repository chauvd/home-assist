import { Module } from '@nestjs/common';
import { RECOGNIZER, SYNTHESIZER, speechConfig } from './speech';
import { SpeechController } from './speech.controller';
import { PiperSynthesizer, WhisperRecognizer } from './wyoming.providers';

@Module({
  controllers: [SpeechController],
  providers: [
    {
      provide: RECOGNIZER,
      useFactory: () => {
        const config = speechConfig(process.env);
        return new WhisperRecognizer(config.whisper, config.timeoutMs);
      },
    },
    {
      provide: SYNTHESIZER,
      useFactory: () => {
        const config = speechConfig(process.env);
        return new PiperSynthesizer(config.piper, config.timeoutMs);
      },
    },
  ],
  exports: [RECOGNIZER, SYNTHESIZER],
})
export class SpeechModule {}
