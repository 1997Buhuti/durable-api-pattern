import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { randomUUID } from "crypto";

const lambdaClient = new LambdaClient({});
const ORCHESTRATOR_FUNCTION_NAME = process.env.ORCHESTRATOR_FUNCTION_NAME;

/**
 * The 'Shim' or 'Starter' Lambda.
 * 
 * Purpose:
 * 1. Receive the HTTP request from API Gateway.
 * 2. Trigger the Durable Orchestrator asynchronously to bypass 
 *    the 29-second API Gateway timeout.
 * 3. Return a 202 Accepted response immediately.
 */
export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  console.log("Starter received request:", JSON.stringify(event));

  const executionId = randomUUID();
  console.log(`Initiating Durable Execution: ${executionId}`);

  try {
    // Invoke the Orchestrator ASYNCHRONOUSLY
    const command = new InvokeCommand({
      FunctionName: ORCHESTRATOR_FUNCTION_NAME,
      InvocationType: "Event", // This is the key for 'Fire and Forget'
      Payload: JSON.stringify({
        ...JSON.parse(event.body || "{}"),
        executionId: executionId,
        metadata: {
          triggeredAt: new Date().toISOString(),
          source: "ApiGatewayShim"
        }
      }),
    });

    await lambdaClient.send(command);

    return {
      statusCode: 202,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Request accepted. Durable processing started.",
        executionId: executionId,
        statusUrl: `/status/${executionId}` // Placeholder for future status check
      }),
    };
  } catch (error) {
    console.error("Failed to start durable execution:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error",
        error: (error as Error).message
      }),
    };
  }
};
