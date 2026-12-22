import { APP_GUARD } from '@nestjs/core';
import { BrowserController, BrowserSessions } from './clients/browser';
import {
  ClientController,
  ClientIdentityGuard,
} from './clients/client.controller';
import { DiscoveryModule } from '@nestjs/core';
import { AgentController } from './agent/agent.controller';
import { AgentService } from './agent/agent.service';
import { OpenApiController } from './openapi/openapi.controller';
import { HealthController } from './health.controller';
import { HomeModule } from './home/home.module';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InferenceController } from './inference/inference.controller';
import { LANGUAGE_MODEL } from './inference/language-model';
import { ConfigurationModule } from './configuration/configuration.module';
import { Settings } from './configuration/settings';

import { OllamaProvider } from './inference/ollama.provider';
import { SpeechModule } from './speech/speech.module';

@Module({
  imports: [DiscoveryModule, ConfigurationModule, SpeechModule, HomeModule],
  controllers: [
    ClientController,
    BrowserController,
    AgentController,
    OpenApiController,
    AppController,
    InferenceController,
    HealthController,
  ],
  providers: [
    BrowserSessions,
    { provide: APP_GUARD, useClass: ClientIdentityGuard },
    AgentService,
    AppService,
    {
      provide: LANGUAGE_MODEL,
      inject: [Settings],
      useFactory: (settings: Settings) =>
        new OllamaProvider({
          ...settings.inference,
          get timeoutMs() {
            return settings.timeouts.inference;
          },
        }),
    },
  ],
})
export class AppModule {}
