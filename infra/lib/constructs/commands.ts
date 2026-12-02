import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as triggers from 'aws-cdk-lib/triggers';
import { Construct } from 'constructs';

export interface CommandsConstructProps {
  environment: string;
  discordBotToken: string;
  discordApplicationId: string;
  /** The Lambda that answers interactions; it gets its new code first. */
  interactionsFunction: lambda.Function;
}

/**
 * Registers the slash commands with Discord on deploy
 * (src/handlers/register-commands.ts), in this order:
 *
 *   migrate -> [app Lambdas update] -> register commands
 *
 * Registering after the update matters: Discord starts sending interactions
 * shaped by the new commands (new options, autocomplete on a field) at once,
 * and old code would answer them wrongly. The trigger runs whenever the
 * function's code changes, which includes every change to the command list.
 */
export class CommandsConstruct extends Construct {
  public readonly registerCommands: lambda.Function;

  constructor(scope: Construct, id: string, props: CommandsConstructProps) {
    super(scope, id);

    const timeout = cdk.Duration.minutes(1);

    this.registerCommands = new lambda.Function(this, 'RegisterCommands', {
      functionName: `spotter-${props.environment}-register-commands`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'handlers/register-commands.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../..', 'dist')),
      memorySize: 256,
      timeout,
      logRetention: logs.RetentionDays.ONE_MONTH,
      environment: {
        DISCORD_BOT_TOKEN: props.discordBotToken,
        DISCORD_APPLICATION_ID: props.discordApplicationId,
        NODE_ENV: props.environment,
      },
    });

    new triggers.Trigger(this, 'RegisterCommandsOnDeploy', {
      handler: this.registerCommands,
      timeout,
      executeAfter: [props.interactionsFunction],
    });
  }
}
