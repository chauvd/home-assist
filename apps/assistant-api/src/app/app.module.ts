import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InferenceController } from './inference/inference.controller';
import { LANGUAGE_MODEL } from './inference/language-model';
import { ollamaConfig } from './inference/ollama.config';
import { OllamaProvider } from './inference/ollama.provider';
import { SpeechModule } from './speech/speech.module';

@Module({
  imports: [SpeechModule],
  controllers: [AppController, InferenceController],
  providers: [
    AppService,
    {
      provide: LANGUAGE_MODEL,
      useFactory: () => new OllamaProvider(ollamaConfig(process.env)),
    },
  ],
})
export class AppModule {}
