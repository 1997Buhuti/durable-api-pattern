import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigwv2 from '@aws-cdk/aws-apigatewayv2-alpha';
import { HttpLambdaIntegration } from '@aws-cdk/aws-apigatewayv2-integrations-alpha';
import * as path from 'path';
import * as iam from 'aws-cdk-lib/aws-iam';

export class DurableApiPatternStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    /**
     * 1. The Durable Orchestrator (Long-running, stateful)
     */
    const durableOrchestrator = new lambda.Function(this, 'DurableOrchestrator', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../dist/lambdas/durable')),
      timeout: cdk.Duration.seconds(30),
      memorySize: 512,
      description: `The core durable orchestrator containing multi-step business logic. Updated: ${new Date().toISOString()}`,
      // Essential for Durable Functions: Retain old versions for running executions
      currentVersionOptions: {
        removalPolicy: cdk.RemovalPolicy.RETAIN
      }
    });

    // Essential for Durable Functions: Grant checkpoint permissions
    durableOrchestrator.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['lambda:CheckpointDurableExecution'],
      resources: ['*'], // Checkpoint permissions apply to the durable execution ARN
    }));

    /**
     * Enable Durable Execution (Native Capability)
     */
    const cfnOrchestrator = durableOrchestrator.node.defaultChild as lambda.CfnFunction;
    cfnOrchestrator.addPropertyOverride('DurableConfig', {
      ExecutionTimeout: 1800, // 30 minutes
      RetentionPeriodInDays: 7,
    });

    /**
     * Create a Qualified Alias (Required for Durable Invocation)
     */
    const alias = new lambda.Alias(this, 'LiveAlias', {
      aliasName: 'live',
      version: durableOrchestrator.currentVersion,
    });

    /**
     * 2. The 'Shim' Starter (Rapid response, synchronous)
     */
    const starterFunction = new lambda.Function(this, 'StarterShim', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../dist/lambdas/starter')),
      timeout: cdk.Duration.seconds(10),
      environment: {
        // Pass the QUALIFIED ARN (with alias) to the starter
        ORCHESTRATOR_FUNCTION_NAME: alias.functionArn,
      },
      description: 'Shim function that triggers the orchestrator asynchronously.',
    });

    // 3. Grant Starter permission to invoke the Alias
    alias.grantInvoke(starterFunction);

    // 4. Connect API Gateway to the 'Starter' only
    const httpApi = new apigwv2.HttpApi(this, 'DurableHttpApi', {
      apiName: 'Durable Async API (Pre-bundled)',
      description: 'Native Lambda Durable Architecture with Pre-bundled Assets.',
    });

    httpApi.addRoutes({
      path: '/process',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration('ShimIntegration', starterFunction),
    });

    // Outputs
    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: httpApi.apiEndpoint + '/process',
      description: 'The URL to initiate the Durable Workflow.',
    });
  }
}
