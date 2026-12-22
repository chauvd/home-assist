import { ConfigurationModule } from '../configuration/configuration.module';
import { Settings } from '../configuration/settings';
import { Module } from '@nestjs/common';
import { RECOGNIZER, SYNTHESIZER } from './speech';
import { SpeechController } from './speech.controller';
import { PiperSynthesizer, WhisperRecognizer } from './wyoming.providers';

@Module({
  imports: [ConfigurationModule],
  controllers: [SpeechController],
  providers: [
    {
      provide: RECOGNIZER,
      inject: [Settings],
      useFactory: (settings: Settings) =>
        new WhisperRecognizer(
          settings.speech.whisper,
          () => settings.timeouts.speech,
          settings.speech.language,
        ),
    },
    {
      provide: SYNTHESIZER,
      inject: [Settings],
      useFactory: (settings: Settings) =>
        new PiperSynthesizer(
          settings.speech.piper,
          () => settings.timeouts.speech,
          settings.speech.language,
        ),
    },
  ],
  exports: [RECOGNIZER, SYNTHESIZER],
})
export class SpeechModule {}
