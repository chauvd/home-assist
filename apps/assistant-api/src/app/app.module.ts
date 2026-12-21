import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InferenceController } from './inference/inference.controller';
import { LANGUAGE_MODEL } from './inference/language-model';
import { ollamaConfig } from './inference/ollama.config';
import { OllamaProvider } from './inference/ollama.provider';

@Module({
  imports: [],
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
