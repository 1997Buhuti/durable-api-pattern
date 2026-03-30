import { withDurableExecution, DurableContext } from "@aws/durable-execution-sdk-js";

export const handler = withDurableExecution(async (event: any, context: DurableContext) => {

  // Step 1: Process Payment (Checkpoints after completion)
  const paymentResult = await context.step('ProcessPayment', async () => {
      console.log(`Processing payment for execution: ${event.executionId}`);
      return { transactionId: 'txn_12345', status: 'SUCCESS' };
  });

  // Step 2: Wait for External Action (e.g., Human Approval or Shipping Delay)
  console.log("Suspending execution for 5 seconds...");
  await context.wait('WaitForShippingApproval', {
      seconds: 5
  });
  console.log("Resumed execution after 5 seconds!");

  // Step 3: Generate Invoice
  const invoiceResult = await context.step('GenerateInvoice', async () => {
      console.log(`Generating invoice for transaction: ${paymentResult.transactionId}`);
      return { fileUrl: 's3://bucket/invoice.pdf' };
  });

  return {
      status: 'COMPLETED',
      invoiceUrl: invoiceResult.fileUrl
  };
});
