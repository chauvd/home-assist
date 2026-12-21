import { Module } from '@nestjs/common';
import { Settings, SettingsError } from './settings';
import { Management, operatorKey } from './management';

@Module({
  providers: [
    { provide: Settings, useFactory: () => new Settings(process.env) },
    {
      provide: Management,
      inject: [Settings],
      useFactory: (settings: Settings) => {
        const path = process.env.ASSISTANT_OPERATOR_KEY_FILE;
        if (path !== undefined && !settings.file)
          throw new SettingsError('Management requires ASSISTANT_CONFIG_FILE');
        return new Management(
          settings,
          path === undefined ? undefined : operatorKey(path),
        );
      },
    },
  ],
  exports: [Settings],
})
export class ConfigurationModule {}
