/** Allow free-form/real data only when the exact deployed Gemini project is verified paid.
 * Never classify arbitrary client input as anonymous because it lacks a phone or email.
 */
export function geminiAllowsRealData(serverPolicy: string | undefined): boolean {
  return serverPolicy === "paid_verified";
}
